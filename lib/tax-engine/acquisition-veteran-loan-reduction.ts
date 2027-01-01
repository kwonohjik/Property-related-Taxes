/**
 * 국가유공자 등 대부금 취득 취득세 면제 판정 — 지방세특례제한법 §29①
 * (계획: docs/00-pm/acquisition-veteran-calamity-29-92.plan.md §3·§5 · 결정 Q-1~Q-3 2026-12-18)
 *
 * 감면 후보로 얹는다(D-2) — 과세표준을 초과분으로 바꾸지 않는다. 1호(전용 85㎡ 이하 주택)는 대부금 초과분 포함 전액 면제,
 * 2호(그 밖의 부동산)는 「대부금을 초과하는 부분은 제외」 — 감면액 = 산출세액 − 초과분 세액(`recalc`).
 * 지방교육세·농특세 6호는 초과분으로 다시 계산한 차이(감면분 농특세는 비과세 — 농특세령 §4⑦5호). §177의2 최소납부 제외.
 * 필수 입력 미입력은 불성립 + 「…입력 필요」 사유(차단은 화면 ⑧ · Zod ⑫ 몫) — 빈칸을 0·false로 메꾸지 않는다.
 * 시점 게이트는 `acquisition-veteran-calamity-era.ts` 단일 소스. 날짜는 문자열 비교.
 */
import { ACQUISITION_VETERAN_CALAMITY as L, ACQUISITION_VETERAN_CALAMITY_CONST as C } from "./legal-codes";
import { round2 } from "./area-utils";
import { isLuxuryReductionExcluded } from "./acquisition-surcharge/luxury";
import { reductionExclusionBasis } from "./acquisition-surcharge/luxury";
import { ruralDecreeListBasis } from "./acquisition-rural-decree-era";
import { resolveVeteranLoanRegime, veteranLoanReceiptDeadline } from "./acquisition-veteran-calamity-era";
import type { ReplacementRecalc } from "./acquisition-replacement-reduction";
import type { AdditionalTaxResult } from "./acquisition-tax-rate";
import { isRealIsoDate } from "./utc-date";
import type { VeteranCalamityReductionInput, VeteranLoanDetail } from "./types/acquisition-veteran-calamity.types";

const won = (n: number) => n.toLocaleString("ko-KR");

/** 대부 목적(구입·신축·개량) — 유상·원시취득(Q-3) */
export const VETERAN_LOAN_CAUSES: readonly string[] = ["purchase", "auction", "exchange", "new_construction", "extension", "reconstruction"];
const VETERAN_LOAN_PROPERTIES: readonly string[] = ["housing", "land", "land_farmland", "building"];

export interface VeteranLoanArgs {
  input: VeteranCalamityReductionInput & { acquiredBy?: string; areaSqm?: number; acquisitionCause?: string; isLuxuryProperty?: boolean; luxuryType?: string };
  propertyType: string;
  /** 부담부증여 재정의 뒤 원인 */
  acquisitionCause: string;
  acquisitionDate: string;
  /** 지방세법 §10 취득세 과세표준 */
  taxBase: number;
  /** 감면 상한 세액 — 단독이면 산출세액, 순차 적용(§73·§92 뒤)이면 남은 세액 */
  acquisitionTax: number;
  /** 감면 전 산출 취득세(중과 반영) */
  fullTax: number;
  /** 감면 전 부가세 · 농특세 6호(비과세 판정 반영 후) */
  additional: AdditionalTaxResult;
  ruralSpecialTax: number;
  recalc: ReplacementRecalc;
  isSurcharged: boolean;
}

export function assessVeteranLoanReduction(args: VeteranLoanArgs): VeteranLoanDetail {
  const { input, taxBase, acquisitionDate } = args;
  const acq = acquisitionDate.slice(0, 10);
  const regime = resolveVeteranLoanRegime(acq);
  const legalBasis: string[] = [L.SECTION_29_1];
  const warnings: string[] = [];
  const reasons: string[] = [];
  const base = { amount: 0, localEducationTaxReduction: 0, ruralSpecialTaxReduction: 0 };
  const fail = (): VeteranLoanDetail => ({ ...base, isEligible: false, warnings, ineligibleReasons: reasons, legalBasis });

  if (regime.outOfRange === "before_2011") {
    reasons.push(`취득일(${acq})이 2011.1.1. 전입니다 — 이 계산기는 2011.1.1. 이후 취득분만 판정합니다(확인 필요).`);
    return fail();
  }
  if (regime.outOfRange === "sunset") {
    reasons.push(`감면 기한 경과 — ${L.SECTION_29_1}는 2026년 12월 31일까지 취득하는 부동산에 적용합니다 (취득일 ${acq})`);
    return fail();
  }
  if (input.acquiredBy !== undefined && input.acquiredBy !== "individual") {
    reasons.push(`${L.SECTION_29_1}는 대부금을 받은 사람(개인)이 취득하는 경우에 적용합니다.`);
  }
  if (!VETERAN_LOAN_CAUSES.includes(args.acquisitionCause) || (input.acquisitionCause !== undefined && !VETERAN_LOAN_CAUSES.includes(input.acquisitionCause))) {
    reasons.push("취득 원인이 매매(분양 포함)·공매·경매·교환·신축·증축·개축이 아니면 대부금 감면 대상이 아닙니다(증여·상속·부담부증여·간주취득 등 제외 — 대부 목적은 구입·신축·개량).");
  }
  if (!VETERAN_LOAN_PROPERTIES.includes(args.propertyType)) {
    reasons.push("물건 유형이 주택·토지·농지·건물이 아니면 대상이 아닙니다.");
  }
  if (isLuxuryReductionExcluded(input, acquisitionDate)) {
    reasons.push(`고급주택·골프장·고급오락장·고급선박 등 사치성 재산은 ${reductionExclusionBasis(acquisitionDate)}에 따라 감면 대상에서 제외됩니다.`);
    legalBasis.push(reductionExclusionBasis(acquisitionDate));
  }

  // 1호(전용 85㎡ 이하 주택) 판정 — 주택은 면적 미입력이면 1호·2호를 가를 수 없다
  const isHousing = args.propertyType === "housing";
  let clause: "ho1" | "ho2" = "ho2";
  if (isHousing) {
    if (input.areaSqm === undefined || input.areaSqm <= 0) reasons.push("주택은 전용면적을 입력해야 1호(85㎡ 이하)·2호를 판정할 수 있습니다.");
    else if (round2(input.areaSqm) <= C.HOUSING_MAX_AREA_SQM) clause = "ho1";
  }
  const loan = input.veteranLoanAmount;
  if (clause === "ho2" && (loan === undefined || loan <= 0)) reasons.push("대부금(원)을 입력해야 합니다 — 전용 85㎡ 이하 주택이 아니면 대부금 범위만 면제합니다.");

  // 수령일 — 2019.1.1. 이후 취득일 + 60일 이내, 그 전은 취득일까지(조심 2012지0047)
  const receipt = input.veteranLoanReceiptDate && input.veteranLoanReceiptDate !== "" ? input.veteranLoanReceiptDate.slice(0, 10) : undefined;
  const deadline = veteranLoanReceiptDeadline(acq);
  if (receipt === undefined) reasons.push("대부금 수령일을 입력해야 합니다.");
  else if (!isRealIsoDate(receipt)) reasons.push(`대부금 수령일(${receipt})이 달력에 없는 날짜입니다.`);
  else if (receipt > deadline) {
    reasons.push(regime.within60Days
      ? `대부금 수령일(${receipt})이 취득일(${acq})부터 60일(${deadline}) 이내가 아닙니다 — 「부동산 취득일부터 60일 이내에 대부금을 수령하는 경우를 포함한다」 요건 미충족 (${L.SECTION_29_1})`
      : `대부금 수령일(${receipt})이 취득일(${acq}) 뒤입니다 — 2018.12.31. 이전 취득은 취득일까지 대부금을 받아야 합니다(「대부금으로 취득」 · 조심 2012지0047).`);
  }
  if (reasons.length > 0) return fail();

  legalBasis.push(L.MIN_TAX_EXCLUDED_177_2, ruralDecreeListBasis(acq, L.RURAL_EXEMPT_DECREE_4_7_5, L.RURAL_EXEMPT_DECREE_4_6_5));
  const excess = clause === "ho1" ? 0 : taxBase - Math.min(loan!, taxBase);
  const { tax: excessTax, additional: excessAdd } = args.recalc(excess);
  const amount = Math.min(args.acquisitionTax, Math.max(0, args.fullTax - excessTax));
  const edu = Math.max(0, args.additional.localEducationTax - excessAdd.localEducationTax);
  const rural6 = Math.max(0, args.ruralSpecialTax - Math.min(args.ruralSpecialTax, excessAdd.ruralSpecialTax));

  const formula = clause === "ho1"
    ? `국가유공자 대부금 감면 — 전용 85㎡ 이하 주택: 산출 취득세 ${won(args.fullTax)}원 전액 면제(최소납부 적용 제외)`
    : `대부금 초과분 ${won(excess)}원 = 과세표준 ${won(taxBase)}원 − 대부금 ${won(Math.min(loan!, taxBase))}원 → 초과분 취득세 ${won(excessTax)}원 · 감면액 = ${won(args.fullTax)}원 − ${won(excessTax)}원 = ${won(args.fullTax - excessTax)}원`;

  warnings.push(`${L.SECTION_29_1} 면제 적용 — 최소납부 85% 적용 제외(${L.MIN_TAX_EXCLUDED_177_2}). 이 부동산의 취득을 위해 받은 대부금이어야 하고(다른 부동산용 대부 불인정 — 지방세특례제도과-2376), 대부 취소 시 감면 대상이 아닙니다.`);
  if (clause === "ho2") {
    warnings.push("「대부금을 초과하는 부분」의 산정 방식(과세표준 − 대부금)과, 선형보간 구간 주택의 초과분에도 전체 가액 기준 세율을 적용하는 점은 직접 해석례를 찾지 못했습니다(확인 필요).");
    if (args.propertyType === "land" || args.propertyType === "land_farmland") warnings.push("주택의 토지를 따로 취득한 경우는 2호로 계산합니다 — 토지분만 별도 취득한 부분의 감면 여부는 조세심판례(조심 2022지0426)가 불인정한 바 있어 확인 필요입니다.");
  }
  if (args.isSurcharged) warnings.push("다주택·법인 등 중과세율이 걸려도 산출세액 전액을 면제 대상으로 보았습니다 — 중과분 면제 여부는 직접 해석례를 찾지 못했습니다(확인 필요).");
  warnings.push("공동명의 취득은 대부금을 받은 사람의 지분에 대해서만 적용합니다(지분별 계산은 하지 않았습니다 — 확인 필요). 상속인이 대부 대상자인 경우(지방세특례제도과-3129)는 이 계산기가 다루지 않습니다.");

  return {
    isEligible: true, clause, amount, excess, excessTax, receiptDeadline: deadline,
    localEducationTaxReduction: edu, ruralSpecialTaxReduction: rural6, formula, warnings, ineligibleReasons: [], legalBasis,
  };
}
