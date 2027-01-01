/**
 * 대주주 판정에 특수관계인 합산을 **토글 없이** 적용해야 하는 양도인가 — ST-03 (Q-2).
 * 엔진(분류)·major-sync·⑤ 합산 카드·⑧ 검증이 함께 쓴다.
 *
 * · 비상장: 최대주주가 아니어도 합산한다(영 §167의8①2호).
 * · 상장: 2022.12.31. 이전 양도는 최대주주가 아니어도 합산한다(대통령령 제33207호 부칙 §2 — 「양도하는 분부터」).
 * 축은 **양도일**이다. 상장에서 양도일이 없으면 판정하지 않는다.
 */

/** 상장 합산 범위가 최대주주그룹으로 좁아지기 전 마지막 양도일 */
const LISTED_AGGREGATION_LAST_DATE = new Date("2022-12-31");

export function requiresAggregatedHolding(marketType: string | undefined, transferDate: Date | undefined): boolean {
  if (marketType === "unlisted") return true;
  if (marketType !== "kospi" && marketType !== "kosdaq" && marketType !== "konex") return false;
  return !!transferDate && transferDate.getTime() <= LISTED_AGGREGATION_LAST_DATE.getTime();
}

/**
 * 합산 칸(지분율·시가총액)이 화면에 나오고 판정에 쓰이는가 — 토글을 켰거나 토글 없이 합산하는 양도.
 * ④·major-sync가 함께 쓴다: 숨은 칸에 남은 값을 보내면 본인 값이 0일 때 엔진의 「본인 미보유 합산」이 그 값으로 판정한다.
 */
export function usesCombinedHolding(
  isLargestShareholderGroup: boolean | undefined,
  marketType: string | undefined,
  transferDate: Date | undefined,
): boolean {
  return isLargestShareholderGroup === true || requiresAggregatedHolding(marketType, transferDate);
}
