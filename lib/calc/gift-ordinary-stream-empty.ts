/**
 * 일반 증여재산 스트림이 비었는지 — 별지 제10호서식(일반 증여분) 0원 표를 숨길지의 단일 술어.
 *
 * 별지 제10호는 일반 스트림(§55①4호) 서식이다. 이관 항목이 전부 증여의제이익(§55①2호 — §45의3·§45의4 등)이고
 * 사전증여가 없으면 그 서식의 금액이 전부 0원이다(계획서 F-8 — 엔진 실측). 합산배제분은 별도 카드가 담는다.
 * 화면(`GiftTaxResultView`)·인쇄 가용 id(`gift-available-print-ids`)·PDF(`gift-besshi-pages`)가 같은 술어를 쓴다.
 *
 * 범위는 §55①2호뿐이다 — 명의신탁(1호)·합산배제(3호)는 같은 방식으로 비더라도 이 PR이 다루지 않는다.
 * 가산한 사전증여가 있으면(증여자 대납분이 있는 신고) ㉓ 증여재산가산액 등이 0이 아니므로 비었다고 보지 않는다(V-6 실측).
 * 합산할 재산이 없어 엔진이 가산하지 않은 사전증여(`priorGiftsNotAggregated`)는 세지 않고 넘긴다.
 */
import type { EstateItem } from "@/lib/tax-engine/types/inheritance-gift.types";

export function isOrdinaryGiftStreamEmpty(
  items: readonly Pick<EstateItem, "isAggregationExcludedGift" | "aggregationExcludedClass">[],
  priorGiftCount: number,
): boolean {
  if (priorGiftCount > 0 || items.length === 0) return false;
  return items.every((it) => it.isAggregationExcludedGift === true && it.aggregationExcludedClass === "deemed_profit");
}

/** 0원 표를 숨겼을 때 화면에 한 줄로 알리는 문구 */
export const ORDINARY_STREAM_EMPTY_NOTICE =
  "일반 증여재산이 없어 별지 제10호서식(증여세과세표준신고 및 자진납부계산서)의 금액이 모두 0원이라 표를 싣지 않았습니다. 증여의제이익의 세액은 위 결과와 합산배제·증여의제 카드에서 확인하세요. 일감몰아주기(§45의3)는 별지 제10호의3서식, 사업기회(§45의4)는 별지 제10호의4서식이 그 신고서식입니다.";
