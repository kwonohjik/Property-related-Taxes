/**
 * 외국에 주소를 둔 피상속인·상속인 — 상속 신고기한과 차량 말소등록 기한 9개월
 * (「지방세법」 §9⑦2호 · §20① — 2026.12.31. 법률 제22177호로 「상속인」에서 「피상속인이나 상속인」으로 넓어졌다)
 *
 * 부칙 §5: 시행(2027.1.1.) 전에 납세의무가 성립했어도 6개월 기한이 아직 도래하지 않았으면 적용한다.
 * ⇒ 피상속인만 외국 주소인 경우는 2026.7.1. 이후 상속(2026.6월 상속의 6개월 기한은 2026.12.31.)부터.
 * 상속인 쪽 9개월은 종전 규정에도 있었다.
 */
export const INHERITANCE_FILING_MONTHS_OVERSEAS = 9;
export const OVERSEAS_DECEDENT_INHERITED_FROM = "2026-07-01";

export function hasOverseasAddressForDeadline(
  p: { hasOverseasHeir?: boolean; hasOverseasDecedent?: boolean },
  inheritedOn: string,
): boolean {
  return p.hasOverseasHeir === true || (p.hasOverseasDecedent === true && inheritedOn.slice(0, 10) >= OVERSEAS_DECEDENT_INHERITED_FROM);
}
