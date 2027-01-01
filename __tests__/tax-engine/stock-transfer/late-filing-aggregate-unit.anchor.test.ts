/**
 * 주식 리뷰 ST-57 — 다종목(신고 1건)의 기한 후 신고 감면.
 *
 * H1 양도 2026-02-20(예정기한 2026-08-31) · H2 양도 2026-07-10(예정기한 2027-03-02), 각 차익 2억.
 * 합산 산출세액 = 3억 × 20% + 97,500,000 × 25% = 84,375,000 → 무신고 20% = 16,875,000.
 *
 * 감면율이 갈리면 가장 낮은 감면율 + 확인 필요(Q-A 기본값).
 */
import { describe, it, expect } from "vitest";
import { calculateStockTransferTaxAggregate } from "@/lib/tax-engine/stock-transfer/stock-transfer-tax";
import { calculateStockTransferTax } from "@/lib/tax-engine/stock-transfer/stock-transfer-tax";
import type { StockTransferInput } from "@/lib/tax-engine/stock-transfer/types/stock-transfer.types";

const d = (s: string) => new Date(s);

function dom(o: Partial<StockTransferInput> = {}): StockTransferInput {
  return {
    marketType: "unlisted",
    isMajorShareholder: true,
    selfShareRatio: 0.3,
    selfMarketCap: 1_000_000_000,
    isLargestShareholderGroup: false,
    combinedShareRatio: 0,
    combinedMarketCap: 0,
    priorYearEndDate: d("2025-12-31"),
    isQualifyingBlockShareholder: false,
    isHeavyRealEstateForRate: false,
    isHeavyRealEstateForValuation: false,
    isSmallMediumEnterprise: false,
    isMidsizeEnterprise: false,
    isListedSmallShareholder: false,
    isVentureCompany: false,
    isKOTCTrading: false,
    acquisitionDate: d("2020-03-15"),
    transferDate: d("2026-02-20"),
    shareCount: 10_000,
    totalIssuedShares: 1_000_000,
    acquisitionCause: "purchase",
    transferPriceMode: "actual",
    perShareTransferPrice: 30_000,
    acquisitionMode: "actual",
    perShareAcquisitionPrice: 10_000,
    acquiredBeforeListing: false,
    tradingHaltAtTransfer: false,
    bookLost: false,
    expenseMode: "actual",
    actualExpenses: 0,
    filingType: "final",
    filingDate: d("2027-05-31"),
    isElectronicFiling: false,
    filingViolation: "non_report",
    isFraudulent: false,
    isInternationalTransaction: false,
    realEstateGroupBasicDeductionUsed: 0,
    ...o,
  };
}

const pair = (filingDate: string) => [
  dom({ filingDate: d(filingDate) }),
  dom({ filingDate: d(filingDate), transferDate: d("2026-07-10") }),
];

describe("ST-57 합산", () => {
  it("57-s 둘 다 50% → 8,437,500, 고지 없음", () => {
    const r = calculateStockTransferTaxAggregate(pair("2027-05-31"), "aggregate");
    expect(r.totalCalculatedTax).toBe(84_375_000);
    expect(r.totalUnderReportPenalty).toBe(8_437_500);
    expect(r.grossFilingPenalty).toBe(16_875_000);
    expect(r.lateFilingReductionAmount).toBe(8_437_500);
    expect(r.totalFinalTax).toBe(92_812_500);
    expect(r).not.toHaveProperty("lateFilingNotice");
  });

  it("57-t 2027-06-05 — H1 0% · H2 20% → 0% + 확인 필요", () => {
    const r = calculateStockTransferTaxAggregate(pair("2027-06-05"), "aggregate");
    expect(r.totalUnderReportPenalty).toBe(16_875_000);
    expect(r.totalFinalTax).toBe(101_250_000);
    expect(r.lateFilingReductionRate).toBe(0);
    expect(r.lateFilingNotice).toContain("확인 필요");
  });

  it("57-u 2027-01-01 — H2는 기한 전 → H1의 50% + 확인 필요", () => {
    const r = calculateStockTransferTaxAggregate(pair("2027-01-01"), "aggregate");
    expect(r.totalUnderReportPenalty).toBe(8_437_500);
    expect(r.totalFinalTax).toBe(92_812_500);
    expect(r.lateFilingNotice).toContain("확인 필요");
  });

  it("57-v items 1개 → 3,950,000", () => {
    const r = calculateStockTransferTaxAggregate([dom({ filingDate: d("2026-09-01") })], "aggregate");
    expect(r.totalUnderReportPenalty).toBe(3_950_000);
    expect(r.totalFinalTax).toBe(43_450_000);
  });

  it("each_item 경로도 같은 감면", () => {
    // 종목별 기본공제: 39,500,000 × 2 = 79,000,000 → 20% = 15,800,000 → 50% = 7,900,000
    const r = calculateStockTransferTaxAggregate(pair("2027-05-31"), "each_item");
    expect(r.totalUnderReportPenalty).toBe(7_900_000);
    expect(r.grossFilingPenalty).toBe(15_800_000);
  });

  it("종목 행에는 감면 값이 남지 않는다", () => {
    for (const mode of ["aggregate", "each_item"] as const) {
      const r = calculateStockTransferTaxAggregate(pair("2027-05-31"), mode);
      for (const item of r.items) {
        expect(item.underReportPenalty).toBe(0);
        expect(item.grossFilingPenalty).toBeUndefined();
        expect(item.lateFilingReductionRate).toBeUndefined();
      }
    }
  });

  it("과세되지 않는 종목은 기한 계산에서 뺀다", () => {
    // 코스피 비대주주 장내(비과세), 양도 2026-07-10 — 넣어도 H1만으로 판정해 고지가 없다
    const exempt = dom({
      marketType: "kospi",
      isMajorShareholder: false,
      selfShareRatio: 0.0001,
      selfMarketCap: 1_000_000,
      isOnMarketTransaction: true,
      transferDate: d("2026-07-10"),
      filingDate: d("2027-01-01"),
    });
    const r = calculateStockTransferTaxAggregate([dom({ filingDate: d("2027-01-01") }), exempt], "aggregate");
    expect(r.items[1].isExempt).toBe(true);
    expect(r.totalUnderReportPenalty).toBe(3_950_000);
    expect(r).not.toHaveProperty("lateFilingNotice");
  });
});

/**
 * 세액이 있는 종목(양도 2026-07-10, 기한 2027-03-02)은 기한 이내이고, 기한이 지난 종목(양도 2026-02-20)에는 세액이 없다.
 * 무신고가산세는 기한까지 신고하지 않은 세액에 붙으므로 0이다 — 같은 과세 종목 단건은 ⑧·⑫가 막는다.
 */
describe("세액 없는 종목의 기한만 지난 합산", () => {
  const filingDate = d("2027-01-15");
  const taxed = dom({ filingDate, transferDate: d("2026-07-10") });

  it.each([
    // (1억 9천만 − 250만) × 20% = 37,500,000
    ["차손 1천만", { perShareTransferPrice: 9_000 }, 37_500_000],
    // (2억 200만 − 250만) × 20% = 39,900,000
    ["기본공제 이하 차익 200만", { perShareTransferPrice: 10_200 }, 39_900_000],
  ])("%s → 가산세 0 + 고지", (_, o, calculated) => {
    const r = calculateStockTransferTaxAggregate([dom({ filingDate, ...o }), taxed], "aggregate");
    expect(r.totalCalculatedTax).toBe(calculated);
    expect(r.totalUnderReportPenalty).toBe(0);
    expect(r.totalFinalTax).toBe(calculated);
    expect(r.lateFilingNotice).toContain("무신고가산세를 계산하지 않았습니다");
    expect(r.penaltyBase).toBeUndefined();
  });

  it("납부지연가산세는 그대로 계산한다", () => {
    const late = { unpaidTax: 10_000_000, paymentDeadline: d("2026-08-31"), actualPaymentDate: d("2027-01-15") };
    const r = calculateStockTransferTaxAggregate(
      [dom({ filingDate, perShareTransferPrice: 9_000, ...late }), dom({ ...taxed, ...late })],
      "aggregate",
    );
    expect(r.totalUnderReportPenalty).toBe(0);
    expect(r.totalLatePaymentPenalty).toBeGreaterThan(0);
  });
});

describe("상·하반기에 나눠 판 분할 매도 — 매도 건마다 기한이 다르다", () => {
  const split = (filingDate: string) =>
    dom({
      filingDate: d(filingDate),
      lotsMode: "split",
      costAllocationMethod: "fifo",
      shareCount: 10_000,
      acquisitionLots: [{ id: "a", acquisitionDate: d("2020-03-15"), shareCount: 10_000, perShareAcquisitionPrice: 10_000, acquisitionCause: "purchase" }],
      transferLots: [
        { id: "t1", transferDate: d("2026-02-20"), shareCount: 5_000, perShareTransferPrice: 30_000 },
        { id: "t2", transferDate: d("2026-07-10"), shareCount: 5_000, perShareTransferPrice: 30_000 },
      ],
    } as Partial<StockTransferInput>);

  it.each([
    ["2027-06-05", 7_900_000, 0], // 0% · 20% → 0%
    ["2027-01-15", 3_950_000, 0.5], // 50% · 기한 전 → 50%
  ])("%s → 가장 낮은 감면율 + 확인 필요", (filingDate, penalty, rate) => {
    const r = calculateStockTransferTax(split(filingDate));
    expect(r.calculatedTax).toBe(39_500_000);
    expect(r.underReportPenalty).toBe(penalty);
    expect(r.lateFilingReductionRate).toBe(rate);
    expect(r.lateFilingNotice).toContain("확인 필요");
  });

  it("두 매도 건의 감면율이 같으면 고지가 없다", () => {
    const r = calculateStockTransferTax(split("2027-05-31"));
    expect(r.underReportPenalty).toBe(3_950_000);
    expect(r.lateFilingNotice).toBeUndefined();
  });
});
