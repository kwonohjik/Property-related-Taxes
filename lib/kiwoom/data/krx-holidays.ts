/**
 * KRX 평일 휴장일 — 관공서 공휴일 표에서 도출한다 (2020 ~ 2027).
 *
 * 휴장일 = `PUBLIC_HOLIDAYS_KR`의 평일 ∪ 평일 5월 1일 ∪ 그 해의 마지막 평일(연말 휴장).
 *
 * 종전에는 날짜를 손으로 적었고, 2021-08-16·2025-01-27·2026-07-17이 빠지고 거래가 있었던
 * 2026-06-08·2026-10-02가 들어 있었다. 2020~2026 도출값은 그 다섯 날만 다르다
 * (anchor: `__tests__/kiwoom/krx-holidays-st14.anchor.test.ts`).
 *
 * - 12-29·30 등 연말 비거래 규칙은 이 표가 아니라 `../year-end-holiday.ts`가 맡는다.
 * - 2027은 거래소 공식 목록을 확인하지 못한 예정값이다(확인 필요). 그래서 아래 범위에 넣지 않는다.
 */

import { PUBLIC_HOLIDAYS_KR } from "@/lib/tax-engine/data/public-holidays-kr";

const FIRST_YEAR = 2020;
const LAST_YEAR = 2027;

function isWeekdayUtc(iso: string): boolean {
  const dow = new Date(`${iso}T00:00:00Z`).getUTCDay();
  return dow !== 0 && dow !== 6;
}

function lastWeekdayOf(year: number): string {
  let day = 31;
  while (!isWeekdayUtc(`${year}-12-${day}`)) day -= 1;
  return `${year}-12-${day}`;
}

function buildHolidays(): Set<string> {
  const days = new Set(Object.keys(PUBLIC_HOLIDAYS_KR));
  for (let year = FIRST_YEAR; year <= LAST_YEAR; year++) {
    days.add(`${year}-05-01`);
    days.add(lastWeekdayOf(year));
  }
  return new Set(
    [...days].filter((iso) => {
      const year = Number(iso.slice(0, 4));
      return year >= FIRST_YEAR && year <= LAST_YEAR && isWeekdayUtc(iso);
    }),
  );
}

export const KRX_HOLIDAYS: ReadonlySet<string> = buildHolidays();

/**
 * 거래 실적과 대조한 범위. 이 밖의 해는 참조 종목 일봉으로 보정한다
 * (`../market-calendar.ts` `needsMarketCalendar`) — 2027은 위 표를 적용하면서 보정도 계속 받는다.
 */
export const KRX_HOLIDAY_FIXTURE_RANGE = {
  startYear: 2020,
  endYear: 2026,
} as const;
