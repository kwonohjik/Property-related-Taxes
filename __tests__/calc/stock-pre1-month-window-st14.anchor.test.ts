/**
 * ST-14 — 저장한 일자별 종가를 날짜로 맞추고, 구간이 달라진 저장 자료를 ⑧이 알린다
 *
 * 설계: docs/02-design/features/stock-review-high-A.ui.design.md §3.4~3.6
 * 「종전 구간」은 휴장일 표를 고치기 전의 기산일로 만든 것이라 달력 날짜로 직접 적는다.
 */

import { describe, it, expect } from "vitest";
import {
  alignClosingsByDate,
  isPre1MonthWindowStale,
  PRE1_MONTH_WINDOW_STALE_MESSAGE,
} from "@/lib/calc/stock-pre1-month-window";
import { validateStep2 } from "@/lib/calc/stock-transfer-tax-validate";
import { createInitialStockFormData } from "@/lib/stores/calc-wizard-stock-store";
import type { StockTransferFormData } from "@/lib/stores/calc-wizard-stock-store";

/** from ~ to의 모든 달력 날짜 */
function days(from: string, to: string): string[] {
  const out: string[] = [];
  for (let t = Date.parse(from); t <= Date.parse(to); t += 86_400_000) {
    out.push(new Date(t).toISOString().slice(0, 10));
  }
  return out;
}

describe("alignClosingsByDate", () => {
  it("저장 날짜가 있으면 날짜로 맞춘다 — 구간에서 빠진 날은 버리고 새 날은 비운다", () => {
    const stored = ["2026-06-17", "2026-07-15", "2026-07-16", "2026-07-17"];
    const closings = ["100", "200", "300", "400"];
    const display = ["2026-06-16", "2026-06-17", "2026-07-15", "2026-07-16"];
    expect(alignClosingsByDate(stored, closings, display)).toEqual(["", "100", "200", "300"]);
  });

  it("저장 날짜가 없으면 순번으로 짝짓는다", () => {
    expect(alignClosingsByDate([], ["100", "200"], ["a", "b", "c"])).toEqual(["100", "200", ""]);
  });
});

describe("isPre1MonthWindowStale", () => {
  it.each([
    // [저장 첫날, 저장 끝날, 기준일, 낡음]
    ["2026-06-17", "2026-07-17", "2026-07-17", true], // 07-17 휴장 → 07-16 기산
    ["2026-05-05", "2026-06-05", "2026-06-08", true], // 06-08 거래일 → 06-08 기산
    ["2027-01-09", "2027-02-09", "2027-02-09", true], // 2027 설 대체공휴일 → 02-05 기산
    ["2026-12-01", "2027-01-01", "2027-01-01", true], // → 2026-12-30
    ["2026-06-16", "2026-07-16", "2026-07-17", false], // 지금 구간
    // 표를 대조하지 않은 해 — 키움 조회가 설날(2015-02-19)을 일봉으로 알아내 02-17로 옮긴 구간
    ["2015-01-17", "2015-02-17", "2015-02-19", false],
    ["2027-05-09", "2027-06-09", "2027-06-10", false], // 표에 없는 임시휴장을 일봉으로 보정한 구간
  ])("%s~%s, 기준일 %s → %s", (first, last, baseDate, stale) => {
    expect(isPre1MonthWindowStale(days(first, last), baseDate)).toBe(stale);
  });

  it("저장 날짜나 기준일이 없으면 판정하지 않는다", () => {
    expect(isPre1MonthWindowStale([], "2026-07-17")).toBe(false);
    expect(isPre1MonthWindowStale(days("2026-06-17", "2026-07-17"), "")).toBe(false);
  });
});

describe("⑧ — 저장 구간이 달라진 일자별 종가", () => {
  const old = days("2026-06-17", "2026-07-17");
  const closings = old.map(() => "80000");

  function form(over: Partial<StockTransferFormData>): StockTransferFormData {
    return {
      ...createInitialStockFormData(),
      marketType: "kosdaq",
      acquisitionMode: "estimated",
      acquisitionStdMode: "monthly_avg",
      transferDate: "2026-07-17",
      acquisitionDate: "2025-06-10",
      transferDatePriceAvg1Month: "80000",
      acquisitionDatePriceAvg1Month: "40000",
      ...over,
    };
  }

  const stale = (f: StockTransferFormData) =>
    validateStep2(f)
      .filter((e) => e.message === PRE1_MONTH_WINDOW_STALE_MESSAGE)
      .map((e) => [e.field, e.severity]);

  it("양도일 축 일자별 입력 → 오류", () => {
    expect(
      stale(form({ transferStdInputMode: "daily", transferPriceDates: old, transferPriceClosing: closings })),
    ).toEqual([["transferPriceClosing", "error"]]);
  });

  it("양도일 축 직접 입력 → 경고", () => {
    expect(
      stale(form({ transferStdInputMode: "direct", transferPriceDates: old, transferPriceClosing: closings })),
    ).toEqual([["transferDatePriceAvg1Month", "warning"]]);
  });

  it("취득일 축도 같다", () => {
    const over = {
      transferDate: "2026-07-16",
      acquisitionDate: "2026-07-17",
      acquisitionPriceDates: old,
      acquisitionPriceClosing: closings,
    };
    expect(stale(form({ ...over, acquisitionStdInputMode: "daily" }))).toEqual([
      ["acquisitionPriceClosing", "error"],
    ]);
    expect(stale(form({ ...over, acquisitionStdInputMode: "direct" }))).toEqual([
      ["acquisitionDatePriceAvg1Month", "warning"],
    ]);
  });

  it("지금 구간이면 알리지 않는다", () => {
    const now = days("2026-06-16", "2026-07-16");
    expect(
      stale(form({ transferStdInputMode: "daily", transferPriceDates: now, transferPriceClosing: closings })),
    ).toEqual([]);
  });
});

describe("구간 안쪽이 새로 휴장일이 된 저장 자료 (2026-07-17 제헌절, 양도일 2026-07-20)", () => {
  const stored = days("2026-06-20", "2026-07-20");
  const filled = (holiday: string) => stored.map((d) => (d === "2026-07-17" ? holiday : "80000"));

  it("그 날 종가가 남아 있으면 낡은 것이고, 비어 있으면 아니다", () => {
    expect(isPre1MonthWindowStale(stored, "2026-07-20", filled("50,000"))).toBe(true);
    expect(isPre1MonthWindowStale(stored, "2026-07-20", filled(""))).toBe(false);
  });

  it("일자별 입력이면 ⑧이 막는다", () => {
    const at = (holiday: string) =>
      validateStep2({
        ...createInitialStockFormData(),
        marketType: "kosdaq",
        acquisitionMode: "estimated",
        transferDate: "2026-07-20",
        acquisitionDate: "2025-06-10",
        transferStdInputMode: "daily",
        transferPriceDates: stored,
        transferPriceClosing: filled(holiday),
        transferDatePriceAvg1Month: "78571",
        acquisitionDatePriceAvg1Month: "40000",
      } as StockTransferFormData).filter((e) => e.message === PRE1_MONTH_WINDOW_STALE_MESSAGE);
    expect(at("50000").map((e) => [e.field, e.severity])).toEqual([["transferPriceClosing", "error"]]);
    expect(at("")).toEqual([]);
  });
});

it("취득일 종가 평균 0은 ⑫처럼 ⑧도 막는다", () => {
  const errors = (avg: string) =>
    validateStep2({
      ...createInitialStockFormData(),
      marketType: "kosdaq",
      acquisitionMode: "estimated",
      transferDate: "2026-07-20",
      acquisitionDate: "2025-06-10",
      transferDatePriceAvg1Month: "80000",
      acquisitionDatePriceAvg1Month: avg,
    } as StockTransferFormData).map((e) => e.field);
  expect(errors("0")).toContain("acquisitionDatePriceAvg1Month");
  expect(errors("40000")).not.toContain("acquisitionDatePriceAvg1Month");
});
