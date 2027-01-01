/**
 * @vitest-environment jsdom
 *
 * ST-14 ⑤·⑧ — 휴장일 표가 바뀌어도 저장 종가가 다른 날짜 칸에 붙지 않는다
 *
 * 2026-07-17(제헌절)이 휴장일로 들어가 기산일이 07-17 → 07-16, 구간이 06-17~07-17 → 06-16~07-16.
 * 저장값: 거래일 10,000 · 07-16 = 16,000 · 07-17 = 17,000.
 * 새 구간의 값 있는 거래일 = 6월 10일(17~30) + 7월 12일(1~16) = 22일,
 * 합계 = 10,000 × 21 + 16,000 = 226,000, 평균 = floor(226,000 / 22) = 10,272. 06-16은 빈 거래일 1일.
 */

import React from "react";
import { describe, it, expect, afterEach, vi } from "vitest";
import { render, cleanup, screen, fireEvent } from "@testing-library/react";
import { Pre1MonthClosingPriceTable } from "@/components/calc/stock-transfer/Pre1MonthClosingPriceTable";
import { validateStep2Domestic } from "@/lib/calc/stock-transfer-tax-validate-step2";
import { PRE1_MONTH_WINDOW_STALE_MESSAGE } from "@/lib/calc/stock-pre1-month-window";
import { createInitialStockFormData } from "@/lib/stores/calc-wizard-stock-store";
import type { StockTransferFormData } from "@/lib/stores/calc-wizard-stock-form";

afterEach(cleanup);

/** 양끝 포함 달력 날짜 */
function days(from: string, to: string): string[] {
  const out: string[] = [];
  for (let t = Date.parse(from); t <= Date.parse(to); t += 86_400_000) {
    out.push(new Date(t).toISOString().slice(0, 10));
  }
  return out;
}

const storedDates = days("2026-06-17", "2026-07-17");
const storedClosing = storedDates.map((d) => {
  const dow = new Date(d).getUTCDay();
  if (dow === 0 || dow === 6) return "";
  if (d === "2026-07-16") return "16000";
  if (d === "2026-07-17") return "17000";
  return "10000";
});

const form = (o: Partial<StockTransferFormData> = {}): StockTransferFormData => ({
  ...createInitialStockFormData(),
  transferDate: "2026-07-17",
  transferPriceDates: storedDates,
  transferPriceClosing: storedClosing,
  ...o,
});

/** 그 날짜 줄(번호. 날짜)의 입력값 — 줄이 없으면 null */
function cellValue(iso: string): string | null {
  const label = Array.from(document.querySelectorAll("[data-slot-idx] > span")).find((s) =>
    s.textContent?.includes(iso),
  );
  if (!label) return null;
  return label.parentElement!.querySelector("input")?.value ?? "";
}

describe("ST-14 ⑤ — 저장 종가는 날짜로 맞춘다", () => {
  it("07-16 값은 07-16 칸에, 07-17은 새 구간에 없다", () => {
    render(<Pre1MonthClosingPriceTable form={form()} onChange={() => {}} />);
    expect(cellValue("2026-07-16")).toBe("16,000");
    expect(cellValue("2026-07-15")).toBe("10,000");
    expect(cellValue("2026-07-17")).toBeNull();
    expect(cellValue("2026-06-16")).toBe("");
    expect(screen.getByTestId("pre1-month-empty-days-transfer").textContent).toContain("1일");
  });

  it("낡은 구간 안내 + 「다시 계산」이 날짜·종가·평균을 한 번에 저장", () => {
    const onChange = vi.fn();
    render(<Pre1MonthClosingPriceTable form={form()} onChange={onChange} />);
    expect(screen.getByTestId("pre1-month-stale-transfer").textContent).toContain(PRE1_MONTH_WINDOW_STALE_MESSAGE);
    fireEvent.click(screen.getByRole("button", { name: "현재 구간으로 평균 다시 계산" }));
    expect(onChange).toHaveBeenCalledTimes(1);
    const patch = onChange.mock.calls[0][0] as Partial<StockTransferFormData>;
    expect(patch.transferPriceDates).toEqual(days("2026-06-16", "2026-07-16"));
    expect(patch.transferPriceClosing?.[0]).toBe("");
    expect(patch.transferPriceClosing?.at(-1)).toBe("16000");
    expect(patch.transferDatePriceAvg1Month).toBe("10272");
  });

  it("키움이 참조 달력으로 옮긴 구간(표 밖의 해)은 저장 날짜 그대로 그린다", () => {
    // 2015-02-19(설 연휴, 표 밖) → 참조 종목 일봉 기산 02-17, 구간 01-17~02-17
    const dates = days("2015-01-17", "2015-02-17");
    render(
      <Pre1MonthClosingPriceTable
        form={form({
          transferDate: "2015-02-19",
          transferPriceDates: dates,
          transferPriceClosing: dates.map((d) => (d === "2015-02-17" ? "5000" : "")),
        })}
        onChange={() => {}}
      />,
    );
    expect(cellValue("2015-02-17")).toBe("5,000");
    expect(cellValue("2015-01-19")).not.toBeNull();
    expect(cellValue("2015-02-19")).toBeNull();
    expect(screen.queryByTestId("pre1-month-stale-transfer")).toBeNull();
    expect(document.body.textContent).toContain("2015-01-17 ~ 2015-02-17");
  });
});

describe("ST-14 ⑧ — 취득일 축의 구간은 표와 같은 기준일(의제취득일)", () => {
  const acqForm = (dates: string[]) =>
    form({
      marketType: "kosdaq",
      transferPriceDates: [],
      transferPriceClosing: [],
      acquisitionDate: "1980-03-02",
      acquisitionMode: "estimated",
      acquisitionStdMode: "monthly_avg",
      acquisitionStdInputMode: "daily",
      acquisitionPriceDates: dates,
      acquisitionPriceClosing: dates.map(() => "1000"),
      acquisitionDatePriceAvg1Month: "1000",
    });
  const stale = (f: StockTransferFormData) =>
    validateStep2Domestic(f).filter((e) => e.message === PRE1_MONTH_WINDOW_STALE_MESSAGE);

  it("의제취득일 1986-01-01 구간으로 저장한 값은 낡지 않다", () => {
    expect(stale(acqForm(days("1985-12-01", "1986-01-01")))).toEqual([]);
  });

  it("다른 구간이면 일자별 입력은 오류 (짝)", () => {
    expect(stale(acqForm(days("1980-01-29", "1980-02-29")))).toMatchObject([
      { field: "acquisitionPriceClosing", severity: "error" },
    ]);
  });
});
