/**
 * ST-14 (+N-07) — 휴장일 표를 관공서 공휴일 표에서 도출한다
 *
 * 설계: docs/02-design/features/stock-review-high-A.engine.design.md §4
 * 근거: 손으로 적은 목록에 틀린 날이 다섯 있었다(2021-08-16·2025-01-27·2026-07-17 누락,
 *       2026-06-08·2026-10-02 잘못 포함). 2027년은 목록이 아예 없었다.
 *
 * 기대값은 전부 달력에서 손으로 센 값이다.
 */

import { describe, it, expect } from "vitest";
import { oneMonthBeforeTransferAvg, twoMonthSurroundingAvg } from "@/lib/kiwoom/averages";
import { buildOneMonthBeforeSlots, resolveValuationAnchor, isKrxHolidayInFixture } from "@/lib/kiwoom/calendar";
import { needsMarketCalendar } from "@/lib/kiwoom/market-calendar";

/** 구간의 모든 날에 80,000원, 특이일만 50,000원인 모의 일봉 — 휴장일 종가는 평균이 스스로 버린다 */
function mockQuotes(baseDate: string, oddDate: string) {
  return buildOneMonthBeforeSlots(baseDate).map((date) => ({
    date,
    close: date === oddDate ? 50_000 : 80_000,
  }));
}

describe("ST-14 — 1개월 종가평균", () => {
  it.each([
    // [기준일, 특이일, 평균, 거래일수]
    ["2026-06-10", "2026-06-08", 78_571, 21], // 06-08은 거래일: (20×80,000 + 50,000) ÷ 21
    ["2026-07-20", "2026-07-17", 80_000, 20], // 제헌절 휴장
    ["2026-10-07", "2026-10-02", 78_500, 20], // 10-02는 거래일: (19×80,000 + 50,000) ÷ 20
    ["2025-02-10", "2025-01-27", 80_000, 18], // 임시공휴일 휴장
    ["2021-09-03", "2021-08-16", 80_000, 23], // 광복절 대체공휴일 휴장
  ])("기준일 %s (특이일 %s) → %i원 · %i일", (baseDate, oddDate, average, tradingDays) => {
    const r = oneMonthBeforeTransferAvg({
      quotes: mockQuotes(baseDate, oddDate),
      transferDateIso: baseDate,
    });
    expect([r.average, r.tradingDays]).toEqual([average, tradingDays]);
  });

  it("상속·증여 전후 2개월도 같은 표를 쓴다 — 06-08·06-09 두 날 평균 65,000", () => {
    const r = twoMonthSurroundingAvg({
      quotes: [
        { date: "2026-06-08", close: 50_000 },
        { date: "2026-06-09", close: 80_000 },
      ],
      valuationDateIso: "2026-06-10",
    });
    expect([r.average, r.tradingDays]).toEqual([65_000, 2]);
  });
});

describe("ST-14 — 기산일", () => {
  it.each([
    ["2021-08-16", "2021-08-13"],
    ["2025-01-27", "2025-01-24"],
    ["2026-06-08", "2026-06-08"],
    ["2026-07-17", "2026-07-16"],
    ["2026-10-02", "2026-10-02"],
    ["2027-01-01", "2026-12-30"], // 연말 휴장은 12-31 하루(Q-21, 2027-01-02) — 종전 12-28
    ["2027-02-09", "2027-02-05"],
    ["2027-03-01", "2027-02-26"],
    ["2027-07-19", "2027-07-16"],
  ])("%s → %s", (baseDate, anchor) => {
    expect(resolveValuationAnchor(baseDate)).toBe(anchor);
  });
});

/** 2020~2026 = 종전 손 목록 − {2026-06-08, 2026-10-02} + {2021-08-16, 2025-01-27, 2026-07-17} (주말 제외) */
const WEEKDAY_HOLIDAYS: Record<number, string> = {
  2020: "01-01 01-24 01-27 04-15 04-30 05-01 05-05 08-17 09-30 10-01 10-02 10-09 12-25 12-31",
  2021: "01-01 02-11 02-12 03-01 05-05 05-19 08-16 09-20 09-21 09-22 10-04 10-11 12-31",
  2022: "01-31 02-01 02-02 03-01 03-09 05-05 06-01 06-06 08-15 09-09 09-12 10-03 10-10 12-30",
  2023: "01-23 01-24 03-01 05-01 05-05 05-29 06-06 08-15 09-28 09-29 10-02 10-03 10-09 12-25 12-29",
  2024: "01-01 02-09 02-12 03-01 04-10 05-01 05-06 05-15 06-06 08-15 09-16 09-17 09-18 10-01 10-03 10-09 12-25 12-31",
  2025: "01-01 01-27 01-28 01-29 01-30 03-03 05-01 05-05 05-06 06-03 06-06 08-15 10-03 10-06 10-07 10-08 10-09 12-25 12-31",
  2026: "01-01 02-16 02-17 02-18 03-02 05-01 05-05 05-25 06-03 07-17 08-17 09-24 09-25 10-05 10-09 12-25 12-31",
  // 2027 — 거래소 공식 목록 확인 필요(공휴일 표 + 5/1 + 마지막 평일에서 도출한 값)
  2027: "01-01 02-08 02-09 03-01 05-03 05-05 05-13 07-19 08-16 09-14 09-15 09-16 10-04 10-11 12-27 12-31",
};

describe("ST-14 — 평일 휴장일 목록", () => {
  it.each(Object.keys(WEEKDAY_HOLIDAYS).map(Number))("%i년", (year) => {
    const actual: string[] = [];
    for (let t = Date.UTC(year, 0, 1); t <= Date.UTC(year, 11, 31); t += 86_400_000) {
      const d = new Date(t);
      const dow = d.getUTCDay();
      const iso = d.toISOString().slice(0, 10);
      if (dow !== 0 && dow !== 6 && isKrxHolidayInFixture(iso)) actual.push(iso.slice(5));
    }
    expect(actual.join(" ")).toBe(WEEKDAY_HOLIDAYS[year]);
  });

  it("2027년은 표를 적용하면서도 참조 달력 보정 대상으로 남는다", () => {
    expect(needsMarketCalendar("2027-02-09")).toBe(true);
    expect(needsMarketCalendar("2026-07-17")).toBe(false);
  });
});
