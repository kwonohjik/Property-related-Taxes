/**
 * 국외전출세(소득세법 §118의9~§118의18) **시행·세율 연혁 게이트** — 출국일 기준 (RO2612 view-stock-10)
 * (정적 상수. 클라이언트도 직접 import — `utc-date` 외 무의존. 2027.1.1. 개정 게이트는 `exit-tax-2027-era.ts`.)
 *
 * ── KoreanLaw MCP 원문 (2026-12-08) ──
 * - 법률 제14389호(2016.12.20.) 부칙 제9조: 「제118조의9부터 제118조의18까지의 개정규정은 2018년 1월 1일 이후
 *   거주자가 출국하는 경우부터 적용한다」 ⇒ 2017.12.31. 이전 출국분에는 국외전출세가 없다.
 * - §118의11 (시행 2018.4.1., MST 199742): 「양도소득과세표준의 100분의 20에 해당하는 금액을 그 세액」 — 단일세율.
 * - §118의11 (시행 2019.1.1., MST 206312): 3억원 이하 20퍼센트 / 3억원 초과 6천만원 + (3억원 초과액 × 25퍼센트).
 * - 법률 제16104호(2018.12.31.) 부칙 제13조①: 「제118조의9제1항, 제118조의11 … 의 개정규정은 이 법 시행 이후
 *   거주자가 출국하는 경우부터 적용한다」 ⇒ 2018년 출국분은 100분의 20 단일세율.
 * - 같은 부칙 제1조 단서: 「제118조의11(제94조제1항제3호나목에 따른 중소기업의 주식등에 한정한다) … 의 개정규정은
 *   2020년 1월 1일부터 시행한다」 ⇒ 2019년 출국분 중 3호나목 중소기업 주식등은 종전(20% 단일) — 국내 종목에는
 *   중소기업 입력 칸이 없어 엔진은 누진으로 계산하고 「확인 필요」를 고지한다(「모름」=혜택 불성립 + 확인 필요).
 *
 * 날짜는 UTC 달력(`utc-date`) — `new Date(x)`·ISO 문자열 비교 금지.
 */

import { isValid, parseISO } from "@/lib/tax-engine/utc-date";

/** 국외전출세 적용 개시 — 이 날 이후 출국분부터(법률 제14389호 부칙 제9조) */
export const EXIT_TAX_START = "2018-01-01";
/** §118의11 누진표 적용 개시 — 이 날 이후 출국분부터(법률 제16104호 부칙 제13조①) */
export const EXIT_TAX_PROGRESSIVE_START = "2019-01-01";
/** §118의11 누진표의 3호나목 중소기업 주식등 시행일(법률 제16104호 부칙 제1조 단서) */
export const EXIT_TAX_SME_PROGRESSIVE_START = "2020-01-01";

function toTime(d: Date | string | undefined | null): number | null {
  if (d == null || d === "") return null;
  const v = d instanceof Date ? d : parseISO(d);
  return isValid(v) ? v.getTime() : null;
}

/** 출국일이 국외전출세 적용 개시(2018.1.1.) **전**인가. 빈 값·파싱 불가는 false — 필수값 누락은 별도 검증의 몫. */
export function isExitTaxBeforeEnactment(departureDate: Date | string | undefined | null): boolean {
  const t = toTime(departureDate);
  return t != null && t < parseISO(EXIT_TAX_START).getTime();
}

/** §118의11 100분의 20 **단일세율** 구간(2019.1.1. 전 출국)인가. 빈 값·파싱 불가는 false. */
export function isExitTaxFlatRateEra(departureDate: Date | string | undefined | null): boolean {
  const t = toTime(departureDate);
  return t != null && t < parseISO(EXIT_TAX_PROGRESSIVE_START).getTime();
}

/** 2019년 출국분인가 — 3호나목 중소기업 주식등의 누진 개정규정이 아직 시행 전인 구간(부칙 제1조 단서). */
export function isExitTaxSmeProvisoEra(departureDate: Date | string | undefined | null): boolean {
  const t = toTime(departureDate);
  return (
    t != null &&
    t >= parseISO(EXIT_TAX_PROGRESSIVE_START).getTime() &&
    t < parseISO(EXIT_TAX_SME_PROGRESSIVE_START).getTime()
  );
}
