/**
 * 상속세 사전증여 — 다른 부모(피상속인의 배우자) 증여와 §47② 합산한 회차의 기납부 증여세 자동값.
 *
 * 상속재산에는 피상속인 증여분만 가산하지만(§13①), 공제할 증여세액은 부·모 합산 산출세액 중 그 증여재산에 상당하는 세액이다
 * (재산세과-1658, 2008.7.15. · 재산세과-81, 2013.3.18. — 증여재산가액 비율). 증여 순서와 관계없이 같은 비율이다
 * (이력 불러오기 `prior-gift-round-tax.ts`의 종전 결정과 같다).
 *
 * 자동값을 만들지 않는 경우(직접 입력): 특례·영리법인·이력 행, 피상속인의 직계비속이 아닌 수증자,
 * 같은 수증자의 다른 사전증여 행이 있는 경우(회차별 배분을 정한 해석을 확인하지 못했다).
 */
import { isWithinSec47Window } from "@/lib/tax-engine/gift-prior-aggregation";
import { priorGiftDoneeKey } from "@/lib/tax-engine/inheritance-prior-gift-donee-key";
import { GIFT } from "@/lib/tax-engine/legal-codes";
import { parseISO } from "@/lib/tax-engine/utc-date";
import type { PriorGift } from "@/lib/tax-engine/types/inheritance-gift.types";

/** 다른 부모 증여 칸을 보이는 행 */
export function isOtherParentEligible(g: PriorGift): boolean {
  return (
    g.doneeRelation === "lineal_descendant" &&
    g.beneficiaryType !== "corporate" &&
    !g.specialTreatmentType &&
    !g.sourceCalculationId
  );
}

export function hasOtherDoneeRow(gifts: readonly PriorGift[], index: number): boolean {
  const key = priorGiftDoneeKey(gifts[index]);
  return key !== undefined && gifts.some((g, i) => i !== index && priorGiftDoneeKey(g) === key);
}

/**
 * 합산하는 회차면 합산 기준일(뒤 증여일), 아니면 null — §47② 10년(1999.1.1. 전 증여분 5년)·1천만원.
 */
export function otherParentAggregationDate(gifts: readonly PriorGift[], index: number): string | null {
  const g = gifts[index];
  const amount = g.otherParentGiftAmount ?? 0;
  const date = g.otherParentGiftDate;
  if (!isOtherParentEligible(g) || !g.giftDate || !date || amount <= 0 || (g.giftAmount ?? 0) <= 0) return null;
  if (hasOtherDoneeRow(gifts, index)) return null;
  const [earlier, later] = date <= g.giftDate ? [date, g.giftDate] : [g.giftDate, date];
  if (!isWithinSec47Window(earlier, parseISO(later))) return null;
  const earlierAmount = date < g.giftDate ? amount : g.giftAmount;
  if (date !== g.giftDate && earlierAmount < GIFT.AGGREGATION_THRESHOLD) return null;
  return later;
}

/** ⑧ — 날짜·가액은 함께 입력한다 */
export function priorGiftsOtherParentError(gifts: readonly PriorGift[] | undefined): string | null {
  const i = (gifts ?? []).findIndex(
    (g) => isOtherParentEligible(g) && Boolean(g.otherParentGiftDate) !== (g.otherParentGiftAmount ?? 0) > 0,
  );
  return i < 0 ? null : `사전증여 ${i + 1}: 다른 부모에게서 받은 증여는 증여일과 증여재산가액을 함께 입력하세요.`;
}
