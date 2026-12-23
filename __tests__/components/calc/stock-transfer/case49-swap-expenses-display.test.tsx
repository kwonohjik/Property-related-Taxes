/**
 * @vitest-environment jsdom
 *
 * U-41 — 사례 49 산식 카드 ④ 개산공제 줄은 개산공제 echo(`estimatedDeduction`)를 그린다.
 *
 * §97②2호 단서가 발동하면 엔진 `expenses`는 실제 필요경비(자본적지출+양도비)로 바뀐다 — 그 값을
 * 「취득기준시가 × 1% = …」 끝에 붙이면 「40,000,000 × 1% = 500,000,000」 같은 틀린 등식이 된다.
 * 세액은 바뀌지 않는다(표시만).
 */

import "fake-indexeddb/auto";
import React from "react";
import { describe, it, expect, afterEach } from "vitest";
import { render, screen, cleanup } from "@testing-library/react";
import { createInitialStockFormData, type StockTransferFormData } from "@/lib/stores/calc-wizard-stock-store";
import { StockTransferTaxResultView } from "@/components/calc/results/StockTransferTaxResultView";
import { calculateStockTransferTax } from "@/lib/tax-engine/stock-transfer/stock-transfer-tax";
import { buildStockTransferApiBody } from "@/lib/calc/stock-transfer-tax-api";
import { stockTransferInputSchema, addStockRefines } from "@/lib/api/stock-transfer-tax-schema";
import { coerceDates } from "@/lib/api/date-coerce";
import { STOCK_DATE_FIELDS } from "@/lib/api/stock-transfer-date-fields";
import { buildEngineInput } from "@/lib/api/stock-transfer-engine-input";

afterEach(cleanup);

function run(o: Partial<StockTransferFormData>) {
  const f: StockTransferFormData = {
    ...createInitialStockFormData(),
    securityName: "사례49법인",
    marketType: "unlisted",
    transferDate: "2025-06-01",
    isMajorShareholder: true,
    selfShareRatio: "20",
    selfMarketCap: "0",
    totalIssuedShares: "40000",
    priorYearEndDate: "2024-12-31",
    acquisitionDate: "2010-01-01",
    shareCount: "8000",
    acquisitionCause: "purchase",
    transferPriceMode: "actual",
    transferActualInputMode: "total",
    transferTotalPrice: "6000000000",
    acquisitionMode: "estimated",
    transferYearNetIncomePerShare: "150000",
    transferYearNetAssetPerShare: "200000",
    acqFaceValueOnly: true,
    acqFaceValuePerShare: "5000",
    filingType: "preliminary",
    filingDate: "2025-08-31",
    ...o,
  };
  const parsed = addStockRefines(stockTransferInputSchema).safeParse(buildStockTransferApiBody(f));
  if (!parsed.success) throw new Error(parsed.error.issues.map((i) => i.path.join(".")).join(", "));
  return calculateStockTransferTax(
    buildEngineInput(coerceDates(parsed.data as Record<string, unknown>, [...STOCK_DATE_FIELDS])),
  );
}

describe("U-41: 사례 49 카드 ④ — 개산공제 echo", () => {
  it("실비 미입력 → 단서 미발동 · ④ = 40,000,000 × 1% = 400,000 · 단서 줄 없음", () => {
    const r = run({});
    expect(r.swapApplied).toBe(false);
    expect(r.estimatedDeduction).toBe(400_000);
    expect(r.expenses).toBe(400_000);
    render(<StockTransferTaxResultView result={r} shareCount={8_000} acqFaceValueOnly />);
    const card = screen.getByTestId("case49-formula-card");
    expect(card.textContent).toContain("= 취득기준시가 × 1% = 40,000,000 × 1% = 400,000");
    expect(screen.queryByTestId("case49-swap-note")).toBeNull();
    expect(card.textContent).toContain("환산취득가 산식 풀어쓰기");
    expect(card.textContent).not.toMatch(/사례\s*\d/); // 교재 번호는 화면에 쓰지 않는다
  });

  it("실비 500,000,000 → 단서 발동 · ④는 400,000 그대로 · 단서 줄에 500,000,000 · 세액 불변", () => {
    const r = run({ actualExpenses: "500000000" });
    expect(r.swapApplied).toBe(true);
    expect(r.estimatedDeduction).toBe(400_000);
    expect(r.expenses).toBe(500_000_000);
    expect(r.calculatedTax).toBe(1_359_375_000);
    render(<StockTransferTaxResultView result={r} shareCount={8_000} acqFaceValueOnly />);
    const card = screen.getByTestId("case49-formula-card");
    expect(card.textContent).toContain("= 취득기준시가 × 1% = 40,000,000 × 1% = 400,000");
    expect(card.textContent).not.toContain("× 1% = 500,000,000");
    const note = screen.getByTestId("case49-swap-note");
    expect(note.textContent).toContain("§97②2호 단서");
    expect(note.textContent).toContain("500,000,000");
  });
});
