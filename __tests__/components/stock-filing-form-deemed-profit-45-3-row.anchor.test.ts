/**
 * 신고서 11-4행(영 §163⑩1호 증여의제이익 가산) — 다건 신고에서 종목 열·합계 열이 비지 않는다 (PR #3902 리뷰).
 */
import { describe, it, expect } from "vitest";

import { calculateStockTransferTaxAggregate } from "@/lib/tax-engine/stock-transfer/stock-transfer-tax";
import type { StockTransferInput } from "@/lib/tax-engine/stock-transfer/types/stock-transfer.types";
import { buildRows, deriveColumns } from "@/components/calc/stock-transfer/StockFilingFormTableHelpers";

function base(o: Partial<StockTransferInput> = {}): StockTransferInput {
  return {
    marketType: "unlisted",
    isMajorShareholder: true,
    selfShareRatio: 0.2,
    selfMarketCap: 0,
    isLargestShareholderGroup: false,
    combinedShareRatio: 0,
    combinedMarketCap: 0,
    priorYearEndDate: new Date("2025-12-31"),
    isQualifyingBlockShareholder: false,
    isHeavyRealEstateForRate: false,
    isHeavyRealEstateForValuation: false,
    isSmallMediumEnterprise: false,
    isMidsizeEnterprise: false,
    isListedSmallShareholder: false,
    isVentureCompany: false,
    isKOTCTrading: false,
    acquisitionDate: new Date("2020-01-02"),
    transferDate: new Date("2026-06-01"),
    shareCount: 100,
    totalIssuedShares: 1_000_000,
    acquisitionCause: "purchase",
    transferPriceMode: "actual",
    perShareTransferPrice: 500_000,
    acquisitionMode: "actual",
    perShareAcquisitionPrice: 100_000,
    acquiredBeforeListing: false,
    tradingHaltAtTransfer: false,
    bookLost: false,
    expenseMode: "actual",
    actualExpenses: 0,
    filingType: "preliminary",
    filingDate: new Date("2026-08-31"),
    isElectronicFiling: false,
    filingViolation: "none",
    isFraudulent: false,
    isInternationalTransaction: false,
    realEstateGroupBasicDeductionUsed: 0,
    ...o,
  };
}

describe("신고서 11-4 — 다건", () => {
  it("[DP453-ROW-1] 두 번째 종목만 가산 — 행이 뜨고 그 종목 열 3,000,000 · 합계 열 3,000,000", () => {
    const agg = calculateStockTransferTaxAggregate(
      [base(), base({ deemedProfit453: 6_000_000, deemedProfit453HeldShares: 200 })],
      "aggregate",
    );
    const meta = { items: agg.items, aggregated: agg };
    const { columns } = deriveColumns(agg.items[0], meta);
    const row = buildRows(agg.items[0], columns, meta).find((r) => r.label.startsWith("11-4."));
    expect(row).toBeDefined();
    const vals = Object.values(row!.values);
    expect(vals).toContain(3_000_000);
    expect(vals.filter((v) => v === 3_000_000).length).toBe(2); // 종목 열 + 합계 열
  });
});
