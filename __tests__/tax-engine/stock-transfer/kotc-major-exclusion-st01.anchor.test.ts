/**
 * ST-01 anchor — K-OTC 중소·중견 과세 제외는 영 §157③ 대주주 판정을 따른다
 *
 * 설계: docs/02-design/features/stock-review-high-A.engine.design.md 2절 (A1~A21)
 * 법령: 소득세법 §94①3 나목 단서 · 시행령 §157③ — 합산 지분율 4% 또는 합산 시가총액 50억(2018~2023년은 10억) 이상이면
 *       대주주(§167의8①2호의 세율용 대주주 10억·벤처 40억과 별개).
 *
 * 손계산 (20,000주 · 양도 500,000,000 · 취득 97,500,000 · 2026-05-20 · 기본공제 2,500,000 → 과세표준 400,000,000)
 *   대주주 3억×20% + 1억×25% = 85,000,000 · 중소 비대주주 10% = 40,000,000 · 중소 외 비대주주 20% = 80,000,000
 */
import { describe, it, expect } from "vitest";
import { calculateStockTransferTax } from "@/lib/tax-engine/stock-transfer/stock-transfer-tax";
import { judgeKotcExclusionMajor } from "@/lib/tax-engine/stock-transfer/stock-classification";
import type { StockTransferInput } from "@/lib/tax-engine/stock-transfer/types/stock-transfer.types";

const EOK = 100_000_000;

function input(over: Partial<StockTransferInput> = {}): StockTransferInput {
  return {
    marketType: "unlisted",
    isMajorShareholder: false,
    selfShareRatio: 0.01,
    selfMarketCap: EOK,
    isLargestShareholderGroup: false,
    combinedShareRatio: 0,
    combinedMarketCap: 0,
    priorYearEndDate: new Date("2025-12-31"),
    isVentureCompany: false,
    isKOTCTrading: true,
    isQualifyingBlockShareholder: false,
    isHeavyRealEstateForRate: false,
    isHeavyRealEstateForValuation: false,
    isSmallMediumEnterprise: true,
    isMidsizeEnterprise: false,
    acquisitionDate: new Date("2020-01-02"),
    transferDate: new Date("2026-05-20"),
    shareCount: 20_000,
    totalIssuedShares: 1_000_000,
    acquisitionCause: "purchase",
    transferPriceMode: "actual",
    transferActualInputMode: "total",
    transferTotalPrice: 500_000_000,
    acquisitionMode: "actual",
    acquisitionActualInputMode: "total",
    acquisitionTotalPrice: 97_500_000,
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
const tax = (over: Partial<StockTransferInput> = {}) => calculateStockTransferTax(input(over)).finalTax;

const MID = { isSmallMediumEnterprise: false, isMidsizeEnterprise: true } as const;
const VENTURE = { isVentureCompany: true } as const;
const Y2023 = { transferDate: new Date("2023-06-01"), priorYearEndDate: new Date("2022-12-31") } as const;

describe("ST-01 첫 anchor", () => {
  it("A7 지분 30% — 예전 「소액주주」 값이 남아 있어도 과세 85,000,000", () => {
    const over = { selfShareRatio: 0.3, isListedSmallShareholder: true } as Partial<StockTransferInput>;
    expect(tax(over)).toBe(85_000_000);
  });
});

describe("ST-01 케이스 매트릭스", () => {
  it.each([
    ["A1 1%·1억", {}, 0],
    ["A2 1%·20억", { selfMarketCap: 20 * EOK }, 0],
    ["A3 3.99%·1억", { selfShareRatio: 0.0399 }, 0],
    ["A4 4%·1억", { selfShareRatio: 0.04 }, 85_000_000],
    ["A5 1%·49.99999999억", { selfMarketCap: 50 * EOK - 1 }, 0],
    ["A6 1%·50억", { selfMarketCap: 50 * EOK }, 85_000_000],
    ["A7 30%", { selfShareRatio: 0.3 }, 85_000_000],
    ["A8 중견 30%", { ...MID, selfShareRatio: 0.3 }, 85_000_000],
    ["A9 중견 1%·1억", MID, 0],
    ["A10 최대주주그룹 본인 2%·합산 5%", { selfShareRatio: 0.02, isLargestShareholderGroup: true, combinedShareRatio: 0.05 }, 85_000_000],
    ["A11 본인 0·합산 5%", { selfShareRatio: 0, selfMarketCap: 0, combinedShareRatio: 0.05 }, 85_000_000],
    ["A12 대기업 1%", { isSmallMediumEnterprise: false }, 80_000_000],
    ["A13 벤처 1%·45억", { ...VENTURE, selfMarketCap: 45 * EOK }, 0],
    ["A14 벤처 1%·60억", { ...VENTURE, selfMarketCap: 60 * EOK }, 85_000_000],
    ["A15 벤처 4%·1억", { ...VENTURE, selfShareRatio: 0.04 }, 85_000_000],
    ["A16 2023년 1%·9.9억", { ...Y2023, selfMarketCap: 9.9 * EOK }, 0],
    ["A17 2023년 1%·10억", { ...Y2023, selfMarketCap: 10 * EOK }, 85_000_000],
    ["A18 2024-01-02 1%·20억", { transferDate: new Date("2024-01-02"), priorYearEndDate: new Date("2023-12-31"), selfMarketCap: 20 * EOK }, 0],
    // ST-03(Q-2) — 비상장은 최대주주가 아니어도 세율 판정(§167의8①2호)에 합산한다 → 대주주 세율
    ["A19 최대주주 아님 본인 1%·합산 4.5%", { combinedShareRatio: 0.045, combinedMarketCap: EOK }, 85_000_000],
    ["A20 본인 30%·합산 0", { selfShareRatio: 0.3, combinedShareRatio: 0, combinedMarketCap: 0 }, 85_000_000],
    ["A21 본인 1%·합산 1%·50억", { combinedShareRatio: 0.01, combinedMarketCap: 50 * EOK }, 85_000_000],
  ] as [string, Partial<StockTransferInput>, number][])("%s", (_n, over, expected) => {
    expect(tax(over)).toBe(expected);
  });

  it("대차·사모펀드 가산 — 본인 3% + 대여 1%(10,000주) = 4% → 과세", () => {
    expect(tax({ selfShareRatio: 0.03 })).toBe(0);
    expect(tax({ selfShareRatio: 0.03, lentSharesCount: 10_000 })).toBe(85_000_000);
  });

  it("§94①4 라목(기타자산)은 이 과세 제외의 대상이 아니다 — 판정 echo도 없다", () => {
    const r = calculateStockTransferTax(input({ isHeavyRealEstateForRate: true }));
    expect(r.isExempt).toBe(false);
    expect(r.appliedThreshold?.kotcExclusion).toBeUndefined();
  });
});

describe("ST-01 echo — appliedThreshold.kotcExclusion", () => {
  it("과세 제외(비과세) 결과에 §157③ 판정값을 싣는다", () => {
    const r = calculateStockTransferTax(input({ selfMarketCap: 20 * EOK, combinedShareRatio: 0.012 }));
    expect(r.isExempt).toBe(true);
    expect(r.appliedThreshold?.kotcExclusion).toEqual({
      shareRatio: 0.012,
      marketCap: 20 * EOK,
      ratioThreshold: 0.04,
      capThreshold: 50 * EOK,
      isMajor: false,
    });
    // 세율용 판정(§167의8①2호 10억)은 그대로 대주주다 — 두 판정은 별개
    expect(r.appliedThreshold?.marketCap).toBe(10 * EOK);
  });

  it("과세 결과에도 싣는다", () => {
    const r = calculateStockTransferTax(input({ selfShareRatio: 0.3 }));
    expect(r.appliedThreshold?.kotcExclusion).toMatchObject({ shareRatio: 0.3, isMajor: true });
  });

  it.each([
    ["K-OTC 아님", { isKOTCTrading: false }],
    ["중소·중견 아님", { isSmallMediumEnterprise: false }],
    ["상장", { marketType: "kospi" }],
  ] as [string, Partial<StockTransferInput>][])("%s → 싣지 않는다", (_n, over) => {
    expect(calculateStockTransferTax(input(over)).appliedThreshold?.kotcExclusion).toBeUndefined();
  });

  it("술어 직접 호출 — 2023년 임계 4%·10억", () => {
    expect(judgeKotcExclusionMajor(input({ ...Y2023, selfMarketCap: 10 * EOK }))).toEqual({
      shareRatio: 0.01,
      marketCap: 10 * EOK,
      ratioThreshold: 0.04,
      capThreshold: 10 * EOK,
      isMajor: true,
    });
  });
});

/**
 * ST-12 — 나목 단서는 2018.1.1. 이후 양도분부터다(법률 제15225호 부칙 §1·§2②).
 * 중소 비대주주 10%: 400,000,000 × 10% = 40,000,000
 */
describe("ST-12 단서 시행일", () => {
  const at = (transferDate: string, priorYearEnd: string) => ({
    acquisitionDate: new Date("2010-01-04"),
    transferDate: new Date(transferDate),
    priorYearEndDate: new Date(priorYearEnd),
  });
  it("2017-12-31 양도는 과세, 2018-01-01 양도부터 과세 제외", () => {
    const before = calculateStockTransferTax(input(at("2017-12-31", "2016-12-31")));
    expect(before.isExempt).toBe(false);
    expect(before.finalTax).toBe(40_000_000);
    expect(before.appliedThreshold?.kotcExclusion).toBeUndefined();
    const after = calculateStockTransferTax(input(at("2018-01-01", "2017-12-31")));
    expect(after.exemptReason).toBe("kotc_sme_mid");
    expect(after.finalTax).toBe(0);
  });
});
