/**
 * 상증법 법률 제22150호 2028.1.1. 적용분 판정과 증여 쪽 고지 문구 — 고지와 조문 번호 선택에만 쓴다(세액 불변).
 */
import { VALUATION } from "./legal-codes/inheritance-gift-valuation";
import { TAX_CREDIT } from "./legal-codes/inheritance-gift-tax-credit";

/** 법률 제22150호 §63③~⑦·§35③2호·§73② 적용 시작일 (부칙 §3·§9·§13) */
export const INH_GIFT_AMENDED_2028_FROM = "2028-01-01";

/** 평가기준일·거래일이 2028 개정 적용분인가 — 날짜가 없으면 아니다 */
export function isInhGift2028(date: string | Date | undefined): boolean {
  if (!date) return false;
  const iso = typeof date === "string" ? date : date.toISOString();
  return iso.slice(0, 10) >= INH_GIFT_AMENDED_2028_FROM;
}

/** 예금 평가 조항 — 평가기준일에 따라 §63④ 또는 §63⑦ */
export function depositLawRef(valuationDate: string | Date | undefined) {
  return isInhGift2028(valuationDate) ? VALUATION.DEPOSIT_2028 : VALUATION.DEPOSIT;
}

/** 화면 문장용 짧은 표기 — 「§63④」/「§63⑦」 */
export function depositClause(valuationDate: string | Date | undefined): string {
  return depositLawRef(valuationDate).replace("상증법 ", "").replace(" ", "");
}

/** §35③2호 — 특수관계인 거래에서 과세제외를 켠 2028.1.1. 이후 거래(입력 화면·결과 공용). 해당 없으면 undefined */
export function bargainListedExclusionNotice(isRelatedParty: boolean, isExcluded: boolean | undefined, date: string | Date | undefined): string | undefined {
  if (!isRelatedParty || !isExcluded || !isInhGift2028(date)) return undefined;
  return `확인 필요: 2028.1.1. 이후 양수·양도분은 대통령령으로 정하는 특수관계인 간에 §63④ 평가방법이 적용되는 상장주식을 거래하면 과세제외하지 않습니다(${VALUATION.BARGAIN_EXCLUSION_LISTED}, 강제집행 등 시행령 사유 제외). 범위가 시행령에 위임돼 자동 판정하지 않습니다 — 해당하면 과세제외 항목을 끄고 시가에는 §63④에 따른 평가액을 넣어야 합니다.`;
}

/** §73② — 2028.1.1. 이후 증여에 상장주식이 있을 때의 물납 고지. 해당 없으면 undefined */
export function giftListedPaymentInKindNotice(giftDate: string | Date | undefined, items: { category: string }[]): string | undefined {
  if (!isInhGift2028(giftDate) || !items.some((i) => i.category === "listed_stock")) return undefined;
  return `확인 필요: 증여일 2028.1.1. 이후 — ${VALUATION.LISTED_STOCK_NAV_FLOOR} 본문의 평가방법이 적용되는 상장주식이 있으면 대통령령으로 정하는 경우 물납을 신청할 수 있습니다(${TAX_CREDIT.PAYMENT_IN_KIND_LISTED_2028}). 요건·방법은 시행령에 위임돼 있습니다.`;
}
