/**
 * ST-16·ST-19 — 일자별 표·모드 전환·⑧이 같은 날짜 창과 평균을 쓴다
 *
 * 설계: docs/02-design/features/stock-review-medium-G.design.md §2 · §1.7
 */

import { describe, it, expect } from "vitest";
import {
  isPre1MonthWindowStale,
  pre1MonthDailyModePatch,
  PRE1_MONTH_AVG_MISMATCH_MESSAGE,
  PRE1_MONTH_WINDOW_STALE_MESSAGE,
  PRE1_MONTH_YEAR_END_MISSING_MESSAGE,
  resolvePre1MonthClosings,
} from "@/lib/calc/stock-pre1-month-window";
import { validateStep2Domestic } from "@/lib/calc/stock-transfer-tax-validate-step2";
import { buildStockTransferApiBody } from "@/lib/calc/stock-transfer-tax-api";
import { createInitialStockFormData } from "@/lib/stores/calc-wizard-stock-store";
import type { StockTransferFormData } from "@/lib/stores/calc-wizard-stock-form";

function days(from: string, to: string): string[] {
  const out: string[] = [];
  for (let t = Date.parse(from); t <= Date.parse(to); t += 86_400_000) out.push(new Date(t).toISOString().slice(0, 10));
  return out;
}

const form = (o: Partial<StockTransferFormData> = {}): StockTransferFormData => ({
  ...createInitialStockFormData(),
  marketType: "kosdaq",
  isMajorShareholder: true,
  acquisitionMode: "estimated",
  acquisitionStdMode: "monthly_avg",
  shareCount: "10000",
  transferActualInputMode: "total",
  transferTotalPrice: "300000000",
  transferDate: "2026-06-10",
  acquisitionDate: "2025-06-10",
  transferDatePriceAvg1Month: "25000",
  acquisitionDatePriceAvg1Month: "10000",
  ...o,
});

const issues = (f: StockTransferFormData, message: string) =>
  validateStep2Domestic(f)
    .filter((e) => e.message === message)
    .map((e) => [e.field, e.severity]);

describe("ST-16 — 저장 구간이 낡았는가", () => {
  it.each([
    ["G16-3", "2015-01-17", "2015-02-17", "2015-02-19", false],
    ["G16-4", "2015-11-28", "2015-12-28", "2015-12-30", true],
    ["G16-4", "2015-11-28", "2015-12-28", "2016-01-01", true],
    ["G16-5", "2015-11-30", "2015-12-30", "2016-01-01", false],
    ["G16-6", "2026-11-28", "2026-12-28", "2027-01-01", true],
    ["G16-7", "1985-11-27", "1985-12-27", "1986-01-01", false], // 쉰 날을 모르는 해 (12-28은 토요일)
  ])("%s 저장 %s~%s, 기준일 %s → %s", (_id, first, last, baseDate, stale) => {
    const stored = days(first, last);
    expect(isPre1MonthWindowStale(stored, baseDate)).toBe(stale);
    const r = resolvePre1MonthClosings(stored, [], baseDate);
    expect(r.stale).toBe(stale);
    if (!stale) expect(r.dates).toEqual(stored);
  });

  it("G16-2 저장 구간의 평균은 거래일만 센다 — 쉰 날 칸에 값이 있어도 넣지 않는다", () => {
    const stored = days("2015-11-30", "2015-12-30");
    const cells = stored.map((d) => (d === "2015-12-25" ? "" : /-12-(29|30)$/.test(d) ? "21,000" : "10,000"));
    const r = resolvePre1MonthClosings(stored, cells, "2015-12-31");
    expect([r.dates[0], r.dates.at(-1), r.tradingDays, r.sum, r.avg]).toEqual(["2015-11-30", "2015-12-30", 22, 242_000, 11_000]);
  });
});

describe("ST-19 — 「일자별 입력」으로 바꾸면 표 평균을 쓴다", () => {
  const dates = days("2026-05-10", "2026-06-10");
  const one = dates.map((d) => (d === "2026-06-10" ? "20000" : ""));

  it("G19-1 양도일 쪽 — 저장 25,000 → 표 평균 20,000이 전송된다", () => {
    const f = form({ transferPriceDates: dates, transferPriceClosing: one });
    const patch = pre1MonthDailyModePatch(f, "transfer", f.transferDate);
    expect(patch).toEqual({ transferStdInputMode: "daily", transferDatePriceAvg1Month: "20000" });
    const next = { ...f, ...patch };
    expect(issues(next, PRE1_MONTH_AVG_MISMATCH_MESSAGE)).toEqual([]);
    expect(buildStockTransferApiBody(next)).toMatchObject({ transferDatePriceAvg1Month: 20_000 });
  });

  it("G19-2 취득일 쪽", () => {
    const acqDates = days("2025-05-10", "2025-06-10");
    const f = form({
      acquisitionPriceDates: acqDates,
      acquisitionPriceClosing: acqDates.map((d) => (d === "2025-06-10" ? "8000" : "")),
    });
    expect(pre1MonthDailyModePatch(f, "acquisition", f.acquisitionDate)).toEqual({
      acquisitionStdInputMode: "daily",
      acquisitionDatePriceAvg1Month: "8000",
    });
  });

  it("G19-3 종가가 없으면 모드만 바꾼다 — 직접 입력한 평균을 지우지 않고 ⑧이 막는다", () => {
    const f = form();
    const patch = pre1MonthDailyModePatch(f, "transfer", f.transferDate);
    expect(patch).toEqual({ transferStdInputMode: "daily" });
    expect(validateStep2Domestic({ ...f, ...patch }).map((e) => e.field)).toContain("transferPriceClosing");
  });

  it("G19-4 낡은 구간이면 모드만 바꾸고 ⑧이 막는다", () => {
    const stored = days("2015-11-28", "2015-12-28");
    const f = form({
      transferDate: "2015-12-30",
      acquisitionDate: "2014-06-10",
      transferPriceDates: stored,
      transferPriceClosing: stored.map(() => "20000"),
    });
    const patch = pre1MonthDailyModePatch(f, "transfer", f.transferDate);
    expect(patch).toEqual({ transferStdInputMode: "daily" });
    expect(issues({ ...f, ...patch }, PRE1_MONTH_WINDOW_STALE_MESSAGE)).toEqual([["transferPriceClosing", "error"]]);
  });

  it("G19-5 저장 자료의 평균이 표와 다르면 ⑧ 오류, 직접 입력이면 알리지 않는다", () => {
    const over = { transferPriceDates: dates, transferPriceClosing: one };
    expect(issues(form({ ...over, transferStdInputMode: "daily" }), PRE1_MONTH_AVG_MISMATCH_MESSAGE)).toEqual([
      ["transferPriceClosing", "error"],
    ]);
    expect(issues(form({ ...over, transferStdInputMode: "direct" }), PRE1_MONTH_AVG_MISMATCH_MESSAGE)).toEqual([]);
  });
});

describe("§1.7 — 옛 규칙으로 조회해 12-29·30 종가만 빠진 자료", () => {
  const dates = days("2025-12-15", "2026-01-15");
  const filled = (yearEnd: string) =>
    form({
      transferDate: "2026-01-15",
      transferPriceDates: dates,
      transferPriceClosing: dates.map((d) => {
        const dow = new Date(d).getUTCDay();
        if (dow === 0 || dow === 6 || ["2025-12-25", "2025-12-31", "2026-01-01"].includes(d)) return "";
        return /-12-(29|30)$/.test(d) ? yearEnd : "80000";
      }),
      transferDatePriceAvg1Month: "80000",
      transferStdInputMode: "direct",
    });

  it("경고한다 — 차단하지 않는다", () => {
    expect(issues(filled(""), PRE1_MONTH_YEAR_END_MISSING_MESSAGE)).toEqual([["transferDatePriceAvg1Month", "warning"]]);
  });

  it("채워져 있거나 종가가 하나도 없으면 알리지 않는다 (짝)", () => {
    expect(issues(filled("50000"), PRE1_MONTH_YEAR_END_MISSING_MESSAGE)).toEqual([]);
    const empty = { ...filled(""), transferPriceClosing: dates.map(() => "") };
    expect(issues(empty, PRE1_MONTH_YEAR_END_MISSING_MESSAGE)).toEqual([]);
  });

  it("쉰 날을 모르는 해(1989)는 알리지 않는다", () => {
    const d89 = days("1989-12-01", "1990-01-01");
    const f = form({
      transferDate: "1990-01-01",
      acquisitionDate: "1988-01-04",
      transferPriceDates: d89,
      transferPriceClosing: d89.map((d) => (d === "1989-12-04" ? "1000" : "")),
    });
    expect(issues(f, PRE1_MONTH_YEAR_END_MISSING_MESSAGE)).toEqual([]);
  });
});
