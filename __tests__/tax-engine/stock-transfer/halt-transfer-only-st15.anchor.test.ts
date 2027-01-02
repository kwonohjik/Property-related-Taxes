/**
 * ST-15 anchor — 양도일만 거래정지·관리종목이면 취득 당시는 1개월 종가평균 그대로다
 *
 * 설계: docs/02-design/features/stock-review-high-A.engine.design.md 5절 (C0~C8)
 * 법령: 소득세법 §99①3 「양도일ㆍ취득일 이전 1개월」 · 시행령 §165③·⑤ — 요건 해당 여부를 두 시점에 따로 본다.
 *
 * 손계산 (코스닥 대주주 10,000주 · 양도 300,000,000 · 양도일 평균 25,000 · 취득일 평균 10,000 ·
 *   보충평가 양도 20,000·20,000 / 취득 2,000·2,000 · 개산공제 = 분자 × 10,000주 × 1% · 기본공제 2,500,000 · 세율 20%)
 *   C0 정지 없음       10,000/25,000 → 120,000,000 → (300−120−1−2.5)백만 × 20% = 35,300,000
 *   C1 취득일만         2,000/25,000 →  24,000,000 → 54,660,000
 *   C2 양·취 모두       2,000/20,000 →  30,000,000 → 53,460,000
 *   C3 양도일만        10,000/20,000 → 150,000,000 → 29,300,000
 *   C4 양도측 10,000·30,000: (3×10,000+2×30,000)/5 = 18,000 < 80% 하한 24,000 → 125,000,000 → 34,300,000
 *   C5 양도측 순자산 단독 30,000 → 100,000,000 → 39,300,000
 */
import { describe, it, expect } from "vitest";
import { calculateStockTransferTax } from "@/lib/tax-engine/stock-transfer/stock-transfer-tax";
import type { StockTransferInput } from "@/lib/tax-engine/stock-transfer/types/stock-transfer.types";

function input(over: Partial<StockTransferInput> = {}): StockTransferInput {
  return {
    marketType: "kosdaq",
    isMajorShareholder: true,
    selfShareRatio: 0.03,
    selfMarketCap: 6_000_000_000,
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
    acquisitionDate: new Date("2020-01-02"),
    transferDate: new Date("2026-06-01"),
    shareCount: 10_000,
    totalIssuedShares: 1_000_000,
    acquisitionCause: "purchase",
    transferPriceMode: "actual",
    transferActualInputMode: "total",
    transferTotalPrice: 300_000_000,
    acquisitionMode: "estimated",
    transferDatePriceAvg1Month: 25_000,
    acquisitionDatePriceAvg1Month: 10_000,
    transferYearNetIncomePerShare: 20_000,
    transferYearNetAssetPerShare: 20_000,
    acquisitionYearNetIncomePerShare: 2_000,
    acquisitionYearNetAssetPerShare: 2_000,
    acquiredBeforeListing: false,
    tradingHaltAtTransfer: false,
    expenseMode: "estimated",
    filingType: "preliminary",
    filingViolation: "none",
    isFraudulent: false,
    isInternationalTransaction: false,
    isElectronicFiling: false,
    realEstateGroupBasicDeductionUsed: 0,
    ...over,
  } as StockTransferInput;
}
const run = (over: Partial<StockTransferInput> = {}) => calculateStockTransferTax(input(over));
const ONLY = { tradingHaltAtTransfer: true, tradingHaltTransferOnly: true } as Partial<StockTransferInput>;

describe("ST-15 첫 anchor", () => {
  it("C3 양도일만 거래정지 → 취득 1개월 평균이 분자 · 산출세액 29,300,000", () => {
    const r = run(ONLY);
    expect(r.acquisitionPrice).toBe(150_000_000);
    expect(r.estimatedDeduction).toBe(1_000_000);
    expect(r.calculatedTax).toBe(29_300_000);
  });
});

describe("ST-15 양도측 보충평가 변형", () => {
  it("C4 80% 하한 24,000", () => {
    const r = run({ ...ONLY, transferYearNetIncomePerShare: 10_000, transferYearNetAssetPerShare: 30_000 });
    expect(r.acquisitionPrice).toBe(125_000_000);
    expect(r.calculatedTax).toBe(34_300_000);
    expect(r.valuationDetail?.netAssetFloorApplied).toBe(true);
    expect(r.appliedRules).toContain("80%하한");
  });

  it("C5 순자산 단독 30,000", () => {
    const r = run({
      ...ONLY,
      transferYearNetIncomePerShare: undefined,
      transferYearNetAssetPerShare: 30_000,
      netAssetOnlyReason: "stock_holding_company",
    });
    expect(r.acquisitionPrice).toBe(100_000_000);
    expect(r.calculatedTax).toBe(39_300_000);
    expect(r.valuationDetail?.netAssetOnlyReason).toBe("stock_holding_company");
  });

  it("echo — 방식·분자·분모", () => {
    const r = run(ONLY);
    expect(r.valuationDetail).toMatchObject({
      method: "halt_transfer_conversion",
      conversionAcqStdPerShare: 10_000,
      conversionTransferStd: 20_000,
      acquisitionStdPriceTotal: 100_000_000,
      niPerShare: 20_000,
      naPerShare: 20_000,
      weightedAvgPerShare: 20_000,
    });
    expect(r.appliedRules).toContain("거래정지우회");
  });

  it("취득 당시 장부분실 액면가는 이 경로에서 읽지 않는다", () => {
    const r = run({ ...ONLY, acqFaceValueOnly: true, acqFaceValuePerShare: 500 });
    expect(r.acquisitionPrice).toBe(150_000_000);
  });

  it("취득일 평균이 없으면 취득가액 0 + 경고 (자동 대체 없음)", () => {
    const r = run({ ...ONLY, acquisitionDatePriceAvg1Month: undefined });
    expect(r.acquisitionPrice).toBe(0);
    expect(r.estimatedDeduction ?? 0).toBe(0);
    expect(r.warnings.some((w) => w.includes("취득일 이전 1개월 종가평균"))).toBe(true);
  });

  it("분자 = 분모면 §165⑨ 확인 필요 경고만 낸다(보정하지 않음)", () => {
    const r = run({ ...ONLY, acquisitionDatePriceAvg1Month: 20_000 });
    expect(r.acquisitionPrice).toBe(300_000_000);
    expect(r.warnings.some((w) => w.includes("§165⑨") && w.includes("확인 필요"))).toBe(true);
  });
});

describe("ST-15 종전 의미가 바뀌지 않는다", () => {
  it("C0 정지 없음 35,300,000", () => {
    expect(run().calculatedTax).toBe(35_300_000);
  });
  it("C1 취득일만 54,660,000", () => {
    expect(run({ tradingHaltAtAcquisition: true }).calculatedTax).toBe(54_660_000);
  });
  it.each([
    ["C2 키 없음", {}],
    ["C8 tradingHaltTransferOnly false", { tradingHaltTransferOnly: false }],
  ] as [string, Partial<StockTransferInput>][])("%s — tradingHaltAtTransfer=true는 양·취 모두 53,460,000", (_n, over) => {
    const r = run({ tradingHaltAtTransfer: true, ...over });
    expect(r.acquisitionPrice).toBe(30_000_000);
    expect(r.calculatedTax).toBe(53_460_000);
  });
  it("AtTransfer 없이 TransferOnly만 오면 아무 것도 바꾸지 않는다", () => {
    expect(run({ tradingHaltTransferOnly: true }).calculatedTax).toBe(35_300_000);
  });
});

describe("ST-15 비과세 참고 취득가액", () => {
  const NON_MAJOR = { isMajorShareholder: false, selfShareRatio: 0.001, selfMarketCap: 100_000_000 } as const;
  it("장내 비대주주도 같은 분자·분모로 표시한다", () => {
    const r = run({ ...ONLY, ...NON_MAJOR });
    expect(r.isExempt).toBe(true);
    expect(r.acquisitionPrice).toBe(150_000_000);
    expect(r.valuationDetail?.method).toBe("halt_transfer_conversion");
  });
});
