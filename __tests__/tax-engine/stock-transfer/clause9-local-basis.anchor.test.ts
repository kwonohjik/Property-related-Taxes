/**
 * anchor: §104①9호 주식(비사업용 토지 과다보유 법인)의 지방소득세 = 지방세법 §103의3① 세율 (PR-3)
 *
 * 국세 9호 표가 기본 +20%p로 오르는 2028년 개정을 흉내 내 **국세 표만** 바꾼다(2028.1.1. 이후는 엔진이 양도일로 +20%p를 쓰므로 2027년 양도에 주입한다 — 2028년 실제 값은 `nbl-2028-rate-and-lthd-exclusion.anchor.test.ts`). 지방세법은 그대로이므로 과세표준이 같으면
 * 지방소득세는 바꾸기 전과 같아야 한다. 절대값은 과세표준에서 손으로 계산했다.
 */
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { calculateStockTransferTax } from "@/lib/tax-engine/stock-transfer/stock-transfer-tax";
import { calculateStockTransferTaxAggregate } from "@/lib/tax-engine/stock-transfer/stock-transfer-aggregate";
import { NBL_HEAVY_CORP_BRACKETS } from "@/lib/tax-engine/stock-transfer/stock-rate-tables";
import type { StockTransferInput } from "@/lib/tax-engine/stock-transfer/types/stock-transfer.types";
import { passingBlockShareholderGate } from "./_block-shareholder-fixture";

const asset = (gain: number, o: Partial<StockTransferInput> = {}): StockTransferInput => ({
  marketType: "other_asset", isMajorShareholder: false, selfShareRatio: 0, selfMarketCap: 0, isLargestShareholderGroup: false,
  combinedShareRatio: 0, combinedMarketCap: 0, priorYearEndDate: new Date("2026-12-31"), ...passingBlockShareholderGate(new Date("2027-06-01")),
  isHeavyRealEstateForRate: false, isHeavyRealEstateForValuation: false, isSmallMediumEnterprise: false, isMidsizeEnterprise: false,
  isListedSmallShareholder: false, isVentureCompany: false, isKOTCTrading: false, acquisitionDate: new Date("2020-01-01"),
  transferDate: new Date("2027-06-01"), shareCount: 100, totalIssuedShares: 1_000_000, acquisitionCause: "purchase", transferPriceMode: "actual",
  perShareTransferPrice: gain / 100 + 10_000, acquisitionMode: "actual", perShareAcquisitionPrice: 10_000, acquiredBeforeListing: false,
  tradingHaltAtTransfer: false, bookLost: false, expenseMode: "actual", actualExpenses: 0, filingType: "preliminary",
  filingDate: new Date("2027-08-31"), isElectronicFiling: false, filingViolation: "none", isFraudulent: false, isInternationalTransaction: false,
  realEstateGroupBasicDeductionUsed: 0, ...o,
});
const nbl = (gain: number, o: Partial<StockTransferInput> = {}) => asset(gain, { nblRatioOfCorpAssets: 0.6, ...o });

const original = NBL_HEAVY_CORP_BRACKETS.map((b) => b.rate);
const raise = () => NBL_HEAVY_CORP_BRACKETS.forEach((b, i) => ((b as { rate: number }).rate = Math.round(original[i] * 100 + 10) / 100));
const restore = () => NBL_HEAVY_CORP_BRACKETS.forEach((b, i) => ((b as { rate: number }).rate = original[i]));
beforeEach(restore);
afterEach(restore);
const raised = <T,>(f: () => T): T => {
  raise();
  try {
    return f();
  } finally {
    restore();
  }
};

describe("9호 주식 — 국세 표만 +20%p", () => {
  it("단건: 과세표준 2억 9,750만 — 국세 152,610,000 · 지방 12,286,000 (10%면 15,261,000)", () => {
    // 누진 297,500,000 × 38% − 19,940,000 = 93,110,000 · 가산 10% 29,750,000 / 20% 59,500,000
    const before = calculateStockTransferTax(nbl(300_000_000));
    expect([before.calculatedTax, before.localIncomeTax, before.localBasis]).toEqual([122_860_000, 12_286_000, undefined]);
    const after = raised(() => calculateStockTransferTax(nbl(300_000_000)));
    expect([after.calculatedTax, after.localIncomeTax]).toEqual([152_610_000, 12_286_000]);
  });
  it("영 §168② 차감도 지방 기준 산출세액에서 뺀다", () => {
    const i = nbl(300_000_000, { priorMajorShareholderTax: 20_000_000 });
    const before = calculateStockTransferTax(i);
    expect(before.localIncomeTax).toBe(10_286_000);
    expect(raised(() => calculateStockTransferTax(i)).localIncomeTax).toBe(10_286_000);
  });
  it.each([
    ["9호 2건", () => [nbl(300_000_000), nbl(200_000_000)]],
    ["9호 + 1호", () => [nbl(300_000_000), asset(400_000_000)]],
    ["9호 1건 + 상장 대주주", () => [nbl(300_000_000), asset(200_000_000, { marketType: "kospi", isMajorShareholder: true, selfShareRatio: 0.03 })]],
    ["9호 2건 + §168②", () => [nbl(300_000_000, { priorMajorShareholderTax: 20_000_000 }), nbl(200_000_000)]],
  ] as const)("합산 신고 · 종목별 신고: %s — 지방소득세 불변", (_n, items) => {
    for (const mode of ["aggregate", "each_item"] as const) {
      const before = calculateStockTransferTaxAggregate(items() as StockTransferInput[], mode);
      const after = raised(() => calculateStockTransferTaxAggregate(items() as StockTransferInput[], mode));
      expect(after.totalCalculatedTax).not.toBe(before.totalCalculatedTax);
      expect(after.totalLocalIncomeTax).toBe(before.totalLocalIncomeTax);
    }
  });
});
