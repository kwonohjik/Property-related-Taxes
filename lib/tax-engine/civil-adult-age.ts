/**
 * 성년 연령 — 민법 §4. 기준일(증여일)에 시행 중인 본문으로 판정한다.
 *
 * - 2013.7.1. 이후: 「사람은 19세로 성년에 이르게 된다」
 * - 2013.7.1. 전: 「만20세로 성년이 된다」
 *
 * 법령 상수: `legal-codes/common.ts` `CIVIL_ADULT_AGE_4`.
 */

/** 성년 19세 본문의 시행일 */
export const ADULT_AGE_19_FROM = "2013-07-01";

/** @param baseDate `YYYY-MM-DD` — 비어 있으면 현행(19세) */
export function civilAdultAge(baseDate: string | undefined): 19 | 20 {
  return baseDate && baseDate < ADULT_AGE_19_FROM ? 20 : 19;
}
