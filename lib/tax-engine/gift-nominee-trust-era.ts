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
 * ⚠️ 개정 전 건의 §47② 합산 계산은 지원하지 않는다 — 합산 대상 사전증여가 있으면 ⑧·⑫가 차단한다.
 *
 * 2004.1.1. 전 의제분: 과세표준 = 과세가액 − §53 증여재산공제 − §54 재해손실공제(1997·1999·2003 시행본
 * §55① 실측). §55①1호(공제 없음)는 법률 제7010호로 신설돼 2004.1.1. 이후 증여분부터 적용된다(부칙 §2).
 * 1997.1.1. 전(구 상속세법)의 과세표준은 확인하지 않았다. 당시 공제액을 증여세 엔진이 지원하지 않으므로
 * 증여재산가액만 산정하고 **세액 계산은 ⑧·⑫가 차단**한다.
 */
import { aggregatePriorGiftsForGift } from "./gift-prior-aggregation";
import type { EstateItem, GiftDonorRelation, PriorGift } from "./types/inheritance-gift.types";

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

export const PRE_AMENDMENT_NOMINEE_PRIOR_MESSAGE =
  "2019.1.1. 전 명의신탁 증여의제는 같은 증여자의 10년 내 사전증여와 합산해야 합니다 (상증법 §47② · 대법원 2018두47974). 이 합산 계산은 지원하지 않습니다.";

export const PRE_2004_NOMINEE_TAX_MESSAGE =
  "2004.1.1. 전 명의신탁 증여의제는 과세표준 계산이 현행과 다릅니다 (1997~2003년: 증여재산공제 적용, 구 상증법 §55①). 이 세액 계산은 지원하지 않습니다.";

type NomineeItem = Pick<EstateItem, "isAggregationExcludedGift" | "aggregationExcludedClass">;

function hasNomineeItem(giftItems: NomineeItem[]): boolean {
  return giftItems.some((i) => i.isAggregationExcludedGift && i.aggregationExcludedClass === "nominee_trust");
}

/** 명의신탁 항목의 세액 계산을 막아야 하는 사유 — ⑧·⑫ 공용. 없으면 undefined */
export function nomineeEraBlockMessage(
  giftItems: NomineeItem[],
  priorGifts: Parameters<typeof hasPreAmendmentNomineePriorConflict>[1],
  giftDate: string,
  donor: GiftDonorRelation,
): string | undefined {
  if (isPre2004NomineeDate(giftDate) && hasNomineeItem(giftItems)) return PRE_2004_NOMINEE_TAX_MESSAGE;
  return hasPreAmendmentNomineePriorConflict(giftItems, priorGifts, giftDate, donor)
    ? PRE_AMENDMENT_NOMINEE_PRIOR_MESSAGE
    : undefined;
}

/** 개정 전 명의신탁 항목이 있고 §47② 합산 대상 사전증여가 있는가 */
export function hasPreAmendmentNomineePriorConflict(
  giftItems: NomineeItem[],
  // `isHeir`는 §47② 합산이 읽지 않는다 — ⑫(Zod 출력)에서는 optional이라 요구하지 않는다.
  priorGifts: (Omit<PriorGift, "isHeir"> & { isHeir?: boolean })[],
  giftDate: string,
  donor: GiftDonorRelation,
): boolean {
  if (!isPreAmendmentNomineeDate(giftDate)) return false;
  if (!hasNomineeItem(giftItems)) return false;
  return aggregatePriorGiftsForGift(priorGifts as PriorGift[], giftDate, donor).matchedPriorGifts.length > 0;
}
