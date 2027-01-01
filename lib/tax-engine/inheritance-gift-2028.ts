/**
 * 상증법 법률 제22150호 2028.1.1. 적용분 판정 — 고지와 조문 번호 선택에만 쓴다(세액 불변).
 */
import { VALUATION } from "./legal-codes/inheritance-gift-valuation";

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
