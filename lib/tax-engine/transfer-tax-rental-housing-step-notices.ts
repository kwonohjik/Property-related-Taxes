/**
 * STEP 2.5 헬퍼(분리) — 특례 적용 뒤 고지·steps 조립.
 *
 * `transfer-tax-rental-housing-step.ts`의 800줄 정책 분리(P-05-a 분리 — 기능 변경 0). 두 함수 모두 원래 `runRentalHousingExceptionStep` 본문의
 * 같은 구간을 그대로 옮긴 것이다 — 순서(steps push·`splitDetail` 변이)는 종전과 같다. 순수 함수(DB 호출 없음).
 */

import { calculateHoldingPeriod } from "./tax-utils";
import { TRANSFER_RENTAL_HOUSING } from "./legal-codes/transfer";
import { NBL } from "./legal-codes/transfer";
import { TRANSFER } from "./legal-codes/transfer";
import { CRISIS_ACQ_EXCLUSION_WINDOW } from "./legal-codes/surcharge-transition";
import { isPhrpScenarioId } from "./transfer-tax/rental-housing-exception/display-labels";
import { nontaxableIncomeLabel } from "./transfer-tax/rental-housing-exception/display-labels";
import { buildPrhpTable2ReadingNotice } from "./transfer-tax-rental-housing-judge";
import { buildRentalPeriodPendingNotice } from "./transfer-tax-rental-housing-judge";
import { prhpSurchargeUnverifiedNotice } from "./transfer-tax-rental-housing-judge";
import type { CalculationStep, TransferTaxInput } from "./types/transfer.types";
import type { SplitGainResult } from "./types/transfer-split-gain.types";
import type { RentalHousingExceptionResult } from "./transfer-tax/rental-housing-exception/types";
import { highValueExcessRulingNoticeText } from "./transfer-tax-appurtenant-land";
import { laterLandExemptNotice } from "./transfer-tax-appurtenant-land";
import { laterLandExclusionCause } from "./transfer-tax-appurtenant-land";
import { splitAppurtenantExcess } from "./transfer-tax-rental-housing-nbl-split";
import { splitLaterAcquiredLand } from "./transfer-tax-rental-housing-nbl-split";
import { toNonBusinessLandPart } from "./transfer-tax-rental-housing-nbl-split";
import { buildCalculatedTaxStep } from "./transfer-tax-split-rate";
import type { calcTax } from "./transfer-tax-rate-calc";
import { applyRentalLthdPartsToSplit } from "./transfer-tax-rental-housing-lthd-parts";
import { rentalLandHoldingResidence } from "./transfer-tax-rental-housing-lthd-parts";
import { isLthdExclusionClause4Era } from "./legal-codes/transfer-lthd-exclusion";
import { TRANSFER_AMENDMENT_2027 } from "./legal-codes/transfer-amendment-2027";

/** §155⑳ 특례 경로의 다주택 중과 장특 배제 고지(2027.12.31.까지 양도). */
export const RENTAL_SURCHARGE_LTHD_EXCLUDED_NOTICE =
  "다주택 중과세율을 적용하는 주택이라 장기보유특별공제를 적용하지 않았습니다(소득세법 §95② — 제104조제7항 각 호에 따른 자산은 공제 대상에서 제외).";

/** SR1225-63 — 양도일에 맞는 고지와 근거. 2028.1.1. 이후는 §95④ 2호 · 「장기거주 소득공제」다. `crisisAcq`는 위기 취득(세율만 기본세율) 갈래다. */
export function rentalSurchargeLthdExcluded(transferDate: Date, crisisAcq = false): { notice: string; basis: string } {
  if (!isLthdExclusionClause4Era(transferDate)) {
    return { notice: crisisAcq ? RENTAL_SURCHARGE_LTHD_EXCLUDED_CRISIS_ACQ_NOTICE : RENTAL_SURCHARGE_LTHD_EXCLUDED_NOTICE, basis: "소득세법 §95②" };
  }
  const basis = TRANSFER_AMENDMENT_2027.LTHD_EXCLUSION_SURCHARGE;
  const notice = crisisAcq
    ? `${CRISIS_ACQ_LEAD}장기거주 소득공제를 적용하지 않았습니다(${basis} — 같은 항 자산은 공제 대상에서 제외).`
    : `다주택 중과세율을 적용하는 주택이라 장기거주 소득공제를 적용하지 않았습니다(${basis} — 제104조제7항 각 호에 따른 자산은 공제 대상에서 제외).`;
  return { notice, basis };
}

/** 위기 취득 고지의 앞머리 — 양도일 연혁과 무관한 부분 */
const CRISIS_ACQ_LEAD =
  `양도 주택을 ${CRISIS_ACQ_EXCLUSION_WINDOW.start}부터 ${CRISIS_ACQ_EXCLUSION_WINDOW.end}까지 취득해 다주택 중과세율 대신 기본세율을 적용했지만, ` +
  "다주택 중과 대상(제104조제7항 각 호에 따른 자산)이라 ";

/**
 * MHS2612-MS-18 — 위기 취득(부칙 §14① · 세율만 기본세율)인 ⑳ 주택의 장기보유특별공제 배제 고지.
 * 기존 `RENTAL_SURCHARGE_LTHD_EXCLUDED_NOTICE`는 「중과세율을 적용하는 주택」이라 써서 이 갈래에는 사실과 맞지 않는다.
 * 날짜 표기는 중과 판정 설명문(`multi-house-surcharge-narrative-steps.ts`)과 같은 상수다.
 */
export const RENTAL_SURCHARGE_LTHD_EXCLUDED_CRISIS_ACQ_NOTICE =
  `${CRISIS_ACQ_LEAD}장기보유특별공제를 적용하지 않았습니다(${TRANSFER.LONG_TERM_DEDUCTION} — 같은 항 자산은 공제 대상에서 제외).`;

type NblSplit = ReturnType<typeof splitAppurtenantExcess>;
type LaterLandSplit = ReturnType<typeof splitLaterAcquiredLand>;

export interface RentalSpecialNoticeArgs {
  effectiveInput: TransferTaxInput;
  rhe: RentalHousingExceptionResult;
  splitDetail?: SplitGainResult;
  nbl: NblSplit;
  laterLand: LaterLandSplit;
  holdYears: number;
  /** 거주 연수 — 파트 보유·거주 분해 echo(2028 표1은 거주율과 높은 것) */
  liveYears: number;
  landCap: ReturnType<typeof rentalLandHoldingResidence>["landCap"];
  rheBasis: string;
  rheBasisShort: string;
  provisoLabel?: string;
  steps: CalculationStep[];
}

export interface RentalSpecialNotices {
  appurtenantLthdNotice?: string;
  periodPendingNotice?: string;
  table2ReadingNotice?: string;
  highValueExcessNotice?: string;
  laterLandNotice?: string;
  laterLandPhrpNotice?: string;
}

/** 특례 적용 직후 고지 6종을 만들고 그에 딸린 steps(확인 필요·회신 방식·특례 적용·§161 분자 음수)를 싣는다. */
export function buildRentalSpecialNotices(a: RentalSpecialNoticeArgs): RentalSpecialNotices {
  const { effectiveInput, rhe, splitDetail, nbl, laterLand, holdYears, rheBasis, rheBasisShort, provisoLabel, steps } = a;
  // ── 특례 적용: taxableGain을 특례 결과로 대체하고 최종 결과 반환 ──
  // 파트별 장특을 결과 카드(splitDetail 파트)에 채우고, 기본통칙 95-0…1로 토지분 공제율이 달라졌으면(또는 토지를 나중에 취득해 직접 입력 거주를 토지 보유 개월로 상한했으면) 고지한다.
  const appurtenantLthdNotice = applyRentalLthdPartsToSplit(splitDetail, rhe, effectiveInput.transferDate, a.liveYears, a.landCap);
  const periodPendingNotice = buildRentalPeriodPendingNotice(rhe.eligibility.periodPendingUnitIndexes);
  // #15(S06-5) — 2호 부분 표2 독법 고지. 결론(세액)은 바꾸지 않고 두 독법이 갈릴 때만 단다.
  const table2ReadingNotice = buildPrhpTable2ReadingNotice(
    effectiveInput, rhe.scenarioId, rhe.formulaTrace.part2, holdYears,
  );
  if (table2ReadingNotice) {
    steps.push({
      label: "장기임대주택 거주주택 비과세 특례 — 확인 필요",
      formula: table2ReadingNotice,
      amount: 0,
      legalBasis: rheBasis,
    });
  }
  // 고가주택 + 배율 초과 부수토지 — 어떤 산식으로 안분했는지 남긴다. A2는 재산세제과-915 회신 방식, B2는 그 회신을 적용하지 않았다는 사실(결합 근거 없음).
  // 자기 배율 초과분이 없는 카드(함께 양도 단위 몫만 받은 주택 카드)는 고지하지 않는다 — 일반 경로(`highValueExcessFormulaNotice` — `nonBusinessLandPart`가 있을 때만)와
  // 같다. 그 고지는 초과분을 가진 카드가 낸다(⑳ 묶음만 같은 문구가 두 줄 나왔다).
  const rulingTrace = rhe.formulaTrace.highValueExcessRuling;
  const highValueExcessNotice = rulingTrace && nbl
    ? highValueExcessRulingNoticeText(effectiveInput.transferDate)
    : nbl && rhe.scenarioId === "RH-B2"
      ? "고가주택에 배율 초과 부수토지가 함께 있으나, 직전거주주택보유주택(소득세법 시행령 §161② 안분) 계산에는 기획재정부 재산세제과-915(2011.10.27.) 회신 방식을 적용하지 않았습니다 — " +
        "이 경우 회신 방식과 같은 영 §161 안분을 합치는 순서를 정할 근거를 확인하지 못해, 배율 초과분을 안분 전에 떼어낸 주택분에 §161②를 적용하는 방식으로 계산했습니다 — 확인이 필요합니다"
      : undefined;
  // T-7(나중 상속 토지분 제외)·5A(수용 단서로 나중 취득 토지분 비과세) 고지 — 일반 경로와 같은 함수·문구. 특례가 적용된 결과는 비과세·부분비과세다.
  // B도 나중 취득 토지분을 제외하므로(별건 ⑦) A와 같은 고지를 낸다(T-7·5A는 G-3 성립·불성립으로 갈려 동시에 나지 않는다).
  const laterLandNotice = laterLandExemptNotice(effectiveInput, splitDetail, true) ?? undefined;
  // B — 그 토지분을 떼고 나머지에만 §161 안분을 적용한 결합은 정면 해석이 없다(별건 ⑦ 해석례 검색 2026-10-19) — 확인 필요.
  const laterLandPhrpNotice =
    isPhrpScenarioId(rhe.scenarioId) && laterLand && splitDetail
      ? (() => {
          const held = calculateHoldingPeriod(effectiveInput.landAcquisitionDate!, effectiveInput.transferDate);
          return (
            `직전거주주택보유주택(§155⑳ 시나리오 B) 계산도 일반 경로와 같이, 주택보다 나중에 취득해 「소득세법 시행령」 제154조 제1항 ${
              laterLandExclusionCause(effectiveInput) === "residence" ? "거주요건" : "보유요건"
            }에 못 미치는 ` +
            `부수토지분(보유 ${held.years}년 ${held.months}개월)을 비과세에서 제외해 전액 과세하고 나머지 주택분에만 §161 기준시가 안분을 적용했습니다 — ` +
            `이 토지분과 §161 안분의 결합을 정면으로 다룬 해석은 확인하지 못했습니다` +
            (splitDetail!.building.gain < 0
              ? ` · 건물분 양도차손 ${(-splitDetail!.building.gain).toLocaleString("ko-KR")}도 §161 안분과 결합하는 방법을 정한 근거를 확인하지 못해 0으로 계산했습니다`
              : "") +
            ` — 확인 필요`
          );
        })()
      : undefined;
  if (laterLandPhrpNotice) {
    steps.push({
      label: "장기임대주택 거주주택 비과세 특례 — 확인 필요",
      formula: laterLandPhrpNotice,
      amount: 0,
      legalBasis: rheBasis,
    });
  }
  if (rulingTrace) {
    steps.push({
      label: "고가주택 + 배율 초과 부수토지 — 재산세제과-915 회신 방식",
      formula:
        `기준면적 이내 토지분 = 전체 부수토지 양도차익 ${rulingTrace.wholeLandGain.toLocaleString("ko-KR")}의 안분값 ${rulingTrace.wholeLandProrated.toLocaleString("ko-KR")} − 배율 초과분 ${rulingTrace.excessGain.toLocaleString("ko-KR")}` +
        `${rulingTrace.wholeLandProrated - rulingTrace.excessGain < 0 ? " (음수여서 0)" : ""} = ${rulingTrace.landTaxableGain.toLocaleString("ko-KR")} · ` +
        `건물분 안분값 ${rulingTrace.buildingTaxableGain.toLocaleString("ko-KR")} → 과세 양도차익 ${rulingTrace.taxableBeforeLthd.toLocaleString("ko-KR")}에 표2 장기보유특별공제를 적용해 과세대상 양도소득금액 ${rhe.taxableGain.toLocaleString("ko-KR")}`,
      amount: rhe.taxableGain,
      legalBasis: rheBasis,
    });
  }
  steps.push({
    label: "장기임대주택 보유자 거주주택 비과세 특례",
    // §161은 B(직전거주주택보유주택)만 거친다 — A(RH-A1·A2)는 §155⑳ 전단 → §154①이다(S06-8).
    formula: `${rheBasisShort}${isPhrpScenarioId(rhe.scenarioId) ? " + §161" : ""} — ${rhe.scenarioId} 시나리오 적용${provisoLabel ? ` · ${provisoLabel}` : ""}`,
    amount: rhe.taxableGain,
    legalBasis: rheBasis,
  });
  // §161 안분 분자가 음수(기준시가 하락)라 0으로 계산했으면 그 사실과 근거를 남긴다(결정 #22 S06-4) — 곱셈 식으로는 보이지 않는다.
  if (rhe.formulaTrace.numerator1Clamped) {
    steps.push({
      label: "§161 안분 분자 음수 — 1호 0으로 계산",
      formula:
        "직전거주주택 양도 당시 기준시가가 취득 당시 기준시가보다 작아 분자(직전 양도 당시 − 취득 당시)가 음수입니다 — 과세대상 양도소득금액이 없는 것으로 계산했습니다" +
        "(사전-2021-법규재산-0585는 §161①의 분자 음수에 대한 회신이며, 이 계산의 §161②1호에는 유추 적용했습니다 — 확인 필요).",
      amount: 0,
      legalBasis: TRANSFER_RENTAL_HOUSING.PIT_RD_161_1,
    });
  }
  if (rhe.formulaTrace.numerator2Clamped) {
    steps.push({
      label: "§161 안분 분자 음수 — 2호 0으로 계산",
      formula:
        "현 양도 당시 기준시가가 직전거주주택 양도 당시 기준시가보다 작아 분자(현 양도 당시 − 직전 양도 당시)가 음수입니다 — §161②2호를 0으로 계산했습니다" +
        "(사전-2021-법규재산-0585를 유추 적용했으며 §161②2호를 직접 다룬 해석은 확인되지 않았습니다 — 확인 필요).",
      amount: 0,
      legalBasis: TRANSFER_RENTAL_HOUSING.PIT_RD_161_2_2,
    });
  }
  return { appurtenantLthdNotice, periodPendingNotice, table2ReadingNotice, highValueExcessNotice, laterLandNotice, laterLandPhrpNotice };
}

export interface RentalTaxStageStepsArgs {
  effectiveInput: TransferTaxInput;
  rhe: RentalHousingExceptionResult;
  splitDetail?: SplitGainResult;
  nbl: NblSplit;
  laterLand: LaterLandSplit;
  /** `taxAtHousingIncome`가 돌려준 나중 취득 토지분 파트별 세율 결과 */
  laterLandTax?: { partRateBasisApplied?: boolean };
  rheTaxResult: ReturnType<typeof calcTax>;
  rheTaxBase: number;
  rheBasis: string;
  surchargeLthdNotice?: string;
  steps: CalculationStep[];
}

/** 세액 산출 직후 steps(직전거주주택 중과 확인 필요 · 장특 배제 · 비사업용 토지분 · 나중 취득 토지분 · 비과세 양도소득금액)와 echo 변이를 처리한다. */
export function pushRentalTaxStageSteps(a: RentalTaxStageStepsArgs): {
  prhpSurchargeNotice?: string;
  gain95Applied: number;
  nontaxableGainAmount: number;
} {
  const { effectiveInput, rhe, splitDetail, nbl, laterLand, laterLandTax, rheTaxResult, rheTaxBase, rheBasis, surchargeLthdNotice, steps } = a;
  // 결정 #20 성립 B — 직전거주주택보유주택이 성립했는데 다주택 중과가 붙으면 그 기간분 중과가 해석 미확보임을 알린다(사용자 결정 2026-10-14: 현행 유지).
  const prhpSurchargeNotice = prhpSurchargeUnverifiedNotice(effectiveInput, rheTaxResult.surchargeType);
  if (prhpSurchargeNotice) {
    steps.push({
      label: "직전거주주택보유주택 다주택 중과 — 확인 필요",
      formula: prhpSurchargeNotice,
      amount: 0,
      legalBasis: rheBasis,
    });
  }
  if (surchargeLthdNotice) {
    steps.push({
      label: "장기보유특별공제 배제 — 다주택 중과",
      stepKey: "lthd_excluded",
      formula: surchargeLthdNotice,
      amount: 0,
      legalBasis: rentalSurchargeLthdExcluded(effectiveInput.transferDate).basis,
    });
  }
  if (nbl) {
    steps.push(nbl.step);
    if (laterLand?.step) steps.push(laterLand.step);
    // §104⑤ 비교과세를 수행했으면 그 사실을 노출한다 — 종전 특례 경로는 산출세액 단계를
    // 아예 emit하지 않아 파트별 세율·비교 결과가 침묵했다(분리가 있을 때만 추가 — 회귀 0).
    steps.push({
      label: "산출세액",
      formula:
        `과세표준 ${rheTaxBase.toLocaleString("ko-KR")} × 세율 ` +
        `${Math.round(rheTaxResult.appliedRate * 100)}%` +
        (rheTaxResult.progressiveDeduction
          ? ` - 누진공제 ${rheTaxResult.progressiveDeduction.toLocaleString("ko-KR")}`
          : "") +
        (rheTaxResult.shortTermNote ? ` (${rheTaxResult.shortTermNote})` : ""),
      amount: rheTaxResult.calculatedTax,
      legalBasis: NBL.MAIN,
    });
    // 결과 카드·신고서가 파트 내역을 읽는다 — 일반 경로(`applyHousingLandExclusions`)와 같은 형태.
    if (splitDetail) {
      splitDetail.nonBusinessLandPart = toNonBusinessLandPart(nbl);
    }
  }
  // G-3 — 비과세에서 뗀 나중 취득 토지분. 파트 echo(`land.*`)는 주택분 기준이라 이 토지분이 보이지 않으므로 신고서·명세가 읽을 echo를 따로 싣는다.
  // 배율 초과분이 없으면 위 nbl 블록을 타지 않으므로 사유 단계와 파트별 세율 산출세액 단계를 여기서 싣는다.
  if (laterLand) {
    if (!nbl) {
      if (laterLand.step) steps.push(laterLand.step);
      steps.push(buildCalculatedTaxStep(rheTaxResult, rheTaxBase));
    }
    if (splitDetail) {
      splitDetail.partRateBasisApplied = laterLandTax?.partRateBasisApplied;
      splitDetail.laterLandPart = {
        gain: laterLand.gain,
        holdingYears: laterLand.holdingYears,
        longTermRate: laterLand.longTermRate,
        longTermDeduction: laterLand.longTermDeduction,
      };
    }
  }

  // 비과세 양도소득금액 = §95① 양도소득금액 − 과세대상 양도소득금액. §95① 양도소득금액은 **실제 적용한 장특표** 기준이다 —
  // A(RH-A1·A2)는 표2(1세대 1주택), B는 표1(`rhe.appliedTable`). 종전에는 표1로 고정해 A2가 표1 장특·「소령 §161①」을 표시했다(S06-8).
  // 명세서 카드 "비과세 양도소득금액" 행에서 step.formula 자동 매핑.
  const gain95Applied = rhe.appliedTable === "table-2" ? rhe.formulaTrace.gain95Table2 : rhe.formulaTrace.gain95Table1;
  const nontaxableGainAmount = Math.max(0, gain95Applied - rhe.taxableGain);
  if (nontaxableGainAmount > 0) {
    steps.push({
      label: nontaxableIncomeLabel(rhe.scenarioId),
      formula: `§95① 양도소득금액 ${gain95Applied.toLocaleString("ko-KR")} − 과세대상 양도소득금액 ${rhe.taxableGain.toLocaleString("ko-KR")} = ${nontaxableGainAmount.toLocaleString("ko-KR")}`,
      amount: nontaxableGainAmount,
      legalBasis: rheBasis,
    });
  }

  return { prhpSurchargeNotice, gain95Applied, nontaxableGainAmount };
}
