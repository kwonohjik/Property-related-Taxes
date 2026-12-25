/**
 * 엔진이 앞 증여를 쓰지 않는 신고인가 — 증여자 대납이 없고 재산마다 다음 중 하나다(gift-prior-current-stream.ts와 같은 규칙).
 *   - 합산배제증여재산 (상증법 §47② 단서)
 *   - 인수한 채무가 평가액 이상인 재산 — 전액 양도 (소득세법 §88 1호 후단 · 사용자 결정 2026-12-25)
 * 이때는 앞 증여의 공제·합산을 정할 수 없다는 이유로 계산을 막지 않는다 — ⑧(2·3단계·동시증여 추가 건)·⑫ 공용.
 * 회차 과세표준·산출세액 칸은 그대로 요구한다(뒤 단계에서 대납을 켜거나 재산을 고치면 쓰인다).
 */
import { everyItemFullyIndebted } from "@/lib/tax-engine/gift-prior-current-stream";
import { isNomineeGeneralStreamFiling } from "@/lib/tax-engine/gift-nominee-trust-era";
import { evaluateAllEstateItems } from "@/lib/tax-engine/property-valuation";
import type { EstateItem } from "@/lib/tax-engine/types/inheritance-gift.types";

type Item = Pick<EstateItem, "isAggregationExcludedGift" | "aggregationExcludedClass" | "assumedDebtForGift">;

/** 합산배제증여재산만 있는 신고인가 — 2004~2018년 명의신탁만의 신고는 합산하므로 아니다 */
export function isOnlyAggregationExcluded(items: readonly Item[], giftDate: string): boolean {
  return items.length > 0 && items.every((i) => i.isAggregationExcludedGift === true) && !isNomineeGeneralStreamFiling([...items], giftDate);
}

export function priorGiftsNotUsed(items: readonly Item[], giftDate: string, donorPaysGiftTax: boolean | undefined): boolean {
  if (donorPaysGiftTax === true || !giftDate) return false;
  if (isOnlyAggregationExcluded(items, giftDate)) return true;
  if (isNomineeGeneralStreamFiling([...items], giftDate)) return false;
  const ordinary = items.filter((i) => i.isAggregationExcludedGift !== true);
  if (!ordinary.every((i) => (i.assumedDebtForGift ?? 0) > 0)) return false;
  try {
    const values = evaluateAllEstateItems(ordinary as EstateItem[], giftDate);
    return everyItemFullyIndebted(ordinary, (_, i) => values[i].valuatedAmount);
  } catch {
    return false; // 평가할 수 없으면 종전대로 검사한다
  }
}
