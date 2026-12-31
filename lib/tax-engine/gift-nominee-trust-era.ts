/**
 * §45의2 명의신탁 증여의제 — 행위시법 축 (2018.12.31. 개정).
 *
 * 개정 규정(§4의2②·⑥·⑨, §45의2①②, §47①, §55①3호)은 **2019.1.1. 이후 증여로 의제되는 분**부터
 * 적용한다(그 개정법 부칙 §3). 시행 전에 소유권을 취득하고 명의개서를 하지 않아 시행 후 의제되는
 * 분은 종전 규정(부칙 §6).
 *
 * 개정 전: 납세의무자 = 명의자(수증자), 실제소유자 연대납부(2015·2017 시행본 실측). 합산배제증여재산이
 * 아니어서 §47② 10년 재차증여 가산 대상이다(대법원 2019.6.13. 2018두47974 — 개정은 창설적 규정).
 * 과세표준은 개정 전후 모두 §55①1호 명의신탁재산의 금액(증여재산공제 없음).
 *
 * 2004.1.1.~2018.12.31. 의제분만으로 된 신고는 합산배제 스트림이 아니라 **일반 스트림**으로 계산한다
 * (`isNomineeGeneralStreamFiling`): §47② 합산 · §58 · §57 · §69는 일반 로직, 증여재산공제·비과세·채무는 0.
 * 계산할 수 없는 구성은 `nomineeAggregationGate`가 ⑧·⑫에서 차단한다. 그중 증여재산공제를 받은 회차가 섞인
 * 합산(C4)은 직접 근거를 확인하지 못해 막아 둔다 (계획 Q-1).
 *
 * 2004.1.1. 전 의제분: 과세표준 = 과세가액 − §53 증여재산공제 − §54 재해손실공제(1997·1999·2003 시행본
 * §55① 실측). §55①1호(공제 없음)는 법률 제7010호로 신설돼 2004.1.1. 이후 증여분부터 적용된다(부칙 §2).
 * 1997.1.1. 전(구 상속세법)의 과세표준은 확인하지 않았다. 당시 공제액을 증여세 엔진이 지원하지 않으므로
 * 증여재산가액만 산정하고 **세액 계산은 ⑧·⑫가 차단**한다.
 */
import { aggregatePriorGiftsForGift } from "./gift-prior-aggregation";
import type { PriorAggregationResult } from "./gift-prior-aggregation";
import { GIFT } from "./legal-codes";
import type { EstateItem } from "./types/inheritance-gift.types";
import type { GiftDeductionResult } from "./types/inheritance-gift.types";
import type { GiftDonorRelation } from "./types/inheritance-gift.types";
import type { GiftTaxInput } from "./types/inheritance-gift.types";
import type { PriorGift } from "./types/inheritance-gift.types";

const AMENDMENT_FROM = "2019-01-01";
/** §55①1호(명의신탁재산 금액 = 과세표준) 시행일 */
const NO_DEDUCTION_FROM = "2004-01-01";
/** 명의개서 미이행 의제일(취득 다음 해 말일의 다음 날)이 개정 전 취득분일 수 있는 날 — 2017·2018년 취득 */
const TRANSITION_DATES = ["2019-01-01", "2020-01-01"];

function isoDay(date: string | Date | undefined): string | undefined {
  if (!date) return undefined;
  if (typeof date === "string") return date.slice(0, 10);
  return Number.isNaN(date.getTime()) ? undefined : date.toISOString().slice(0, 10);
}

/** 개정 전(2019.1.1. 전) 증여의제분인가. 증여일 미전달이면 현행. */
export function isPreAmendmentNomineeDate(date: string | Date | undefined): boolean {
  const d = isoDay(date);
  return d !== undefined && d < AMENDMENT_FROM;
}

/** 2004.1.1. 전 증여의제분인가 — 과세표준에서 증여재산공제를 빼던 구간 */
export function isPre2004NomineeDate(date: string | Date | undefined): boolean {
  const d = isoDay(date);
  return d !== undefined && d < NO_DEDUCTION_FROM;
}

/** 부칙 §6(개정 전 취득·명의개서 미이행) 해당 여부를 확인해야 하는 의제일인가 */
export function isNomineeTransitionDate(date: string | Date | undefined): boolean {
  const d = isoDay(date);
  return d !== undefined && TRANSITION_DATES.includes(d);
}

export const PRE_2004_NOMINEE_TAX_MESSAGE =
  "2004.1.1. 전 명의신탁 증여의제는 과세표준 계산이 현행과 다릅니다 (1997~2003년: 증여재산공제 적용, 구 상증법 §55①). 이 세액 계산은 지원하지 않습니다.";

type NomineeItem = Pick<EstateItem, "isAggregationExcludedGift" | "aggregationExcludedClass">;

function isNomineeItem(item: NomineeItem): boolean {
  return item.isAggregationExcludedGift === true && item.aggregationExcludedClass === "nominee_trust";
}

/**
 * 2004.1.1. ≤ 증여일 < 2019.1.1. 이고, 증여재산이 1건 이상이며 전부 명의신탁 증여의제인 신고인가.
 * 이 신고는 합산배제증여재산이 아니므로 일반 스트림으로 계산한다.
 */
export function isNomineeGeneralStreamFiling(giftItems: NomineeItem[], giftDate: string | Date): boolean {
  return (
    isPreAmendmentNomineeDate(giftDate) &&
    !isPre2004NomineeDate(giftDate) &&
    giftItems.length > 0 &&
    giftItems.every(isNomineeItem)
  );
}

// ============================================================
// 일반 스트림 — 엔진 보조
// ============================================================

/** §55①1호 — 과세표준은 명의신탁재산의 금액. 증여재산공제(§53·§53의2)를 적용하지 않는다. */
export function nomineeNoDeduction(): GiftDeductionResult {
  return {
    relationDeduction: 0,
    marriageBirthDeduction: 0,
    totalDeduction: 0,
    breakdown: [{ label: "§55①1호 증여재산공제 없음", amount: 0, lawRef: GIFT.TAX_BASE }],
    appliedLaws: [GIFT.TAX_BASE],
  };
}

/** 일반 스트림 명의신탁에서 적용하지 않는 입력 — 값이 있으면 알린다 */
export function nomineeIgnoredInputWarnings(input: GiftTaxInput): string[] {
  const warnings: string[] = [];
  const { marriageExemption, birthExemption, priorUsedDeduction } = input.deductionInput;
  if ((marriageExemption ?? 0) > 0 || (birthExemption ?? 0) > 0 || (priorUsedDeduction ?? 0) > 0) {
    warnings.push("명의신탁 증여의제는 증여재산공제를 적용하지 않아 공제 입력(혼인·출산·10년 내 기사용 공제)은 반영하지 않았습니다 (상증법 §55①1호)");
  }
  if ((input.exemptions?.length ?? 0) > 0) {
    warnings.push("명의신탁 증여의제의 과세표준은 명의신탁재산의 금액이라 비과세 입력은 반영하지 않았습니다 (상증법 §55①1호)");
  }
  if (input.giftItems.some((i) => (i.assumedDebtForGift ?? 0) > 0)) {
    warnings.push("명의신탁 증여의제의 과세표준은 명의신탁재산의 금액이라 인수 채무 입력은 차감하지 않았습니다 (상증법 §55①1호)");
  }
  return warnings;
}

/** 결과 화면 §47② 합산 근거 echo — 일반 스트림 명의신탁에서만 설정(사전증여 0건 포함) */
export interface NomineeAggregationDetail {
  aggregatedCount: number;
  aggregatedAmount: number;
  appraisalFee: number;
  /** 가장 최근 합산 회차의 산출세액 (priorAggregation.totalComputedTax) */
  latestComputedTax: number;
  /** 합산기간이 지나 직전회차에서 빼는 회차의 산출세액 (R-6) */
  droppedComputedTax?: number;
  /** 10년 안이지만 1999.1.1. 전 증여분이라 5년이 지나 빠진 회차 */
  fiveYearExpired: { giftDate: string; giftAmount: number }[];
}

export function buildNomineeAggregationDetail(
  agg: PriorAggregationResult,
  appraisalFee: number,
): NomineeAggregationDetail {
  return {
    aggregatedCount: agg.matchedPriorGifts.length,
    aggregatedAmount: agg.totalAmount,
    appraisalFee,
    latestComputedTax: agg.totalComputedTax,
    ...(agg.droppedSubPrior
      ? {
          droppedComputedTax:
            (agg.droppedRoundShare?.netTax ?? agg.droppedSubPrior.computedTax ?? 0) + (agg.separateRounds?.dropped.netTax ?? 0),
        }
      : {}),
    fiveYearExpired: agg.fiveYearExpired.map((p) => ({ giftDate: p.giftDate, giftAmount: p.giftAmount })),
  };
}

// ============================================================
// 차단 — ⑧·⑫ 단일 소스
// ============================================================

export type NomineeGateCode = "C10" | "C7" | "C8" | "GROSSUP" | "DECEASED" | "C12" | "C4";

export interface NomineeGateBlock {
  code: NomineeGateCode;
  message: string;
  /** ⑫ Zod issue path */
  path: (string | number)[];
}

const block = (code: NomineeGateCode, path: string, message: string): NomineeGateBlock => ({
  code,
  message,
  path: path.split("."),
});

const MIXED_MESSAGE =
  "2004.1.1.~2018.12.31. 의제분 명의신탁 증여의제를 다른 증여재산과 한 신고로 계산하는 것은 지원하지 않습니다. 「증여재산」 단계에 명의신탁 항목만 남기세요.";
const SPECIAL_MESSAGE =
  "2004.1.1.~2018.12.31. 의제분 명의신탁 증여의제와 조특법 과세특례(§30의5·§30의6)를 함께 계산하는 것은 지원하지 않습니다. 「공제·세액공제」 단계에서 과세특례를 해제하세요.";
const GROSS_UP_MESSAGE =
  "2019.1.1. 전 의제분 명의신탁은 실제소유자가 연대납세의무자입니다. 대납 가산 계산은 지원하지 않습니다.";
const DECEASED_MESSAGE = "사망한 증여자의 증여가 섞인 이 합산 계산은 지원하지 않습니다.";

/**
 * 직전회차의 순증 과세표준이 합산 대상 가액 합과 같은가 (엔진 설계 §3).
 * 크면 그 과세표준에 든 회차가 빠진 것(§58 한도가 산출세액을 넘는다), 작으면 공제를 받은 회차가 있는 것이다.
 */
function priorTaxBaseBlock(agg: PriorAggregationResult): NomineeGateBlock | undefined {
  const latest = agg.matchedPriorGifts[0];
  if (!latest) return undefined;
  const deceased = agg.priorRoundHadDeceasedExclusion;
  // 사망 안분은 분자가 직전회차 가액 하나뿐이라 drop-out·여러 합산 회차와 함께 계산할 수 없다
  if (deceased && (agg.priorRoundHadDropout || agg.matchedPriorGifts.length > 1)) {
    return block("DECEASED", "priorGiftsWithin10Years", DECEASED_MESSAGE);
  }
  const dropped = agg.droppedSubPrior;
  // 과세표준 누락은 `missingPriorRoundInputs`가 막는다 — 여기서 0으로 읽지 않는다
  if (latest.giftTaxBase === undefined || (dropped && dropped.giftTaxBase === undefined)) return undefined;
  // 합산 여부를 정할 과세가액이 비었으면 그 입력 요구(`giftDropoutPriorDeductionIssue`)가 먼저다
  if (agg.undecidedRoundDates) return undefined;
  // 뒤 회차가 1천만원 미달로 합산하지 않은 앞 회차 과세표준은 뒤 회차 ⑤에 없다 — 가산 회차는 더하고 탈락 회차는 뺀다
  const separateBase = (agg.separateRounds?.added.taxBase ?? 0) - (agg.separateRounds?.dropped.taxBase ?? 0);
  // 탈락 회차 ⑤ 가운데 직전 ⑤에 든 몫만 뺀다 — 사망 증여자분(재산-58)·직전 회차 합산기간 밖 증여는 직전 ⑤에 없다
  const notInLatest = (agg.droppedRoundNotInLatest?.deceased ?? 0) + (agg.droppedRoundNotInLatest?.outsideWindow ?? 0);
  // 뺄 몫이 탈락 ⑤보다 크면 그 회차 증여재산공제가 직전 회차의 합산 대상 증여에까지 걸렸다 — 맞는 ⑤는 합계보다 작아야 하므로
  //   합계와 같게 적은 ⑤도 받지 않는다(0으로 잘라 비교하면 통과한다)
  if (dropped && notInLatest > (dropped.giftTaxBase ?? 0)) {
    return block(
      "C4",
      "priorGiftsWithin10Years",
      "합산기간이 지난 회차의 증여재산공제가 가장 최근 회차의 합산 대상 증여에도 적용돼 있습니다. 증여재산공제를 적용받은 회차가 " +
        "있는 명의신탁 합산 계산은 지원하지 않습니다(§55①1호 · §58).",
    );
  }
  const netBase = latest.giftTaxBase + separateBase - ((dropped?.giftTaxBase ?? 0) - notInLatest);
  const deceasedAmount = deceased ? agg.deceasedAggregationDenominator - agg.deceasedSurvivingPriorAmount : 0;
  const explained = agg.totalAmount + deceasedAmount;
  if (explained === netBase) return undefined;

  const droppedLabel = notInLatest > 0 ? "합산기간이 지난 회차의 ⑤ 중 가장 최근 회차에 든 금액" : "합산기간이 지난 회차의 ⑤";
  const baseLabel = dropped
    ? `가장 최근 사전증여 회차의 과세표준 ⑤에서 ${droppedLabel}을 뺀 금액`
    : "가장 최근 사전증여 회차의 과세표준 ⑤";
  const sumLabel = deceased ? "합산 대상·사망 제외 증여재산가액 합계" : "합산 대상 증여재산가액 합계";
  const head = `${baseLabel} ${netBase.toLocaleString("ko-KR")}원이 ${sumLabel} ${explained.toLocaleString("ko-KR")}원`;
  return explained < netBase
    ? block("C12", "priorGiftsWithin10Years", `${head}보다 큽니다. 그 과세표준에 포함된 더 이전 증여(합산기간이 지난 회차 포함)를 사전증여 행으로 추가하세요. (§58)`)
    : block("C4", "priorGiftsWithin10Years", `${head}보다 작습니다. 증여재산공제 등을 적용받은 회차가 있는 명의신탁 합산 계산은 지원하지 않습니다(§55①1호 · §58). ⑤를 잘못 옮겼다면 합산 후 누적 과세표준으로 고치세요.`);
}

/** 명의신탁 증여의제 신고에서 세액 계산을 막아야 하는 사유. 없으면 undefined */
export function nomineeAggregationGate(args: {
  /** 계산에 들어가는 증여재산 전부 (부동산 + 주식) */
  giftItems: NomineeItem[];
  /** `isHeir`는 §47② 합산이 읽지 않는다 — ⑫(Zod 출력)에서는 optional */
  priorGifts: (Omit<PriorGift, "isHeir"> & { isHeir?: boolean })[];
  giftDate: string;
  donor: GiftDonorRelation;
  specialTreatment: "startup" | "family_business" | undefined;
  /** 대납 gross-up 여부 = donorPaysGiftTax && donorHasJointLiability !== true */
  grossUp: boolean;
}): NomineeGateBlock | undefined {
  const { giftItems, giftDate } = args;
  const hasNominee = giftItems.some(isNomineeItem);
  if (hasNominee && isPre2004NomineeDate(giftDate)) return block("C10", "giftDate", PRE_2004_NOMINEE_TAX_MESSAGE);
  if (!hasNominee || !isPreAmendmentNomineeDate(giftDate)) return undefined;
  if (!isNomineeGeneralStreamFiling(giftItems, giftDate)) return block("C7", "giftItems", MIXED_MESSAGE);
  if (args.specialTreatment) return block("C8", "creditInput.specialTreatment", SPECIAL_MESSAGE);
  if (args.grossUp) return block("GROSSUP", "donorPaysGiftTax", GROSS_UP_MESSAGE);
  return priorTaxBaseBlock(aggregatePriorGiftsForGift(args.priorGifts as PriorGift[], giftDate, args.donor));
}
