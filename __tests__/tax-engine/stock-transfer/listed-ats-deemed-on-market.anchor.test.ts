/**
 * ST-02 anchor — 상장주식의 ATS(다자간매매체결회사) 거래는 증권시장 거래로 본다
 *
 * 설계: docs/02-design/features/stock-review-high-A.engine.design.md 3절 (B1~B10)
 * 법령: 조세특례제한법 §104의4 — 다자간매매체결회사를 통하여 거래되는 상장주식은 증권시장에서 거래되는 것으로 보아
 *       소득세법 §94, 증권거래세법 §8, 농어촌특별세법 §5①5호를 적용한다.
 *
 * 손계산 (양도 500,000,000 · 취득 97,500,000 · 비용 0 · 기본공제 2,500,000 → 과세표준 400,000,000)
 *   비대주주 장외(대기업) 20%                 = 80,000,000
 *   대주주(대기업) 3억×20% + 1억×25%          = 85,000,000
 *   증권거래세 2026년: 코스피 5/10000 + 농특세 15/10000 = 1,000,000 · 코스닥 20/10000 = 1,000,000
 *                      코넥스 10/10000 = 500,000 · 장외 35/10000 = 1,750,000
 */
import { describe, it, expect } from "vitest";
import { calculateStockTransferTax } from "@/lib/tax-engine/stock-transfer/stock-transfer-tax";
import { calcSecuritiesTransactionTax } from "@/lib/tax-engine/stock-transfer/securities-transaction-tax";
import type { StockTransferInput } from "@/lib/tax-engine/stock-transfer/types/stock-transfer.types";

const TRANSFER_PRICE = 500_000_000;

function input(over: Partial<StockTransferInput> = {}): StockTransferInput {
  return {
    marketType: "kospi",
    isMajorShareholder: false,
    selfShareRatio: 0.001,
    selfMarketCap: 100_000_000,
    isLargestShareholderGroup: false,
    combinedShareRatio: 0,
    combinedMarketCap: 0,
    priorYearEndDate: new Date("2025-12-31"),
    isVentureCompany: false,
    isKOTCTrading: false,
    isQualifyingBlockShareholder: false,
    isHeavyRealEstateForRate: false,
    isHeavyRealEstateForValuation: false,
    isSmallMediumEnterprise: false,
    isMidsizeEnterprise: false,
    isListedSmallShareholder: false,
    acquisitionDate: new Date("2020-01-02"),
    transferDate: new Date("2026-05-20"),
    shareCount: 10_000,
    totalIssuedShares: 10_000_000,
    acquisitionCause: "purchase",
    transferPriceMode: "actual",
    perShareTransferPrice: 50_000,
    acquisitionMode: "actual",
    perShareAcquisitionPrice: 9_750,
    expenseMode: "actual",
    actualExpenses: 0,
    filingType: "preliminary",
    filingViolation: "none",
    isFraudulent: false,
    isInternationalTransaction: false,
    isElectronicFiling: false,
    realEstateGroupBasicDeductionUsed: 0,
    ...over,
  } as StockTransferInput;
}

const run = (over: Partial<StockTransferInput> = {}) => {
  const i = input(over);
  return { r: calculateStockTransferTax(i), stx: calcSecuritiesTransactionTax(i, TRANSFER_PRICE).totalTax };
};
const MAJOR = { isMajorShareholder: true, selfShareRatio: 0.03 } as const;

describe("ST-02 상장 ATS 비대주주 — 장내와 같다", () => {
  it.each([
    ["B1 코스피 장내(대조)", { isKOTCTrading: false }, 1_000_000],
    ["B2 코스피 ATS", { isKOTCTrading: true }, 1_000_000],
    ["B3 코스피 ATS + 숨은 장외 false", { isKOTCTrading: true, isOnMarketTransaction: false }, 1_000_000],
    ["B4 코스닥 ATS", { marketType: "kosdaq", isKOTCTrading: true }, 1_000_000],
    ["B5 코넥스 ATS", { marketType: "konex", isKOTCTrading: true }, 500_000],
    ["B6 코스피 ATS + 벤처", { isKOTCTrading: true, isVentureCompany: true }, 1_000_000],
  ] as [string, Partial<StockTransferInput>, number][])("%s → 비과세", (_n, over, stx) => {
    const x = run(over);
    expect(x.r.isExempt).toBe(true);
    expect(x.r.exemptReason).toBe("non_major_in_market");
    expect(x.r.taxCategory).toBe("listed_non_major_in_market");
    expect(x.r.finalTax).toBe(0);
    expect(x.stx).toBe(stx);
  });
});

describe("ST-02 바뀌지 않는 것", () => {
  it("B7 대주주 3% ATS → 85,000,000 · 증권거래세 장내 세율", () => {
    const x = run({ ...MAJOR, isKOTCTrading: true });
    expect(x.r.finalTax).toBe(85_000_000);
    expect(x.stx).toBe(1_000_000);
  });

  it("B9 ATS 아님 + 장외 → 80,000,000 · 법 §8① 본칙 1,750,000", () => {
    const x = run({ isOnMarketTransaction: false });
    expect(x.r.finalTax).toBe(80_000_000);
    expect(x.r.taxCategory).toBe("listed_off_market_non_major");
    expect(x.stx).toBe(1_750_000);
  });

  it("B10 비상장 K-OTC 대기업 비대주주 → 80,000,000", () => {
    expect(run({ marketType: "unlisted", isKOTCTrading: true }).r.finalTax).toBe(80_000_000);
  });
});

it("B8 대주주 + ATS + 숨은 장외 false → 세액은 같고 증권거래세는 장내 세율", () => {
  const x = run({ ...MAJOR, isKOTCTrading: true, isOnMarketTransaction: false });
  expect(x.r.finalTax).toBe(85_000_000);
  expect(x.stx).toBe(1_000_000);
});
