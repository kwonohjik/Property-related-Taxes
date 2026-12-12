/**
 * 집행기준 97-163-9 · 소득세법 시행령 §163①5호 — 분할로 취득한 주식의 1주당 취득원가 (엔진 anchor)
 * 계획서: docs/00-pm/stock-acq-cost-97-163.plan.md §2
 *
 * 집행기준 사례: 130억 × 3,000,000/5,000,000 ÷ 1,000,000주 = 7,800원 (곱 3.9e16 > 2^53 — safeMultiplyThenDivide)
 * 끝수 처리의 법령 근거는 확인 필요(Q-9) — 나누어떨어지는 사례만 anchor로 고정한다.
 *
 *   SA-1  leaf: 집행기준 사례 7,800 / 감소분 취득비용 7,800,000,000
 *   SA-2  leaf: 의제배당 가산·금전 등 차감 (+1,200,000,000 / −300,000,000 → 8,700)
 *   SA-3  leaf: 소멸분할(감소 = 보유) · 빈칸(undefined) = 0
 *   SA-4  leaf: 차단 — 필수 누락 · 감소 > 보유 · 총금액 < 0 · 비정수 · 엔진 방어(throw)
 *   SA-5  leaf: 곱 오버플로 — BigInt 정확값과 일치
 *   SA-6  단건: 전량 양도 취득가액 7,800,000,000 · echo · appliedRules
 *   SA-7  단건: 부분 양도 400,000주 → 3,120,000,000 (1주당 × 양도 주식수)
 *   SA-8  단건: 합계 입력 모드여도 산출값이 정본(acquisitionTotalPrice 무시)
 *   SA-9  단건 inert: 취득원인 매매 · 환산/매매사례 모드 — 입력이 남아도 무시
 *   SA-10 lot: 7,800 (개별법) · echo(lotId·lotIndex) · lot 주식수 > 교부주식수 throw · 잔량 lot(≤ 교부) 허용 · 다른 원인 lot inert
 *   SA-11 lot: 일반 매수 lot과 혼합 — 분할 lot만 치환 · echo lotIndex = 입력 순번
 *   SA-12 lot: 실가 모드 게이트 — 환산·매매사례 모드에 남은 lot splitAcquisition은 inert(잘못된 값이어도 던지지 않음)
 *   SA-13 K-OTC 비과세 결과에도 분할 취득 echo(단건 splitAcquisitionDetail · lot lotSplitAcquisitionDetails)
 */
import { describe, it, expect } from "vitest";
import {
  buildSplitAcquisitionDetail,
  resolveSplitAcquisition,
  splitAcquisitionInputIssue,
  trySplitAcquisitionPerShare,
} from "@/lib/tax-engine/stock-transfer/stock-split-acquisition";
import { calculateStockTransferTax } from "@/lib/tax-engine/stock-transfer/stock-transfer-tax";
import { STOCK } from "@/lib/tax-engine/legal-codes/stock";
import type { StockTransferInput, AcquisitionLot } from "@/lib/tax-engine/stock-transfer/types/stock-transfer.types";
import type { SplitAcquisitionInput } from "@/lib/tax-engine/stock-transfer/types/stock-split-acquisition.types";
import { SYNTH_SINGLE_TRANSFER_ID } from "@/lib/stores/calc-wizard-stock-types";

/** 집행기준 97-163-9 사례 */
const SPLIT: SplitAcquisitionInput = {
  preSplitTotalCost: 13_000_000_000,
  preSplitShares: 5_000_000,
  reducedShares: 3_000_000,
  deliveredShares: 1_000_000,
};

function baseInput(overrides: Partial<StockTransferInput> = {}): StockTransferInput {
  return {
    marketType: "unlisted",
    isMajorShareholder: true,
    selfShareRatio: 0.6,
    selfMarketCap: 2_000_000_000,
    isLargestShareholderGroup: false,
    combinedShareRatio: 0,
    combinedMarketCap: 0,
    priorYearEndDate: new Date("2024-12-31"),
    isSmallMediumEnterprise: true,
    isMidsizeEnterprise: false,
    isVentureCompany: false,
    isKOTCTrading: false,
    isListedSmallShareholder: false,
    isQualifyingBlockShareholder: false,
    isHeavyRealEstateForRate: false,
    isHeavyRealEstateForValuation: false,
    acquisitionDate: new Date("2002-01-01"),
    transferDate: new Date("2025-07-01"),
    shareCount: 1_000_000,
    totalIssuedShares: 10_000_000,
    acquisitionCause: "merger_split",
    preMergerAcquisitionDate: new Date("2000-01-01"),
    transferPriceMode: "actual",
    transferActualInputMode: "per_share",
    perShareTransferPrice: 20_000,
    acquisitionMode: "actual",
    acquiredBeforeListing: false,
    tradingHaltAtTransfer: false,
    bookLost: false,
    expenseMode: "estimated",
    filingType: "preliminary",
    filingDate: new Date("2025-08-31"),
    isElectronicFiling: false,
    filingViolation: "none",
    isFraudulent: false,
    isInternationalTransaction: false,
    realEstateGroupBasicDeductionUsed: 0,
    ...overrides,
  };
}

const lotOf = (o: Partial<AcquisitionLot> = {}): AcquisitionLot => ({
  id: "a",
  acquisitionDate: new Date("2002-01-01"),
  shareCount: 1_000_000,
  perShareAcquisitionPrice: 1,
  acquisitionCause: "merger_split",
  preMergerAcquisitionDate: new Date("2000-01-01"),
  splitAcquisition: SPLIT,
  ...o,
});

function runLots(lots: AcquisitionLot[], sells: Array<{ lotId: string; n: number }>, overrides: Partial<StockTransferInput> = {}) {
  const total = sells.reduce((s, x) => s + x.n, 0);
  return calculateStockTransferTax(
    baseInput({
      shareCount: total,
      acquisitionLots: lots,
      transferLots: [{ id: SYNTH_SINGLE_TRANSFER_ID, transferDate: new Date("2025-07-01"), shareCount: total, perShareTransferPrice: 20_000 }],
      costAllocationMethod: "specific",
      specificMatchings: sells.map((s) => ({ transferLotId: SYNTH_SINGLE_TRANSFER_ID, acquisitionLotId: s.lotId, shareCount: s.n })),
      ...overrides,
    }),
  );
}

describe("분할 취득 1주당 취득원가 — leaf (영 §163①5호)", () => {
  it("SA-1: 집행기준 사례 130억 × 3,000,000/5,000,000 ÷ 1,000,000주 = 7,800원", () => {
    const r = resolveSplitAcquisition(SPLIT);
    expect(r.reducedPartCost).toBe(7_800_000_000);
    expect(r.totalCost).toBe(7_800_000_000);
    expect(r.perShareCost).toBe(7_800);
    expect(r.hasRemainder).toBe(false);
    expect(r.appliedRules).toEqual([
      STOCK.ENFORCEMENT_DECREE_163_1_5_SPLIT,
      STOCK.SECTION_17_2_6_SPLIT_DEEMED_DIVIDEND,
      STOCK.EXEC_STANDARD_97_163_9,
    ]);
  });

  it("SA-2: 의제배당 가산 · 금전 등 차감 — (7,800,000,000 + 1,200,000,000 − 300,000,000) ÷ 1,000,000 = 8,700", () => {
    const r = resolveSplitAcquisition({ ...SPLIT, deemedDividendAmount: 1_200_000_000, cashReceived: 300_000_000 });
    expect(r.totalCost).toBe(8_700_000_000);
    expect(r.perShareCost).toBe(8_700);
    expect(resolveSplitAcquisition({ ...SPLIT, deemedDividendAmount: 1_200_000_000 }).perShareCost).toBe(9_000);
    expect(resolveSplitAcquisition({ ...SPLIT, cashReceived: 300_000_000 }).perShareCost).toBe(7_500);
  });

  it("SA-3: 소멸분할(감소 = 보유) 전액 · 가산·차감 칸 undefined = 0", () => {
    const r = resolveSplitAcquisition({ preSplitTotalCost: 13_000_000_000, preSplitShares: 5_000_000, reducedShares: 5_000_000, deliveredShares: 2_000_000 });
    expect(r.reducedPartCost).toBe(13_000_000_000);
    expect(r.perShareCost).toBe(6_500);
    expect(buildSplitAcquisitionDetail(SPLIT, "x").input.deemedDividendAmount).toBe(0);
    expect(buildSplitAcquisitionDetail(SPLIT, "x").lotId).toBe("x");
  });

  it("SA-4: 차단 — 필수 누락 · 감소 > 보유 · 총금액 < 0 · 비정수 · 엔진 방어", () => {
    expect(splitAcquisitionInputIssue({ ...SPLIT, preSplitTotalCost: undefined })?.code).toBe("pre_split_total_cost");
    expect(splitAcquisitionInputIssue({ ...SPLIT, preSplitShares: undefined })?.code).toBe("pre_split_shares");
    expect(splitAcquisitionInputIssue({ ...SPLIT, reducedShares: undefined })?.code).toBe("reduced_shares");
    expect(splitAcquisitionInputIssue({ ...SPLIT, deliveredShares: undefined })?.code).toBe("delivered_shares");
    expect(splitAcquisitionInputIssue({ ...SPLIT, deliveredShares: 0 })?.code).toBe("delivered_shares");
    expect(splitAcquisitionInputIssue({ ...SPLIT, reducedShares: 5_000_001 })?.code).toBe("reduced_over_pre_split");
    expect(splitAcquisitionInputIssue({ ...SPLIT, reducedShares: 5_000_000 })).toBeNull(); // 경계 = 허용
    expect(splitAcquisitionInputIssue({ ...SPLIT, cashReceived: 7_800_000_001 })?.code).toBe("negative_total_cost");
    expect(splitAcquisitionInputIssue({ ...SPLIT, cashReceived: 7_800_000_000 })).toBeNull(); // 총금액 0 = 허용
    expect(splitAcquisitionInputIssue({ ...SPLIT, deemedDividendAmount: -1 })?.code).toBe("deemed_dividend_amount");
    expect(splitAcquisitionInputIssue({ ...SPLIT, preSplitShares: 1.5 })?.code).toBe("pre_split_shares");
    expect(trySplitAcquisitionPerShare({ ...SPLIT, reducedShares: undefined })).toBeUndefined();
    expect(trySplitAcquisitionPerShare(SPLIT)).toBe(7_800);
    expect(() => resolveSplitAcquisition({ ...SPLIT, cashReceived: 9_000_000_000 })).toThrow(/음수/);
  });

  it("SA-5: 곱 3.9e16 > 2^53 — BigInt 정확값과 일치(직접 곱셈이면 어긋나는 입력 포함)", () => {
    expect(13_000_000_000 * 3_000_000).toBeGreaterThan(Number.MAX_SAFE_INTEGER);
    for (const [c, b, d] of [
      [13_000_000_000, 5_000_000, 3_000_000],
      [9_007_199_254_740_991, 9_999_999, 7_777_777],
      [8_999_999_999_999_999, 3, 2],
    ] as const) {
      const r = resolveSplitAcquisition({ preSplitTotalCost: c, preSplitShares: b, reducedShares: d, deliveredShares: 1 });
      expect(r.reducedPartCost).toBe(Number((BigInt(c) * BigInt(d)) / BigInt(b)));
    }
  });
});

describe("분할 취득 — 단건 통합", () => {
  it("SA-6: 전량 양도 — 취득가액 7,800 × 1,000,000 = 7,800,000,000 · echo · appliedRules", () => {
    const r = calculateStockTransferTax(baseInput({ splitAcquisition: SPLIT, perShareAcquisitionPrice: 1 }));
    expect(r.acquisitionPrice).toBe(7_800_000_000);
    expect(r.splitAcquisitionDetail?.perShareCost).toBe(7_800);
    expect(r.splitAcquisitionDetail?.reducedPartCost).toBe(7_800_000_000);
    expect(r.splitAcquisitionDetail?.input.cashReceived).toBe(0);
    expect(r.appliedRules).toContain("§163①5호분할취득원가");
    expect(r.lotSplitAcquisitionDetails).toBeUndefined();
  });

  it("SA-7: 부분 양도 400,000주 — 1주당 7,800 × 400,000 = 3,120,000,000", () => {
    const r = calculateStockTransferTax(baseInput({ shareCount: 400_000, splitAcquisition: SPLIT, perShareAcquisitionPrice: 1 }));
    expect(r.acquisitionPrice).toBe(3_120_000_000);
  });

  it("SA-8: 합계 입력 모드여도 산출값이 정본 — acquisitionTotalPrice 무시", () => {
    const r = calculateStockTransferTax(
      baseInput({ splitAcquisition: SPLIT, acquisitionActualInputMode: "total", acquisitionTotalPrice: 999 }),
    );
    expect(r.acquisitionPrice).toBe(7_800_000_000);
  });

  it("SA-9: inert — 취득원인 매매 · 환산 · 매매사례 모드에서는 입력이 남아도 무시", () => {
    const plain = calculateStockTransferTax(
      baseInput({ acquisitionCause: "purchase", splitAcquisition: SPLIT, perShareAcquisitionPrice: 5_000 }),
    );
    expect(plain.acquisitionPrice).toBe(5_000_000_000);
    expect(plain.splitAcquisitionDetail).toBeUndefined();
    expect(plain.appliedRules).not.toContain("§163①5호분할취득원가");

    const saleCase = calculateStockTransferTax(
      baseInput({ acquisitionMode: "sale_case", splitAcquisition: SPLIT, perShareAcquisitionPrice: 4_000 }),
    );
    expect(saleCase.splitAcquisitionDetail).toBeUndefined();
    expect(saleCase.acquisitionPrice).toBe(4_000_000_000);
    // 환산 모드도 echo 없음 — 입력이 잘못이어도 던지지 않는다(inert)
    const bad = { ...SPLIT, reducedShares: 9_999_999 };
    expect(() => calculateStockTransferTax(baseInput({ acquisitionCause: "purchase", splitAcquisition: bad, perShareAcquisitionPrice: 1 }))).not.toThrow();
  });
});

describe("분할 취득 — lot 통합 (prepareSplitLots 맨 앞)", () => {
  it("SA-10: 개별법 1,000,000주 전량 — 취득가액 7,800,000,000 · lot echo · 규칙 배지", () => {
    const r = runLots([lotOf()], [{ lotId: "a", n: 1_000_000 }]);
    expect(r.acquisitionPrice).toBe(7_800_000_000);
    expect(r.lotSplitAcquisitionDetails).toHaveLength(1);
    expect(r.lotSplitAcquisitionDetails?.[0]).toMatchObject({ lotId: "a", lotIndex: 0, perShareCost: 7_800, totalCost: 7_800_000_000 });
    expect(r.appliedRules).toContain("§163①5호분할취득원가");
    expect(r.splitAcquisitionDetail).toBeUndefined();
  });

  it("SA-10b: 부분 양도 400,000주 — 3,120,000,000", () => {
    expect(runLots([lotOf()], [{ lotId: "a", n: 400_000 }]).acquisitionPrice).toBe(3_120_000_000);
  });

  it("SA-10c: lot 주식수 > 교부주식수 → throw (자동 보정 없음) · 경계 = 교부주식수는 허용", () => {
    expect(() => runLots([lotOf({ shareCount: 1_000_001 })], [{ lotId: "a", n: 1_000_001 }])).toThrow(/교부받은 주식수/);
    expect(runLots([lotOf({ shareCount: 1_000_000 })], [{ lotId: "a", n: 1_000_000 }]).acquisitionPrice).toBe(7_800_000_000);
  });

  it("SA-10e: 잔량 lot — 교부 1,000,000주 중 lot 400,000주(일부 양도 후 남음) → 1주당은 교부 전체 기준 7,800 · 취득가액 7,800 × 400,000", () => {
    const r = runLots([lotOf({ shareCount: 400_000 })], [{ lotId: "a", n: 400_000 }]);
    expect(r.acquisitionPrice).toBe(3_120_000_000);
    expect(r.lotSplitAcquisitionDetails?.[0]).toMatchObject({ lotId: "a", perShareCost: 7_800, totalCost: 7_800_000_000 });
  });

  it("SA-10d: 다른 원인 lot에 남은 splitAcquisition은 inert", () => {
    const r = runLots([lotOf({ acquisitionCause: "purchase", perShareAcquisitionPrice: 5_000 })], [{ lotId: "a", n: 1_000_000 }]);
    expect(r.acquisitionPrice).toBe(5_000_000_000);
    expect(r.lotSplitAcquisitionDetails).toBeUndefined();
  });

  it("SA-11: 일반 매수 lot과 혼합 — 분할 lot만 7,800으로 치환", () => {
    const plain: AcquisitionLot = {
      id: "p",
      acquisitionDate: new Date("2010-01-01"),
      shareCount: 100_000,
      perShareAcquisitionPrice: 10_000,
      acquisitionCause: "purchase",
    };
    const r = runLots([lotOf(), plain], [
      { lotId: "a", n: 1_000_000 },
      { lotId: "p", n: 100_000 },
    ]);
    expect(r.acquisitionPrice).toBe(7_800_000_000 + 1_000_000_000);
    expect(r.lotSplitAcquisitionDetails).toHaveLength(1);
  });

  it("SA-11b: 두 번째 lot만 분할 취득 — echo lotIndex = 1 (입력 순번)", () => {
    const plain: AcquisitionLot = {
      id: "p",
      acquisitionDate: new Date("2010-01-01"),
      shareCount: 100_000,
      perShareAcquisitionPrice: 10_000,
      acquisitionCause: "purchase",
    };
    const r = runLots([plain, lotOf()], [
      { lotId: "p", n: 100_000 },
      { lotId: "a", n: 1_000_000 },
    ]);
    expect(r.lotSplitAcquisitionDetails).toHaveLength(1);
    expect(r.lotSplitAcquisitionDetails?.[0]).toMatchObject({ lotId: "a", lotIndex: 1 });
  });

  it("SA-12: 실가 아닌 모드(sale_case·estimated)에 남은 lot splitAcquisition은 inert — 잘못된 값이어도 던지지 않고 lot 단가 그대로", () => {
    const bad = { ...SPLIT, reducedShares: 9_999_999 };
    for (const mode of ["sale_case", "estimated"] as const) {
      const r = runLots([lotOf({ splitAcquisition: bad, perShareAcquisitionPrice: 5_000 })], [{ lotId: "a", n: 1_000_000 }], { acquisitionMode: mode });
      expect(r.lotSplitAcquisitionDetails).toBeUndefined();
      expect(r.appliedRules).not.toContain("§163①5호분할취득원가");
      expect(r.acquisitionPrice).toBe(5_000_000_000);
    }
    // 대조 — 실가 모드는 같은 잘못된 값에서 막는다
    expect(() => runLots([lotOf({ splitAcquisition: bad })], [{ lotId: "a", n: 1_000_000 }])).toThrow();
  });
});

describe("분할 취득 — K-OTC 비과세 결과 echo", () => {
  const kotc: Partial<StockTransferInput> = {
    isKOTCTrading: true,
    isVentureCompany: true,
    isMajorShareholder: false,
    selfShareRatio: 0,
    selfMarketCap: 0,
    combinedShareRatio: 0,
    combinedMarketCap: 0,
  };

  it("SA-13a: 단건 — 비과세여도 splitAcquisitionDetail echo + 규칙 배지(취득가액 7,800,000,000)", () => {
    const r = calculateStockTransferTax(baseInput({ ...kotc, splitAcquisition: SPLIT, perShareAcquisitionPrice: 1 }));
    expect(r.isExempt).toBe(true);
    expect(r.finalTax).toBe(0);
    expect(r.acquisitionPrice).toBe(7_800_000_000);
    expect(r.splitAcquisitionDetail?.perShareCost).toBe(7_800);
    expect(r.appliedRules).toContain("§163①5호분할취득원가");
  });

  it("SA-13b: lot — 비과세여도 lotSplitAcquisitionDetails echo(lotId·lotIndex) + 규칙 배지", () => {
    const r = runLots([lotOf({ shareCount: 400_000 })], [{ lotId: "a", n: 400_000 }], kotc);
    expect(r.isExempt).toBe(true);
    expect(r.lotSplitAcquisitionDetails).toHaveLength(1);
    expect(r.lotSplitAcquisitionDetails?.[0]).toMatchObject({ lotId: "a", lotIndex: 0, perShareCost: 7_800 });
    expect(r.splitAcquisitionDetail).toBeUndefined();
    expect(r.appliedRules).toContain("§163①5호분할취득원가");
  });

  it("SA-13c: 비과세 + 다른 원인(매매) — echo 없음(inert)", () => {
    const r = calculateStockTransferTax(baseInput({ ...kotc, acquisitionCause: "purchase", splitAcquisition: SPLIT, perShareAcquisitionPrice: 5_000 }));
    expect(r.isExempt).toBe(true);
    expect(r.splitAcquisitionDetail).toBeUndefined();
    expect(r.appliedRules).not.toContain("§163①5호분할취득원가");
  });
});
