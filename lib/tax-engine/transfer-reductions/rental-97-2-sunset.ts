/**
 * 조특법 §97의2① 양도기한 — 「2031년 12월 31일까지(수도권에 소재하는 아파트를 양도하는 경우에는 2029년 12월 31일까지) 양도하는 경우」
 *
 * 2026.12.22. 공포·2027.1.1. 시행본이 신설했고 부칙에 이 조의 적용례·경과조치가 없다 — 이미 임대 중인 주택에도 걸린다.
 * 두 기한 모두 2027.1.1. 뒤라 시행일 게이트는 따로 두지 않는다(그 전 양도일은 언제나 기한 안이다).
 *
 * 기한은 ①의 「양도하는 경우」에만 붙는다 — ②가 준용하는 §97②(주택 수 제외)의 「임대주택」은 임대 요건으로 정의되므로
 * 보유 감면주택 선언(`unsold-hybrid-p5.ts`)에는 걸지 않는다.
 */

/** 그 밖의 신축임대주택 — 이 날부터 양도하면 기한 밖 */
const CLOSED_FROM = Date.UTC(2032, 0, 1);
/** 수도권 소재 아파트 — 이 날부터 양도하면 기한 밖 */
const CAPITAL_APARTMENT_CLOSED_FROM = Date.UTC(2030, 0, 1);

/** 소재지·주택 유형과 무관하게 양도기한이 지났는가 */
export function rental972SaleDeadlinePassed(transferDate: Date | undefined): boolean {
  return transferDate !== undefined && transferDate.getTime() >= CLOSED_FROM;
}

/** 「수도권 소재 아파트인가」가 적용 여부를 가르는 양도일인가(2030.1.1.~2031.12.31.) — ⑤ 질문 노출·⑧ 필수·엔진이 함께 쓴다 */
export function rental972CapitalApartmentAnswerRequired(transferDate: Date | undefined): boolean {
  return (
    transferDate !== undefined &&
    transferDate.getTime() >= CAPITAL_APARTMENT_CLOSED_FROM &&
    !rental972SaleDeadlinePassed(transferDate)
  );
}
