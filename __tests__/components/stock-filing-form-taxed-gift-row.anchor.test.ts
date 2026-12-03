/**
 * 신고서 11-5행(영 §163⑩1호 과세받은 증여재산가액 가산·차감) — 단건·다건·차감(음수)·행 수 가드.
 */
import { describe, it, expect, vi } from "vitest";

import { calculateStockTransferTax } from "@/lib/tax-engine/stock-transfer/stock-transfer-tax";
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
    acquisitionCause: "gift",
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

const gift = (direction: "add" | "subtract", amount: number): Partial<StockTransferInput> => ({
  taxedGiftAdjustment: { provision: "s41_3_5", direction, amount, targetShares: 200 },
});

describe("신고서 11-5 — 과세받은 증여재산가액 가산·차감", () => {
  it("[TG-ROW-1] 단건 차감 — 음수로 표시, 행 수 가드 무경고", () => {
    const warn = vi.spyOn(console, "warn").mockImplementation(() => {});
    const r = calculateStockTransferTax(base(gift("subtract", 6_000_000)));
    const { columns } = deriveColumns(r, undefined);
    const rows = buildRows(r, columns, undefined);
    const row = rows.find((x) => x.label.startsWith("11-5."));
    expect(row).toBeDefined();
    expect(Object.values(row!.values)).toContain(-3_000_000);
    expect(warn.mock.calls.filter((c) => String(c[0]).includes("행 수 이상"))).toEqual([]);
    warn.mockRestore();
  });

  it("[TG-ROW-2] 입력이 없으면 행이 없다", () => {
    const r = calculateStockTransferTax(base());
    const { columns } = deriveColumns(r, undefined);
    expect(buildRows(r, columns, undefined).some((x) => x.label.startsWith("11-5."))).toBe(false);
  });

  it("[TG-ROW-3] 다건 — 두 번째 종목만 가산해도 행이 뜨고 종목 열·합계 열 3,000,000", () => {
    const warn = vi.spyOn(console, "warn").mockImplementation(() => {});
    const agg = calculateStockTransferTaxAggregate([base(), base(gift("add", 6_000_000))], "aggregate");
    const meta = { items: agg.items, aggregated: agg };
    const { columns } = deriveColumns(agg.items[0], meta);
    const row = buildRows(agg.items[0], columns, meta).find((x) => x.label.startsWith("11-5."));
    expect(row).toBeDefined();
    expect(Object.values(row!.values).filter((v) => v === 3_000_000).length).toBe(2);
    expect(warn.mock.calls.filter((c) => String(c[0]).includes("행 수 이상"))).toEqual([]);
    warn.mockRestore();
  });
});
