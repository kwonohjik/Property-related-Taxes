/**
 * year-end-holiday — KRX 연말 휴장일(평일) 판정.
 *
 * 사용자 결정 2027-01-02(Q-21): **실제로 쉰 날만** 뺀다. 종전 2026-05-28 지시(12-29~31을 해마다 모두
 * 비거래일로 보고 12-28을 기산일로 삼는 규칙)를 바꾼 것이다.
 *
 * - 2001년부터: 그 해 마지막 평일 하루 (공개 일봉으로 2001~2026년 대조 · 2027년 이후는 예정값)
 * - 1990~2000년: 해마다 달라 표로 적는다
 * - 1989년까지: 확인하지 못했다 — 쉰 날로 단정하지 않는다
 *
 * 신년 휴장과 공휴일은 `data/krx-holidays.ts`가 맡는다.
 * 설계: docs/02-design/features/stock-review-medium-G.design.md §1
 */

/** 시세로 확인한 첫 해 — 이보다 앞은 연말 휴장일을 모른다 */
export const YEAR_END_CONFIRMED_FROM = 1990;

/** 1990~2000년에 쉰 연말 평일 (12월 25일은 공휴일이라 뺐다) */
const CLOSED_BEFORE_2001: Record<number, readonly string[]> = {
  1990: ["12-27", "12-28", "12-31"],
  1991: ["12-27", "12-30", "12-31"],
  1992: ["12-29", "12-30", "12-31"],
  1993: ["12-29", "12-30", "12-31"],
  1994: ["12-29", "12-30"],
  1995: ["12-28", "12-29"],
  1996: ["12-30", "12-31"],
  1997: ["12-29", "12-30", "12-31"],
  1998: ["12-29", "12-30", "12-31"],
  1999: ["12-29", "12-30", "12-31"],
  2000: ["12-27", "12-28", "12-29"],
};

/** 그 해 마지막 평일의 "MM-DD" */
function lastWeekdayOf(year: number): string {
  const dow = new Date(Date.UTC(year, 11, 31)).getUTCDay();
  return `12-${31 - (dow === 0 ? 2 : dow === 6 ? 1 : 0)}`;
}

/** 연말 휴장일인가 — 주말은 보지 않는다(`isWeekend`가 맡는다). 형식이 틀리면 false */
export function isYearEndNonTrading(iso: string): boolean {
  const m = iso.match(/^(\d{4})-(12-\d{2})$/);
  if (!m) return false;
  const year = Number(m[1]);
  if (year < YEAR_END_CONFIRMED_FROM) return false;
  return year <= 2000 ? CLOSED_BEFORE_2001[year].includes(m[2]) : m[2] === lastWeekdayOf(year);
}
