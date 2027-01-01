/**
 * 조특법 §97①(본문·단서)·§97의2①·§98①③ 양도기한 — 네 곳 모두 같은 문언이다:
 * 「2031년 12월 31일까지(수도권에 소재하는 아파트를 양도하는 경우에는 2029년 12월 31일까지) 양도하는 경우」
 *
 * 2026.12.22. 공포·2027.1.1. 시행본이 신설했고 부칙에 이 조들의 적용례·경과조치가 없다 — 이미 임대·보유 중인 주택에도 걸린다.
 * 두 기한 모두 2027.1.1. 뒤라 시행일 게이트는 따로 두지 않는다(그 전 양도일은 언제나 기한 안이다).
 *
 * 기한은 «그 주택을 양도하는 경우»에만 붙는다 — §97②(§97의2②가 준용)·영 §98②⑥의 주택 수 제외는 임대·취득 요건으로 정의되므로
 * 보유 감면주택 선언(`resolveSpecialHouseExclusions`)에는 걸지 않는다. 다주택 중과의 영 §167의3①3호는 «감면되는 임대주택»이라
 * 기한을 함께 본다(`saleDeadlinePassedFor` · `isTaxIncentiveRentalSaleDeadlinePassed`).
 */

/** 그 밖의 주택 — 이 날부터 양도하면 기한 밖 */
const CLOSED_FROM = Date.UTC(2032, 0, 1);
/** 수도권 소재 아파트 — 이 날부터 양도하면 기한 밖 */
const CAPITAL_APARTMENT_CLOSED_FROM = Date.UTC(2030, 0, 1);

/** 소재지·주택 유형과 무관하게 양도기한이 지났는가 */
export function saleDeadlinePassed(transferDate: Date | undefined): boolean {
  return transferDate !== undefined && transferDate.getTime() >= CLOSED_FROM;
}

/** 수도권 소재 아파트인지 아는 주택의 기한 경과 — 수도권 아파트는 2030.1.1., 그 밖은 2032.1.1. 양도부터 기한 밖 */
export function saleDeadlinePassedFor(transferDate: Date, isCapitalAreaApartment: boolean): boolean {
  return saleDeadlinePassed(transferDate) || (isCapitalAreaApartment && capitalApartmentAnswerRequired(transferDate));
}

/** 시한 사유 문구 — `article`은 「§97 ①」처럼 조·항 */
export const saleDeadlinePassedMessage = (article: string): string =>
  `양도일이 양도기한(2031.12.31., 수도권 소재 아파트는 2029.12.31.) 후 — 조특법 ${article} 시한 외`;

/** 「수도권 소재 아파트인가」가 적용 여부를 가르는 양도일인가(2030.1.1.~2031.12.31.) — ⑤ 질문 노출·⑧ 필수·엔진이 함께 쓴다 */
export function capitalApartmentAnswerRequired(transferDate: Date | undefined): boolean {
  return (
    transferDate !== undefined &&
    transferDate.getTime() >= CAPITAL_APARTMENT_CLOSED_FROM &&
    !saleDeadlinePassed(transferDate)
  );
}

/** 2030~2031년 양도의 불적용 사유 — 미응답은 적격으로 읽지 않는다. 해당 없으면 빈 배열 */
export function capitalApartmentDeadlineReasons(
  transferDate: Date,
  isCapitalAreaApartment: boolean | undefined,
  article: string,
  legalBasis: string,
): { code: string; message: string; legalBasis: string }[] {
  if (!capitalApartmentAnswerRequired(transferDate) || isCapitalAreaApartment === false) return [];
  return [
    isCapitalAreaApartment
      ? {
          code: "CAPITAL_APARTMENT_SALE_DEADLINE",
          message: `수도권에 소재하는 아파트는 2029.12.31.까지 양도해야 합니다 — 양도일이 기한 후입니다 (${article}).`,
          legalBasis,
        }
      : {
          code: "MISSING_CAPITAL_APARTMENT",
          message: `2030.1.1. 이후 양도분은 수도권 소재 아파트인지에 따라 양도기한이 다릅니다 — 해당 여부가 확인되지 않았습니다 (${article}).`,
          legalBasis,
        },
  ];
}
