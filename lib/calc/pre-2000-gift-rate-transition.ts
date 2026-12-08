/**
 * 법률 제6048호(1999.12.28.) 부칙 §5 — 세율개정 경과조치 (⑧·⑫ 단일 소스)
 *
 * 2000.1.1. 이후 성립하는 상속세·증여세에 그 전 증여분을 §13·§47로 합산해 과세표준이 30억원을 넘으면
 * 산출세액을 현행 §26이 아니라 부칙 각 호로 계산한다.
 * - 2호(그 전 증여분 30억 이하): 종전 세액 + (30억 현행 세액 − 종전 세액) + 30억 초과분 × 50% = 현행 §26 세액 — 계산이 같다.
 * - 1호(그 전 증여분 30억 초과): 그 전 분 종전 §26 세액 + 그 뒤 분 과세표준 × 50% — 현행 §26 세액보다 적다.
 *   1호의 「증여분」을 증여재산가액·과세표준 중 무엇으로 보는지 법문만으로 정해지지 않아 계산하지 않고 막는다
 *   (사용자 결정 2026-12-08 — 합산되는 그 전 증여재산가액 합계로 넓게 판정).
 */
import { isWithin13Cutoff } from "@/lib/tax-engine/inheritance-gift-common";
import { aggregatePriorGiftsForGift } from "@/lib/tax-engine/gift-prior-aggregation";
import { priorAggregatedValue } from "@/lib/tax-engine/gift-prior-aggregation";
import { INH } from "@/lib/tax-engine/legal-codes/inheritance-gift";
import type { GiftDonorRelation } from "@/lib/tax-engine/types/inheritance-gift.types";
import type { PriorGift } from "@/lib/tax-engine/types/inheritance-gift.types";

const RATE_CHANGE_DATE = "2000-01-01";
const TRANSITION_THRESHOLD = 3_000_000_000;
const ISO_DATE = /^\d{4}-\d{2}-\d{2}$/;

export const PRE_2000_GIFTS_OVER_30B_MESSAGE =
  `2000.1.1. 전에 받아 합산되는 증여재산 합계가 30억원을 넘는 계산은 지원하지 않습니다. 이 경우 산출세액은 현행 세율표가 아니라 그 전 증여분에 종전 세율, 그 뒤 분에 100분의 50을 따로 적용합니다(${INH.RATE_TRANSITION_2000_ADDENDA} 제1호).`;

/** 상속 — 2000.1.1. 이후 상속개시 · §13 합산되는 2000.1.1. 전 증여재산가액 합계 > 30억 */
export function inheritancePre2000GiftsOver30B(
  deathDate: string | undefined,
  preGifts: readonly PriorGift[] | undefined,
): boolean {
  if (!deathDate || !ISO_DATE.test(deathDate) || deathDate < RATE_CHANGE_DATE || !preGifts) return false;
  const sum = preGifts
    .filter((g) => g.giftDate < RATE_CHANGE_DATE && isWithin13Cutoff(g, deathDate))
    .reduce((s, g) => s + g.giftAmount, 0);
  return sum > TRANSITION_THRESHOLD;
}

/** 증여 — 2000.1.1. 이후 증여 · §47② 합산되는 2000.1.1. 전 증여재산가액 합계 > 30억 */
export function giftPre2000GiftsOver30B(
  giftDate: string,
  donor: GiftDonorRelation | "" | undefined,
  priorGifts: readonly PriorGift[] | undefined,
): boolean {
  if (!ISO_DATE.test(giftDate) || giftDate < RATE_CHANGE_DATE || !donor || !priorGifts?.length) return false;
  if (!priorGifts.some((g) => g.giftDate < RATE_CHANGE_DATE)) return false;
  const { matchedPriorGifts } = aggregatePriorGiftsForGift([...priorGifts], giftDate, donor);
  const sum = matchedPriorGifts
    .filter((g) => g.giftDate < RATE_CHANGE_DATE)
    .reduce((s, g) => s + priorAggregatedValue(g), 0);
  return sum > TRANSITION_THRESHOLD;
}
