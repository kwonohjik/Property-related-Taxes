/**
 * Q-21(사용자 결정 2027-01-02) — 연말 휴장일은 실제로 쉰 날만 뺀다
 *
 * 설계: docs/02-design/features/stock-review-medium-G.design.md §1
 * 해마다의 쉰 날은 공개 일봉(코스피 지수·삼성전자)에서 거래가 없는 평일을 센 값이다.
 */

import { describe, it, expect } from "vitest";
import { oneMonthBeforeTransferAvg } from "@/lib/kiwoom/averages";
import {
  buildOneMonthBeforeSlots,
  isKrxHolidayInFixture,
  isKrxTradingDay,
  nonTradingLabel,
  resolveValuationAnchor,
} from "@/lib/kiwoom/calendar";

const range = (from: number, to: number) => Array.from({ length: to - from + 1 }, (_, i) => from + i);

/** 그 해 12월 26~31일의 평일 중 휴장일 */
function closedYearEndWeekdays(year: number): string {
  return range(26, 31)
    .map((d) => `${year}-12-${d}`)
    .filter((iso) => {
      const dow = new Date(`${iso}T00:00:00Z`).getUTCDay();
      return dow !== 0 && dow !== 6 && isKrxHolidayInFixture(iso);
    })
    .map((iso) => iso.slice(8))
    .join(" ");
}

describe("해마다 실제로 쉰 연말 평일", () => {
  it.each<[number, string]>([
    [1990, "27 28 31"],
    [1991, "27 30 31"],
    [1992, "29 30 31"],
    [1993, "29 30 31"],
    [1994, "29 30"],
    [1995, "28 29"],
    [1996, "30 31"],
    [1997, "29 30 31"],
    [1998, "29 30 31"],
    [1999, "29 30 31"],
    [2000, "27 28 29"],
    ...[2001, 2002, 2003, 2004, 2007, 2008, 2009, 2010, 2012, 2013, 2014, 2015, 2018, 2019].map((y): [number, string] => [y, "31"]),
    ...[2020, 2021, 2024, 2025, 2026].map((y): [number, string] => [y, "31"]),
    ...[2005, 2011, 2016, 2022].map((y): [number, string] => [y, "30"]),
    ...[2006, 2017, 2023].map((y): [number, string] => [y, "29"]),
    [1989, ""], // 확인하지 못한 해 — 쉰 날로 단정하지 않는다
    [1985, ""],
  ])("%i년 → %s", (year, expected) => {
    expect(closedYearEndWeekdays(year)).toBe(expected);
  });

  it("라벨은 「휴장일」 하나다 — 거래일인 12-30에는 라벨이 없다", () => {
    expect(nonTradingLabel("2015-12-31")).toBe("휴장일 · 거래일 제외");
    expect(nonTradingLabel("2015-12-30")).toBe("");
    expect(isKrxTradingDay("2015-12-30")).toBe(true);
  });
});

describe("기산일과 1개월 구간", () => {
  it.each([
    // [기준일, 구간 첫날, 기산일]
    ["1990-12-31", "1990-11-26", "1990-12-26"],
    ["1999-12-31", "1999-11-28", "1999-12-28"],
    ["2000-12-28", "2000-11-26", "2000-12-26"],
    ["2001-12-31", "2001-11-28", "2001-12-28"],
    ["2015-12-31", "2015-11-30", "2015-12-30"],
    ["2022-12-30", "2022-11-29", "2022-12-29"],
    ["2023-12-29", "2023-11-28", "2023-12-28"],
    ["2024-12-30", "2024-11-30", "2024-12-30"],
    ["2025-12-31", "2025-11-30", "2025-12-30"],
    ["2027-01-01", "2026-11-30", "2026-12-30"],
    ["1985-12-31", "1985-11-30", "1985-12-31"], // 모르는 해 — 옮기지 않는다
  ])("%s → %s ~ %s", (baseDate, first, anchor) => {
    const slots = buildOneMonthBeforeSlots(baseDate);
    expect([resolveValuationAnchor(baseDate), slots[0], slots.at(-1)]).toEqual([anchor, first, anchor]);
  });
});

describe("1개월 평균 — 모든 날 80,000원, 12-29·30만 50,000원", () => {
  it.each([
    ["2026-01-15", 77_142, 21], // (19×80,000 + 2×50,000) ÷ 21
    ["2025-12-31", 77_142, 21],
    ["2026-12-30", 77_272, 22], // (20×80,000 + 2×50,000) ÷ 22
    ["2024-12-30", 78_500, 20], // 12-29는 일요일: (19×80,000 + 50,000) ÷ 20
  ])("기준일 %s → %i원 · %i일", (baseDate, average, tradingDays) => {
    const quotes = buildOneMonthBeforeSlots(baseDate).map((date) => ({
      date,
      close: /-12-(29|30)$/.test(date) ? 50_000 : 80_000,
    }));
    const r = oneMonthBeforeTransferAvg({ quotes, transferDateIso: baseDate });
    expect([r.average, r.tradingDays]).toEqual([average, tradingDays]);
  });
});
