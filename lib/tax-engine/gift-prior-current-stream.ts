/**
 * 앞 증여를 가산할 일반 스트림이 있는가 — 없으면 §47② 합산을 하지 않는다.
 *
 * 합산배제증여재산(상증법 §47② 단서)과 조특법 특례 재산(§30의5⑪, 가업승계는 §30의6⑤ 준용)에는 앞의 일반 증여를 가산하지 않는다.
 * 이번 증여가 그런 재산뿐이면 일반 스트림에 과세할 것이 없다. 종전에는 앞 증여만으로 과세표준을 만들고 앞 산출세액을 공제해,
 * 공제가 그 세액보다 작으면(부과제척기간 만료 회차 — §58① 단서, 회차 산출세액이 다시 계산한 값과 다른 경우) 차액이 결정세액에 남았다.
 * 증여자가 대납한 세액은 일반 증여라 그 금액이 있으면 합산한다(gift-tax-grossup.ts).
 */
import { aggregatePriorGiftsForGift } from "./gift-prior-aggregation";
import type { PriorAggregationResult } from "./gift-prior-aggregation";
import type { GiftDonorRelation, PriorGift } from "./types/inheritance-gift.types";

export function aggregatePriorGiftsForOrdinaryStream(p: {
  priorGifts: PriorGift[];
  giftDate: string;
  donor: GiftDonorRelation;
  /** 일반 스트림에 이번 증여재산(또는 대납 가산)이 있는가 */
  hasCurrentGift: boolean;
  /** 가산하지 않는 근거 조문 */
  lawRef: string;
}): { aggregation: PriorAggregationResult; skipped: boolean } {
  const aggregation = aggregatePriorGiftsForGift(p.priorGifts, p.giftDate, p.donor);
  const count = aggregation.matchedPriorGifts.length;
  if (p.hasCurrentGift || count === 0) return { aggregation, skipped: false };
  return {
    aggregation: {
      ...aggregatePriorGiftsForGift([], p.giftDate, p.donor),
      warnings: [`이번 증여에 앞 증여와 합산할 재산이 없어 앞 증여 ${count}건을 과세가액에 가산하지 않았습니다(${p.lawRef}).`],
    },
    skipped: true,
  };
}
