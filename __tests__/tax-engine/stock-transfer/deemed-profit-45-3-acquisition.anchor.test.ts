/**
 * 상증법 §45의3~§45의5 증여의제이익의 취득가액 가산 — 소득세법 시행령 §163⑩1호 anchor.
 *
 * 교재 계산사례: 일감몰아주기 증여의제이익 3억 · 수혜법인 발행주식 100만 주 중 20만 주 보유 → 10만 주 양도
 *   양도차익 = 양도대가 − [취득가액 + 3억 × 10만주/20만주] → 가산액 150,000,000
 */
import { describe, it, expect } from "vitest";

import { calculateStockTransferTax } from "@/lib/tax-engine/stock-transfer/stock-transfer-tax";
import { deemedProfit453Issue } from "@/lib/tax-engine/stock-transfer/stock-deemed-profit-45-3";
import type { StockTransferInput } from "@/lib/tax-engine/stock-transfer/types/stock-transfer.types";

/** 비상장 단건 · 10만 주 양도 · 취득가액 합계 1,000,000,000 · 양도가액 합계 3,000,000,000 */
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
    isHeavyRealEstateForRate: false,
    isHeavyRealEstateForValuation: false,
    isSmallMediumEnterprise: false,
    isMidsizeEnterprise: false,
    isListedSmallShareholder: false,
    isVentureCompany: false,
    isKOTCTrading: false,
    acquisitionDate: new Date("2020-01-02"),
    transferDate: new Date("2026-06-01"),
    shareCount: 100_000,
    totalIssuedShares: 1_000_000,
    acquisitionCause: "purchase",
    transferPriceMode: "actual",
    transferActualInputMode: "total",
    transferTotalPrice: 3_000_000_000,
    acquisitionMode: "actual",
    acquisitionActualInputMode: "total",
    acquisitionTotalPrice: 1_000_000_000,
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
  } as StockTransferInput;
}

const TEXTBOOK = { deemedProfit453: 300_000_000, deemedProfit453HeldShares: 200_000 };

describe("§163⑩1호 — 증여의제이익 중 양도분을 취득가액에 더한다", () => {
  it("[DP453-0] 입력이 없으면 종전 그대로다", () => {
    const r = calculateStockTransferTax(base());
    expect(r.acquisitionPrice).toBe(1_000_000_000);
    expect(r.deemedProfit453Addition).toBeUndefined();
    expect(r.appliedRules).not.toContain("§163⑩1호증여의제이익가산");
  });

  it("[DP453-1] 교재 — 3억 × 10만주 ÷ 20만주 = 150,000,000 가산 → 취득가액 1,150,000,000", () => {
    const plain = calculateStockTransferTax(base());
    const r = calculateStockTransferTax(base(TEXTBOOK));
    expect(r.deemedProfit453Addition).toEqual({ deemedProfit: 300_000_000, heldShares: 200_000, soldShares: 100_000, addition: 150_000_000 });
    expect(r.acquisitionPrice).toBe(1_150_000_000);
    expect(r.transferIncome).toBe(plain.transferIncome - 150_000_000);
    expect(r.appliedRules).toContain("§163⑩1호증여의제이익가산");
  });

  it("[DP453-2] 1주당 단가 입력도 같은 가산 — 주당 10,000 × 10만주 + 150,000,000", () => {
    const r = calculateStockTransferTax(base({ acquisitionActualInputMode: "per_share", acquisitionTotalPrice: undefined, perShareAcquisitionPrice: 10_000, ...TEXTBOOK }));
    expect(r.acquisitionPrice).toBe(1_150_000_000);
  });

  it("[DP453-3] 원 미만은 절사 — 100 × 1 ÷ 3 = 33", () => {
    const r = calculateStockTransferTax(base({ shareCount: 1, acquisitionTotalPrice: 10_000, transferTotalPrice: 30_000, deemedProfit453: 100, deemedProfit453HeldShares: 3 }));
    expect(r.deemedProfit453Addition?.addition).toBe(33);
    expect(r.acquisitionPrice).toBe(10_033);
  });

  it("[DP453-4] 전량 양도(양도 = 보유)면 증여의제이익 전액", () => {
    const r = calculateStockTransferTax(base({ deemedProfit453: 300_000_000, deemedProfit453HeldShares: 100_000 }));
    expect(r.deemedProfit453Addition?.addition).toBe(300_000_000);
  });
});

describe("§163⑩1호 — 범위 밖·값 오류는 막는다 (조용히 무시하지 않는다)", () => {
  it("[DP453-E1] 양도 주식수 > 보유 주식수 → 오류", () => {
    expect(() => calculateStockTransferTax(base({ deemedProfit453: 300_000_000, deemedProfit453HeldShares: 99_999 }))).toThrow(/보유 주식수보다 많습니다/);
  });

  it("[DP453-E2] 한 칸만 입력 → 오류", () => {
    expect(() => calculateStockTransferTax(base({ deemedProfit453: 300_000_000 }))).toThrow(/보유 주식수를 입력하세요/);
    expect(() => calculateStockTransferTax(base({ deemedProfit453HeldShares: 200_000 }))).toThrow(/증여의제이익을 입력하세요/);
  });

  it("[DP453-E3] 환산취득가액 · 상속 취득 · 일자별 다건 → 범위 밖", () => {
    const f = { acquisitionMode: "actual" as const, acquisitionCause: "purchase" as const, hasLots: false, isPreDeemedPurchase: false };
    expect(deemedProfit453Issue({ ...f, acquisitionMode: "estimated", shareCount: 1, deemedProfit: 1, heldShares: 1 })?.message).toMatch(/실지거래가액/);
    expect(deemedProfit453Issue({ ...f, acquisitionCause: "inheritance", shareCount: 1, deemedProfit: 1, heldShares: 1 })?.message).toMatch(/매매로 취득한/);
    expect(deemedProfit453Issue({ ...f, acquisitionActualInputMode: "lots", shareCount: 1, deemedProfit: 1, heldShares: 1 })?.message).toMatch(/일자별 다건/);
    expect(deemedProfit453Issue({ ...f, hasLots: true, shareCount: 1, deemedProfit: 1, heldShares: 1 })?.message).toMatch(/일자별 다건/);
    expect(() => calculateStockTransferTax(base({ acquisitionCause: "inheritance", ...TEXTBOOK }))).toThrow(/매매로 취득한/);
  });

  it("[DP453-E4] 의제취득일 전 매수 → 범위 밖 (PR #3902 리뷰 실측: 영 §176의2④ ② 재산정이 가산분을 버렸다)", () => {
    // 1980-05-01 · 1주 10,000 × 10,000주 · 2023-06-01 양도 1주 230,000 — 종전에는 echo 300,000,000인데 취득가액 129,235,880 그대로
    const pre = base({
      acquisitionDate: new Date("1980-05-01"),
      transferDate: new Date("2023-06-01"),
      filingDate: new Date("2023-08-31"),
      shareCount: 10_000,
      acquisitionActualInputMode: "per_share",
      acquisitionTotalPrice: undefined,
      perShareAcquisitionPrice: 10_000,
      transferActualInputMode: "per_share",
      transferTotalPrice: undefined,
      perShareTransferPrice: 230_000,
    });
    expect(() => calculateStockTransferTax({ ...pre, deemedProfit453: 300_000_000, deemedProfit453HeldShares: 10_000 })).toThrow(/의제취득일 전에 매수한/);
    expect(deemedProfit453Issue({ acquisitionMode: "actual", acquisitionCause: "purchase", hasLots: false, isPreDeemedPurchase: true, shareCount: 1, deemedProfit: 1, heldShares: 1 })?.message).toMatch(/의제취득일 전/);
  });
});
