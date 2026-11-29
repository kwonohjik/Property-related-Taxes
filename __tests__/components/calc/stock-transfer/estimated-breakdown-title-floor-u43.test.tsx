/**
 * @vitest-environment jsdom
 *
 * U-43 — 결과 화면 「환산취득가 산식 분해」 제목 근거를 환산 경로별로 고르고, 취득측 80% 하한을 따로 표시한다.
 *
 * §165⑤는 «취득 당시 비상장 · 양도 당시 코스닥·코넥스 상장» 환산 조항이다(소득세법 시행령 §165⑤ 본문).
 * 비상장 보충평가 환산의 근거는 소득세법 §99①4호 · 시행령 §165④ · §176의2②1호다. 표시만 바뀐다(세액 불변).
 */

import "fake-indexeddb/auto";
import React from "react";
import { describe, it, expect, afterEach } from "vitest";
import { render, screen, cleanup } from "@testing-library/react";
import { createInitialStockFormData, type StockTransferFormData } from "@/lib/stores/calc-wizard-stock-store";
import type { StockTransferResult } from "@/lib/tax-engine/stock-transfer/types/stock-transfer.types";
import { EstimatedValuationBreakdown } from "@/components/calc/results/StockTransferTaxResultViewHelpers";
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
    securityName: "보충평가법인",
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
    acquisitionYearNetIncomePerShare: "1000",
    acquisitionYearNetAssetPerShare: "10000",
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

const titleOf = (container: HTMLElement) => container.querySelector("p")?.textContent ?? "";

describe("U-43: 비상장 보충평가 환산 — 화면 경로", () => {
  it("취득측만 하한 발동 → 제목 §99①4호·§165④·§176의2②1호 · 취득 당시 하한 줄 · 세액 불변", () => {
    const r = run({});
    expect(r.valuationDetail?.method).toBe("weighted_avg");
    expect(r.valuationDetail?.netAssetFloorApplied).toBe(false);
    expect(r.valuationDetail?.acquisitionNetAssetFloorApplied).toBe(true);
    expect(r.valuationDetail?.acquisitionStdPriceTotal).toBe(64_000_000);
    expect(r.acquisitionPrice).toBe(282_352_941);
    render(<StockTransferTaxResultView result={r} shareCount={8_000} />);
    const text = document.body.textContent ?? "";
    expect(text).toContain("환산취득가 산식 분해 (소득세법 §99①4호 · 소령 §165④ · §176의2②1호)");
    expect(text).not.toContain("환산취득가 산식 분해 (소령 §165⑤)");
    expect(screen.getByTestId("acq-net-asset-floor-line").textContent).toContain("80% 하한 발동 (취득 당시)");
    expect(text).not.toContain("80% 하한 발동 (양도 당시)");
  });

  it("양도측 하한 발동 → 함수 표기 없이 풀어쓰기", () => {
    // 양도연도 순손익 30,000 · 순자산 200,000 → 가중 98,000 < 160,000
    const r = run({ transferYearNetIncomePerShare: "30000", acquisitionYearNetIncomePerShare: "9000" });
    expect(r.valuationDetail?.netAssetFloorApplied).toBe(true);
    render(<StockTransferTaxResultView result={r} shareCount={8_000} />);
    const text = document.body.textContent ?? "";
    expect(text).toContain("80% 하한 발동 (양도 당시): 평가액 = 순자산가치 × 80% = 160,000");
    expect(text).not.toContain("max(");
  });
});

function synth(method: string, rules: string[] = []): StockTransferResult {
  return {
    acquisitionPrice: 1_000_000,
    appliedRules: rules,
    valuationDetail: { method, netAssetFloorApplied: false, finalPerShareValue: 1_000 },
  } as unknown as StockTransferResult;
}

describe("U-43: 경로별 제목", () => {
  it.each([
    ["post_listing_conversion", [], "환산취득가 산식 분해 (소령 §165⑤)"],
    ["halt_acquisition_conversion", [], "환산취득가 산식 분해 (소령 §165③·§165④)"],
    ["monthly_avg_listed", [], "환산취득가 산식 분해 (소득세법 §99①3호 · 소령 §176의2②1호)"],
    ["weighted_avg", ["거래정지우회"], "환산취득가 산식 분해 (소령 §165③·§165④ · §176의2②1호)"],
    ["net_asset_only", [], "환산취득가 산식 분해 (소득세법 §99①4호 · 소령 §165④ · §176의2②1호)"],
    ["face_value", [], "환산취득가 산식 분해 (소득세법 §99①4호 · 소령 §165④ · §176의2②1호)"],
  ])("%s %j → %s", (method, rules, title) => {
    const { container } = render(<EstimatedValuationBreakdown result={synth(method, rules)} />);
    expect(titleOf(container)).toBe(title);
  });
});
