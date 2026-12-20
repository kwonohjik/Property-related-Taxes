/**
 * 상속세·증여세 과세최저한 — 상증법 §25②(상속) · §55②(증여) 공용.
 *
 * 두 조문 모두 「과세표준이 50만원 미만이면 … 부과하지 아니한다」(현행). 2003.12.31.까지는 20만원이었다
 * (1997.1.1. 시행본 MST 51688·2003.1.1. 시행본 MST 51829 §25② 「20만원미만인 때」 — KoreanLaw 2026-12-20 확인). 법률 제7010호(2003.12.30. 공포·2004.1.1. 시행) 부칙 §2
 * 「이 법은 이 법 시행후 상속이 개시되거나 증여하는 분부터 적용한다」 → 상속개시일·증여일 2004.1.1.부터 50만원.
 *
 * 증여 쪽 기존 import 경로(`gift-tax-helpers`)는 그 파일이 다시 내보낸다.
 */

/** 과세최저한(현행) */
export const TAX_BASE_MIN = 500_000;

/** 과세최저한이 50만원이 된 날 — 법률 제7010호 부칙 §2(시행 후 상속개시·증여분부터). 그 전은 20만원 */
export const TAX_BASE_MIN_500K_FROM = "2004-01-01";

/** 상속개시일·증여일(YYYY-MM-DD)에 적용되는 과세최저한 */
export function taxBaseMinimumAt(eventDate: string): number {
  return eventDate < TAX_BASE_MIN_500K_FROM ? 200_000 : TAX_BASE_MIN;
}

/** 과세최저한 미만 안내 문구 — 「20만원 미만(150,000) — 과세 없음」 */
export function belowTaxBaseMinimumNote(rawTaxBase: number, minimum: number): string {
  return `${minimum / 10_000}만원 미만(${rawTaxBase.toLocaleString("ko-KR")}) — 과세 없음`;
}
