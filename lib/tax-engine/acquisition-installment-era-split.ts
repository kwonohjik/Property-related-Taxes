/**
 * 연부취득 — 회차 지급일 사이 세율 구분·감면율 경계 감지 (계산 불가 처리)
 *
 * 근거:
 *  · 조세심판원 조심 2016지0555 — 연부금 지급일마다 새로 납세의무가 성립해 그 지급일의 법을 적용한다.
 *  · 행정안전부 지방세운영과-208(2012.1.16.) — 연부금 지급 당시의 취득가액에 따라 감면율을 적용한다.
 *  · 행정안전부 부동산세제과-1883(2023.5.18.) — 주택 수 포함 등 중과세는 연부금액을 사실상 완납한 날
 *    (그 전에 등기했으면 등기일) 기준 → 중과 여부(isSurcharged) 차이는 비교하지 않는다.
 *
 * 회차마다 다른 법을 적용해 합산하는 계산(주택 세율 구간을 총액·회차 금액 중 무엇으로 볼지 해석례 미확보)은 하지 않는다.
 * 대표 취득일 결과와 각 지급일(등기일 뒤 회차는 등기일) 결과를 견줘 달라지면 TaxCalculationError로 거부한다.
 */

import { ACQUISITION, ACQUISITION_CONST } from "./legal-codes";
import { TaxCalculationError, TaxErrorCode } from "./tax-errors";
import { sortInstallmentsByDate } from "./acquisition-installment-util";
import { ACQUISITION_REDUCTION_NAMES } from "./acquisition-reduction-names";
import type { AcquisitionReductionType, AcquisitionTaxInput, AcquisitionTaxResult } from "./types/acquisition.types";

/** 감면 판정 상세 키 → 감면 종류 (감면율·성립 여부를 비교하는 대상) */
const REDUCTION_DETAIL_TYPES = {
  selfCultivationReductionDetail: "self_cultivation",
  privateRentalDetail: "private_rental",
  replacementDetail: "replacement",
  urbanRedevDetail: "urban_redev",
  agriFacilityDetail: "agri_facility",
  returnFarmerDetail: "return_farmer",
  seominHouseDetail: "seomin_house",
  veteranLoanDetail: "veteran_loan",
  calamityDetail: "calamity",
  popDeclineDetail: "population_decline",
  unsoldAptDetail: "unsold_apt",
  ruralHousingDetail: "rural_housing",
  vacantHouseDetail: "vacant_house",
  knowledgeCenterDetail: "knowledge_center",
  startupDetail: "startup",
  factoryRelocDetail: "factory_relocation",
} as const satisfies Partial<Record<keyof AcquisitionTaxResult, AcquisitionReductionType>>;

type DetailWithRate = { isEligible: boolean; reductionRate?: number } | undefined;

/**
 * 두 결과의 「중과가 아닐 때의 표준세율」·감면 차이를 한국어 항목명으로.
 *  · 세율: 둘 다 중과가 아닐 때만 세율 구분·세율을 견준다(중과 여부는 완납일 기준 — 부동산세제과-1883).
 *    주택 세율 연혁(2020.1.1.) 꼬리표만 다르고 세율이 같으면(6억 이하·9억 초과) 차이로 보지 않는다.
 *  · 감면: 상세가 있는 감면은 성립 여부·감면율, 생애최초·출산·양육·전세사기처럼 상세가 없는 정액·한도 감면은
 *    적용된 감면 종류와(본세가 같을 때) 감면액으로 견준다.
 */
function diffRateAndReduction(rep: AcquisitionTaxResult, at: AcquisitionTaxResult): string[] {
  const diffs: string[] = [];
  if (!rep.isSurcharged && !at.isSurcharged && (rep.rateType !== at.rateType || rep.appliedRate !== at.appliedRate)) {
    diffs.push("표준세율");
  }
  const types = new Set<AcquisitionReductionType>();
  for (const key of Object.keys(REDUCTION_DETAIL_TYPES) as Array<keyof typeof REDUCTION_DETAIL_TYPES>) {
    const a = rep[key] as DetailWithRate;
    const b = at[key] as DetailWithRate;
    if ((a?.isEligible ?? false) !== (b?.isEligible ?? false) || (a?.reductionRate ?? 0) !== (b?.reductionRate ?? 0)) {
      types.add(REDUCTION_DETAIL_TYPES[key]);
    }
  }
  if (rep.reductionType !== at.reductionType) {
    if (rep.reductionType) types.add(rep.reductionType);
    if (at.reductionType) types.add(at.reductionType);
  } else if (rep.reductionType && rep.acquisitionTax === at.acquisitionTax && rep.reductionAmount !== at.reductionAmount) {
    types.add(rep.reductionType);
  }
  for (const t of types) diffs.push(`${ACQUISITION_REDUCTION_NAMES[t]} 감면`);
  return diffs;
}

/**
 * 연부로 계산된 결과(`rep`)를 검증한다. 다른 날짜로 계산했을 때 세율 구분·감면이 달라지면 던지고,
 * 중과 제도(§13의2) 시행일 전 회차가 있는데 대표일이 중과면 확인 필요 고지만 `rep.warnings`에 더한다.
 *
 * @param calcOnce 이 검사를 거치지 않는 계산 함수(재귀 방지) — 대표 결과와 같은 경로(생애최초 중과 해제 비교 포함)여야 한다
 */
export function guardInstallmentEraSplit(
  input: AcquisitionTaxInput,
  rep: AcquisitionTaxResult,
  calcOnce: (input: AcquisitionTaxInput) => AcquisitionTaxResult
): AcquisitionTaxResult {
  if (rep.taxBaseMethod !== "installment" || !input.installments || input.installments.length < 2) return rep;

  // 등기일 뒤 회차는 등기일에 취득한 것으로 본다(시행령 §20⑭) — 그 회차의 판정일도 대표일이다.
  const dates = [...new Set(sortInstallmentsByDate(input.installments).map((p) => p.paymentDate))]
    .filter((d) => d < rep.acquisitionDate);

  const split: string[] = [];
  for (const date of dates) {
    let at: AcquisitionTaxResult;
    try {
      // 회차·계약일은 그대로 두고 취득일만 그 지급일로 — 등기일을 그날로 넣으면 영 §20⑭로 취득일이 그날이 된다.
      // 연부를 풀어 일반 매매로 다시 계산하면 특수관계인 시가인정액 등 다른 과세표준 경로를 타서 견줄 수 없다.
      at = calcOnce({ ...input, registrationDate: date });
    } catch {
      continue; // 그 날짜 기준으로는 입력 요건이 맞지 않아 견줄 수 없다 — 대표일 결과를 유지
    }
    const diffs = diffRateAndReduction(rep, at);
    if (diffs.length > 0) split.push(`${date}(${diffs.join("·")})`);
  }

  if (split.length > 0) {
    throw new TaxCalculationError(
      TaxErrorCode.INVALID_INPUT,
      `회차마다 세율·감면이 달라 이 계산기로 계산할 수 없습니다 — 회차별 지급일 기준 적용(조세심판원 2016지0555·행정안전부 지방세운영과-208). ` +
        `대표 취득일(${rep.acquisitionDate})과 다른 지급일: ${split.join(", ")}`
    );
  }

  if (rep.isSurcharged && dates.some((d) => d < ACQUISITION_CONST.SURCHARGE_17473_FROM)) {
    rep.warnings.push(
      `회차 중 다주택 중과 제도(2020.8.12.) 시행 전에 낸 회차가 있으나, 중과 여부는 연부금 완납일(그 전에 등기했으면 등기일) 기준으로 판정했습니다 ` +
        `(행정안전부 부동산세제과-1883). ${ACQUISITION.SURCHARGE_17473_GENERAL_APPLICATION}(시행 이후 납세의무가 성립하는 분부터 적용)와 부딪쳐 확인 필요합니다.`
    );
  }
  return rep;
}
