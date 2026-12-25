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

/** 만 age세가 되는 날(`YYYY-MM-DD`). 2월 29일생은 평년에 3월 1일(민법 §160③ — 해당일이 없으면 그 월의 말일로 기간이 끝난다) */
export function birthdayAtAge(birthDate: string, age: number): string {
  const d = new Date(birthDate);
  d.setUTCFullYear(d.getUTCFullYear() + age);
  return d.toISOString().slice(0, 10);
}

/** 성년이 된 날(`YYYY-MM-DD`) — 그날 시행 중인 민법 §4로 본다. 만 20세가 되는 날과, 2013.7.1. 이후 만 19세인 첫날 중 이른 날. */
export function civilAdultDate(birthDate: string): string {
  const at19 = birthdayAtAge(birthDate, 19);
  const from19 = at19 < ADULT_AGE_19_FROM ? ADULT_AGE_19_FROM : at19;
  const at20 = birthdayAtAge(birthDate, 20);
  return at20 < from19 ? at20 : from19;
}

/** @param baseDate `YYYY-MM-DD` — 비어 있으면 현행(19세) */
export function civilAdultAge(baseDate: string | undefined): 19 | 20 {
  return baseDate && baseDate < ADULT_AGE_19_FROM ? 20 : 19;
}
