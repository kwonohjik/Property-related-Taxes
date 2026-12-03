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
 */
import { aggregatePriorGiftsForGift } from "./gift-prior-aggregation";
import type { EstateItem, GiftDonorRelation, PriorGift } from "./types/inheritance-gift.types";

const AMENDMENT_FROM = "2019-01-01";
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

/** 부칙 §6(개정 전 취득·명의개서 미이행) 해당 여부를 확인해야 하는 의제일인가 */
export function isNomineeTransitionDate(date: string | Date | undefined): boolean {
  const d = isoDay(date);
  return d !== undefined && TRANSITION_DATES.includes(d);
}

export const PRE_AMENDMENT_NOMINEE_PRIOR_MESSAGE =
  "2019.1.1. 전 명의신탁 증여의제는 같은 증여자의 10년 내 사전증여와 합산해야 합니다 (상증법 §47② · 대법원 2018두47974). 이 합산 계산은 지원하지 않습니다.";

/** 개정 전 명의신탁 항목이 있고 §47② 합산 대상 사전증여가 있는가 — ⑧·⑫ 공용 */
export function hasPreAmendmentNomineePriorConflict(
  giftItems: Pick<EstateItem, "isAggregationExcludedGift" | "aggregationExcludedClass">[],
  // `isHeir`는 §47② 합산이 읽지 않는다 — ⑫(Zod 출력)에서는 optional이라 요구하지 않는다.
  priorGifts: (Omit<PriorGift, "isHeir"> & { isHeir?: boolean })[],
  giftDate: string,
  donor: GiftDonorRelation,
): boolean {
  if (!isPreAmendmentNomineeDate(giftDate)) return false;
  if (!giftItems.some((i) => i.isAggregationExcludedGift && i.aggregationExcludedClass === "nominee_trust"))
    return false;
  return aggregatePriorGiftsForGift(priorGifts as PriorGift[], giftDate, donor).matchedPriorGifts.length > 0;
}
