/**
 * 회원권(시설물이용권 · 법 §94①4호 나목) 양도소득세 — 엔진 anchor.
 * 계획서: docs/00-pm/stock-facility-membership.plan.md §1·§5. 기대값은 전부 손계산이다.
 */
import { describe, expect, it } from "vitest";
import { calcSecuritiesTransactionTax } from "@/lib/tax-engine/stock-transfer/securities-transaction-tax";
import { calculateStockTransferTax } from "@/lib/tax-engine/stock-transfer/stock-transfer-tax";
import { calculateStockTransferTaxAggregate } from "@/lib/tax-engine/stock-transfer/stock-transfer-tax";
import type { StockTransferInput } from "@/lib/tax-engine/stock-transfer/types/stock-transfer.types";

const d = (s: string) => new Date(s);

/** 교재: 서울CC 일반회원권. 2012.9.17. 취득(계약금액 확인 불가) → 2026.2.16. 5.2억 양도 */
function seoulCC(over: Partial<StockTransferInput> = {}): StockTransferInput {
  return {
    marketType: "other_asset",
    otherAssetKind: "facility_right",
    facilityStdPriceAtAcquisition: 270_000_000,
    facilityStdPriceAtTransfer: 390_000_000,
    isMajorShareholder: false,
    selfShareRatio: 0,
    selfMarketCap: 0,
    isLargestShareholderGroup: false,
    combinedShareRatio: 0,
    combinedMarketCap: 0,
    priorYearEndDate: d("2026-02-16"),
    isQualifyingBlockShareholder: false,
    isHeavyRealEstateForRate: false,
    isHeavyRealEstateForValuation: false,
    isSmallMediumEnterprise: false,
    isMidsizeEnterprise: false,
    isListedSmallShareholder: false,
    isVentureCompany: false,
    isKOTCTrading: false,
    acquisitionDate: d("2012-09-17"),
    transferDate: d("2026-02-16"),
    shareCount: 1,
    totalIssuedShares: 1,
    acquisitionCause: "purchase",
    transferPriceMode: "actual",
    transferActualInputMode: "total",
    transferTotalPrice: 520_000_000,
    acquisitionMode: "estimated",
    acquiredBeforeListing: false,
    tradingHaltAtTransfer: false,
    bookLost: false,
    acqFaceValueOnly: false,
    expenseMode: "estimated",
    actualExpenses: 0,
    filingType: "preliminary",
    filingDate: d("2026-04-30"),
    isElectronicFiling: false,
    filingViolation: "none",
    isFraudulent: false,
    isInternationalTransaction: false,
    realEstateGroupBasicDeductionUsed: 0,
    ...over,
  } as StockTransferInput;
}

const ACTUAL: Partial<StockTransferInput> = {
  acquisitionMode: "actual",
  expenseMode: "actual",
  acquisitionActualInputMode: "total",
  facilityStdPriceAtAcquisition: undefined,
  facilityStdPriceAtTransfer: undefined,
};

describe("C1 교재 — 환산취득가액", () => {
  const r = calculateStockTransferTax(seoulCC());
  it("합계 42,772,400원", () => {
    expect(r.acquisitionPrice).toBe(360_000_000); // 5.2억 × 2.7억 ÷ 3.9억
    expect(r.estimatedDeduction).toBe(2_700_000); // 2.7억 × 1%
    expect(r.expenses).toBe(2_700_000);
    expect(r.transferIncome).toBe(157_300_000);
    expect(r.basicDeduction).toBe(2_500_000);
    expect(r.taxBase).toBe(154_800_000);
    expect(r.finalTax).toBe(38_884_000);
    expect(r.localIncomeTax).toBe(3_888_400);
  });
  it("4호 나목 · 1호 그룹 · 시가표준액 환산으로 표시", () => {
    expect(r.taxCategory).toBe("other_asset_facility_right");
    expect(r.appliedSection94).toBe("①4나");
    expect(r.basicDeductionGroup).toBe("real_estate_and_other_asset");
    expect(r.valuationDetail).toMatchObject({
      method: "facility_standard_value",
      conversionAcqStdPerShare: 270_000_000,
      conversionTransferStd: 390_000_000,
    });
    expect(r.clause1BucketTaxBase).toBe(154_800_000);
  });
  it("주식용 안내(증권거래세·보충적 평가)가 섞이지 않는다", () => {
    expect(r.warnings).toEqual([]);
    expect(r.securitiesTransactionTax?.warning).toBeUndefined();
    expect(r.securitiesTransactionTax?.totalTax).toBe(0);
  });
  it("증권거래세 — 주주회원권은 주권이라 비상장주식 세율, 일반 회원권은 0", () => {
    const params = { isKOTCTrading: false, transferDate: new Date("2026-02-16") };
    const unlisted = calcSecuritiesTransactionTax({ ...params, marketType: "unlisted" }, 520_000_000);
    const share = calcSecuritiesTransactionTax({ ...params, marketType: "other_asset", otherAssetKind: "facility_right_share" }, 520_000_000);
    const right = calcSecuritiesTransactionTax({ ...params, marketType: "other_asset", otherAssetKind: "facility_right" }, 520_000_000);
    expect(unlisted.totalTax).toBeGreaterThan(0);
    expect(share.totalTax).toBe(unlisted.totalTax);
    expect(right.totalTax).toBe(0);
  });
});

describe("필요경비·취득가액 방식", () => {
  it("C2 실제 경비 4억 > 환산+개산 → 실제 경비만 차감(§97②2호 단서)", () => {
    const r = calculateStockTransferTax(seoulCC({ actualExpenses: 400_000_000 }));
    expect(r.swapApplied).toBe(true);
    expect(r.transferIncome).toBe(120_000_000);
  });
  it("C3 실지거래가액 — 개산공제 없음", () => {
    const r = calculateStockTransferTax(
      seoulCC({ ...ACTUAL, acquisitionTotalPrice: 300_000_000, actualExpenses: 5_000_000 }),
    );
    expect(r.estimatedDeduction).toBeUndefined();
    expect(r.transferIncome).toBe(215_000_000);
  });
  it.each(["sale_case", "appraisal"] as const)("C4 %s — 가액 + 취득 당시 시가표준액 1%%", (basis) => {
    const r = calculateStockTransferTax(
      seoulCC({ acquisitionMode: "sale_case", facilityEstimateBasis: basis, acquisitionMarketSamplePrice: 310_000_000 }),
    );
    expect(r.acquisitionPrice).toBe(310_000_000);
    expect(r.expenses).toBe(2_700_000);
    expect(r.transferIncome).toBe(207_300_000);
  });
  it("C15 시가표준액이 없으면 0으로 계산하지 않고 오류", () => {
    expect(() => calculateStockTransferTax(seoulCC({ facilityStdPriceAtTransfer: undefined }))).toThrow(/시가표준액/);
  });
});

describe("세율", () => {
  it("C6 1년 미만 보유도 기본세율", () => {
    const r = calculateStockTransferTax(seoulCC({ acquisitionDate: d("2025-10-01") }));
    expect(r.finalTax).toBe(38_884_000);
  });
  it("C9 주주회원권 — 기본세율, 대주주·9호 값이 남아 있어도 영향 없음", () => {
    const r = calculateStockTransferTax(
      seoulCC({
        ...ACTUAL,
        otherAssetKind: "facility_right_share",
        acquisitionTotalPrice: 362_700_000,
        isHeavyRealEstateForRate: true,
        nblRatioOfCorpAssets: 0.9,
      }),
    );
    expect(r.taxCategory).toBe("other_asset_facility_right");
    expect(r.finalTax).toBe(38_884_000);
  });
  it("C13 2022.2.16. 양도 — 당시 세율표", () => {
    const r = calculateStockTransferTax(seoulCC({ transferDate: d("2022-02-16"), filingDate: d("2022-04-30") }));
    expect(r.finalTax).toBe(39_424_000);
  });
  it("C7 양도차손이면 세액 0", () => {
    const r = calculateStockTransferTax(seoulCC({ ...ACTUAL, acquisitionTotalPrice: 600_000_000 }));
    expect(r.transferIncome).toBe(-80_000_000);
    expect(r.finalTax).toBe(0);
  });
  it("C8 두 건 합산 — 기본공제 1회, 누진세율은 합친 과세표준", () => {
    const r = calculateStockTransferTaxAggregate([seoulCC(), seoulCC()]);
    // 과세표준 157.3M × 2 − 2.5M = 312.1M → × 40% − 25,940,000
    expect(r.totalFinalTax).toBe(98_900_000);
  });
  it("C8 회원권 + 비상장주식 합산 — 기본공제 그룹이 갈려 각 250만", () => {
    const stock = seoulCC({
      ...ACTUAL,
      marketType: "unlisted",
      otherAssetKind: undefined,
      shareCount: 1_000,
      totalIssuedShares: 1_000_000,
      transferTotalPrice: 200_000_000,
      acquisitionTotalPrice: 100_000_000,
    });
    const r = calculateStockTransferTaxAggregate([seoulCC(), stock]);
    // 회원권 38,884,000 + 주식 (1억 − 250만) × 20% = 19,500,000
    expect(r.totalFinalTax).toBe(58_384_000);
    expect(r.items.map((i) => i.basicDeduction)).toEqual([2_500_000, 2_500_000]);
  });
  it("C7 회원권 차손은 같은 그룹의 다른 회원권 이익에서 뺀다", () => {
    const loss = seoulCC({ ...ACTUAL, transferTotalPrice: 200_000_000, acquisitionTotalPrice: 300_000_000 });
    const r = calculateStockTransferTaxAggregate([seoulCC(), loss]);
    // 157.3M − 100M − 2.5M = 54.8M → × 24% − 5,760,000
    expect(r.totalFinalTax).toBe(7_392_000);
  });
});

describe("C11 이월과세 — 증여일 2023.1.1. 전 5년, 이후 10년", () => {
  /** 2024.3.1. 배우자 증여(평가액 4.5억), 증여자 2012.9.17. 취득 */
  const gift = (over: Partial<StockTransferInput> = {}) =>
    seoulCC({
      ...ACTUAL,
      acquisitionCause: "carryover_gift",
      acquisitionDate: d("2024-03-01"),
      acquisitionTotalPrice: 450_000_000,
      donorRelation: "spouse",
      donorAcquisitionDate: d("2012-09-17"),
      donorAcquisitionMethod: "estimated",
      donorAcquisitionStdPrice: 270_000_000,
      facilityStdPriceAtTransfer: 390_000_000,
      ...over,
    });
  it("증여자 환산 — 취득가액 3.6억, 개산공제 270만", () => {
    const r = calculateStockTransferTax(gift());
    expect(r.carryoverDetail?.outcome).toBe("applied");
    expect(r.acquisitionPrice).toBe(360_000_000);
    expect(r.finalTax).toBe(38_884_000);
    expect(r.warnings.join()).not.toMatch(/보유기간/);
  });
  it("증여세 상당액을 필요경비에 더한다", () => {
    const r = calculateStockTransferTax(
      gift({ giftTaxAmount: 10_000_000, transferredAssetValue: 450_000_000, giftTaxableValue: 900_000_000 }),
    );
    expect(r.transferIncome).toBe(152_300_000);
  });
  it("증여자 감정가액·매매사례가액 — 증여자 취득 당시 시가표준액 1%", () => {
    const r = calculateStockTransferTax(
      gift({
        donorAcquisitionMethod: "sale_case",
        donorAcquisitionMarketSamplePrice: 310_000_000,
        facilityStdPriceAtTransfer: undefined,
      }),
    );
    expect(r.transferIncome).toBe(207_300_000);
  });
  it("증여자 실지거래가액", () => {
    const r = calculateStockTransferTax(
      gift({ donorAcquisitionMethod: "actual", donorAcquisitionPrice: 300_000_000, donorAcquisitionStdPrice: undefined }),
    );
    expect(r.transferIncome).toBe(220_000_000);
  });
  it("적용한 세액이 더 적으면 적용하지 않는다(②3호)", () => {
    const r = calculateStockTransferTax(gift({ acquisitionTotalPrice: 300_000_000 }));
    expect(r.carryoverDetail?.outcome).toBe("excluded");
    expect(r.transferIncome).toBe(220_000_000);
  });
  it.each([
    ["2021-02-16", "2026-02-16", "applied"], // 5년째 되는 날
    ["2021-02-15", "2026-02-16", "excluded"], // 5년 초과
    ["2023-01-01", "2026-02-16", "applied"],
  ])("증여 %s → 양도 %s: %s", (giftDay, saleDay, outcome) => {
    const r = calculateStockTransferTax(gift({ acquisitionDate: d(giftDay), transferDate: d(saleDay) }));
    expect(r.carryoverDetail?.outcome).toBe(outcome);
  });
  it("배우자 사별이면 적용하지 않는다", () => {
    expect(calculateStockTransferTax(gift({ donorDeceased: true })).carryoverDetail?.outcome).toBe("excluded");
  });
});
