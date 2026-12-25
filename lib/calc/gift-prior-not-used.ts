/**
 * 이번 증여가 합산배제증여재산뿐이고 증여자 대납도 없어, 엔진이 앞 증여를 쓰지 않는 신고인가 (상증법 §47② 단서).
 * 이때는 앞 증여의 공제·합산을 정할 수 없다는 이유로 계산을 막지 않는다 — ⑧(2·3단계·동시증여 추가 건)·⑫ 공용.
 * 회차 과세표준·산출세액 칸은 그대로 요구한다(4단계에서 대납을 켜면 쓰인다).
 */
import { isNomineeGeneralStreamFiling } from "@/lib/tax-engine/gift-nominee-trust-era";
import type { EstateItem } from "@/lib/tax-engine/types/inheritance-gift.types";

type Item = Pick<EstateItem, "isAggregationExcludedGift" | "aggregationExcludedClass">;

/** 합산배제증여재산만 있는 신고인가 — 2004~2018년 명의신탁만의 신고는 합산하므로 아니다 */
export function isOnlyAggregationExcluded(items: readonly Item[], giftDate: string): boolean {
  return items.length > 0 && items.every((i) => i.isAggregationExcludedGift === true) && !isNomineeGeneralStreamFiling([...items], giftDate);
}

export function priorGiftsNotUsed(items: readonly Item[], giftDate: string, donorPaysGiftTax: boolean | undefined): boolean {
  return donorPaysGiftTax !== true && isOnlyAggregationExcluded(items, giftDate);
}
