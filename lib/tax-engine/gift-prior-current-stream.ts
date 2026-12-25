/**
 * 앞 증여를 가산할 일반 스트림이 있는가 — 없으면 §47② 합산을 하지 않는다.
 *
 * 합산배제증여재산(상증법 §47② 단서)과 조특법 특례 재산(§30의5⑪, 가업승계는 §30의6⑤ 준용)에는 앞의 일반 증여를 가산하지 않는다.
 * 이번 증여가 그런 재산뿐이면 일반 스트림에 과세할 것이 없다. 종전에는 앞 증여만으로 과세표준을 만들고 앞 산출세액을 공제해,
 * 공제가 그 세액보다 작으면(부과제척기간 만료 회차 — §58① 단서, 회차 산출세액이 다시 계산한 값과 다른 경우) 차액이 결정세액에 남았다.
 * 일반 증여재산마다 인수한 채무가 그 가액 이상일 때도 같다 — 채무액 부분은 양도(소득세법 §88 1호 후단)라 이번에 증여받은 재산이 없다
 * (사용자 결정 2026-12-25). 비과세로 과세가액이 0원인 경우는 여기에 들지 않는다.
 * 증여자가 대납한 세액은 일반 증여라 그 금액이 있으면 합산한다(gift-tax-grossup.ts).
 */
import { aggregatePriorGiftsForGift } from "./gift-prior-aggregation";
import { GIFT } from "./legal-codes";
import type { PriorAggregationResult } from "./gift-prior-aggregation";
import type { EstateItem, GiftDonorRelation, PriorGift } from "./types/inheritance-gift.types";

/** 재산마다 인수한 채무가 평가액 이상인가 — 한 재산의 채무로 채무 없는 다른 증여재산을 덮지 않게 재산별로 본다 */
export function everyItemFullyIndebted<T extends Pick<EstateItem, "assumedDebtForGift">>(
  items: readonly T[],
  valueOf: (item: T, index: number) => number,
): boolean {
  return (
    items.some((i) => (i.assumedDebtForGift ?? 0) > 0) &&
    items.every((i, idx) => (i.assumedDebtForGift ?? 0) >= valueOf(i, idx))
  );
}

export function aggregatePriorGiftsForOrdinaryStream(p: {
  priorGifts: PriorGift[];
  giftDate: string;
  donor: GiftDonorRelation;
  /** 일반 스트림에 이번 증여재산이 있는가 */
  hasCurrentGift: boolean;
  /** 증여자 대납 가산액(§36) — 일반 증여 */
  donorPaidTaxAddition: number;
  /** 일반 증여재산마다 인수한 채무가 그 가액 이상인가(`everyItemFullyIndebted`) — 전액 양도 */
  debtCoversGift: boolean;
  /** 일반 증여재산이 없을 때 가산하지 않는 근거 조문 */
  lawRef: string;
}): { aggregation: PriorAggregationResult; skipped: boolean } {
  const aggregation = aggregatePriorGiftsForGift(p.priorGifts, p.giftDate, p.donor);
  const count = aggregation.matchedPriorGifts.length;
  if (count === 0 || p.donorPaidTaxAddition > 0 || (p.hasCurrentGift && !p.debtCoversGift)) return { aggregation, skipped: false };
  const reason = p.debtCoversGift
    ? { text: "인수한 채무가 증여재산가액 이상이라 이번에 증여받은 재산이 없어", lawRef: GIFT.ASSUMED_DEBT_IS_TRANSFER }
    : { text: "이번 증여에 앞 증여와 합산할 재산이 없어", lawRef: p.lawRef };
  return {
    aggregation: {
      ...aggregatePriorGiftsForGift([], p.giftDate, p.donor),
      warnings: [`${reason.text} 앞 증여 ${count}건을 과세가액에 가산하지 않았습니다(${reason.lawRef}).`],
    },
    skipped: true,
  };
}
