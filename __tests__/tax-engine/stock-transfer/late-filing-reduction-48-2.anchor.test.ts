/**
 * 주식 리뷰 ST-57 — 기한 후 신고 무신고가산세 감면 (국세기본법 §48②2호·3호라목).
 *
 * D: 비상장 대주주, 양도 2026-02-20, 차익 2억 → (200,000,000 − 2,500,000) × 20% = 39,500,000.
 *    예정신고기한 2026-08-31(§105①2호), 확정신고기한 2027-05-31(§110①). 무신고 20% = 7,900,000.
 */
import { describe, it, expect } from "vitest";
import { calculateStockTransferTax } from "@/lib/tax-engine/stock-transfer/stock-transfer-tax";
import { computeStockFilingPenalty } from "@/lib/tax-engine/stock-transfer/stock-transfer-finalize";
import {
  stockDeadlineClause,
  stockStatutoryDeadline,
  type StockDeadlineFacts,
} from "@/lib/tax-engine/stock-transfer/stock-late-filing";
import { classifyStockTransfer } from "@/lib/tax-engine/stock-transfer/stock-classification";
import type { StockTransferInput } from "@/lib/tax-engine/stock-transfer/types/stock-transfer.types";
import type { ForeignStockInput } from "@/lib/tax-engine/stock-transfer/types/foreign-stock.types";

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
    filingType: "preliminary",
    filingDate: d("2026-09-01"),
    isElectronicFiling: false,
    filingViolation: "non_report",
    isFraudulent: false,
    isInternationalTransaction: false,
    realEstateGroupBasicDeductionUsed: 0,
    ...o,
  };
}

/** F: 국외주식 (1,500 − 1,000) × 100,000주 × 환율 1 = 50,000,000 → 47,500,000 × 20% = 9,500,000 */
function fx(o: Partial<ForeignStockInput> = {}): ForeignStockInput {
  return {
    marketType: "foreign_stock",
    yearsResidentInKorea: 7,
    isListedForeignCorp: true,
    stockName: "Example",
    countryCode: "US",
    shareCount: 100_000,
    transferDate: d("2026-03-02"),
    transferPriceMode: "per_share",
    perShareTransferPriceForeign: 1_500,
    transferCurrencyCode: "USD",
    transferExchangeRate: 1,
    acquisitionDate: d("2025-01-05"),
    acquisitionMode: "actual",
    perShareAcquisitionPriceForeign: 1_000,
    acquisitionCurrencyCode: "USD",
    acquisitionExchangeRate: 1,
    capitalExpenditureForeign: 0,
    transferCostForeign: 0,
    hasForeignTax: false,
    foreignTaxMethod: "credit",
    isElectronicFiling: false,
    filingViolation: "non_report",
    filingDate: d("2027-06-05"),
    ...o,
  };
}

describe("ST-57 국내 — §48② 감면", () => {
  type Row = [string, Partial<StockTransferInput>, number, number, number];
  // [케이스, 입력, 감면 전, 감면 후 가산세, 결정세액]
  const rows: Row[] = [
    ["57-a 라목 2026-09-01", {}, 7_900_000, 3_950_000, 43_450_000],
    ["57-b 라목 2027-02-01", { filingDate: d("2027-02-01") }, 7_900_000, 3_950_000, 43_450_000],
    ["57-b 확정기한 당일 2027-05-31", { filingDate: d("2027-05-31") }, 7_900_000, 3_950_000, 43_450_000],
    ["57-e 부정 40% → 50%", { filingDate: d("2026-09-10"), isFraudulent: true }, 15_800_000, 7_900_000, 47_400_000],
    [
      "57-f 역외 부정 60% → 50%",
      { filingDate: d("2026-09-10"), isFraudulent: true, isInternationalTransaction: true },
      23_700_000,
      11_850_000,
      51_350_000,
    ],
    [
      "57-n 2호 20% — 2027-06-05 (2027-03-02부터 6개월 이내)",
      { transferDate: d("2026-07-10"), filingDate: d("2027-06-05") },
      7_900_000,
      6_320_000,
      45_820_000,
    ],
  ];
  it.each(rows)("%s", (_n, o, gross, penalty, final) => {
    const r = calculateStockTransferTax(dom(o));
    expect(r.calculatedTax).toBe(39_500_000);
    expect(r.grossFilingPenalty).toBe(gross);
    expect(r.underReportPenalty).toBe(penalty);
    expect(r.grossFilingPenalty! - r.lateFilingReductionAmount!).toBe(r.underReportPenalty);
    expect(r.finalTax).toBe(final);
    expect(r.localIncomeTax).toBe(3_950_000);
    expect(r.lateFilingRuleRef).toContain("§48②");
  });

  it.each([
    ["57-c 6개월 초과 2027-06-01", { filingDate: d("2027-06-01") }],
    ["57-d 미리 알고 신고", { filingDate: d("2026-09-10"), lateFilingNotified: true }],
  ] as const)("%s — 감면 없음·echo 없음", (_n, o) => {
    const r = calculateStockTransferTax(dom(o));
    expect(r.underReportPenalty).toBe(7_900_000);
    expect(r.finalTax).toBe(47_400_000);
    expect(r).not.toHaveProperty("lateFilingReductionRate");
    expect(r).not.toHaveProperty("grossFilingPenalty");
  });

  it("57-g 과소신고는 감면하지 않는다", () => {
    const r = calculateStockTransferTax(dom({ filingViolation: "under_report", filingDate: d("2026-09-10") }));
    expect(r.underReportPenalty).toBe(3_950_000);
    expect(r.finalTax).toBe(43_450_000);
    expect(r).not.toHaveProperty("lateFilingReductionRate");
  });

  it("57-i §94② 라목은 §105①1호(04-30) — 2026-05-04에 50%", () => {
    // 197,500,000 × 38% − 19,940,000 = 55,110,000
    const r = calculateStockTransferTax(dom({ isHeavyRealEstateForRate: true, filingDate: d("2026-05-04") }));
    expect(r.calculatedTax).toBe(55_110_000);
    expect(r.underReportPenalty).toBe(5_511_000);
    expect(r.finalTax).toBe(60_621_000);
  });

  it("57-k 다목 토글만 켜고 요건 미달이면 §105①2호(08-31)", () => {
    const r = calculateStockTransferTax(dom({ isQualifyingBlockShareholder: true, filingDate: d("2026-09-10") }));
    expect(r.underReportPenalty).toBe(3_950_000);
    expect(r.finalTax).toBe(43_450_000);
  });

  it("57-m 2027년 예정기한(03-02) 뒤 1주일 이내 → 라목 50% + 확인 필요", () => {
    const r = calculateStockTransferTax(dom({ transferDate: d("2026-07-10"), filingDate: d("2027-03-05") }));
    expect(r.underReportPenalty).toBe(3_950_000);
    expect(r.finalTax).toBe(43_450_000);
    expect(r.lateFilingNotice).toContain("75%");
  });

  it("57-r 분기(2017 이전) 예정기한 — 2015-06-30 양도는 20%, 07-01 양도는 50%", () => {
    const at = (t: string) =>
      calculateStockTransferTax(
        dom({ transferDate: d(t), priorYearEndDate: d("2014-12-31"), acquisitionDate: d("2010-03-15"), filingDate: d("2015-12-31") }),
      );
    const q2 = at("2015-06-30");
    const q3 = at("2015-07-01");
    expect(q2.lateFilingReductionRate).toBe(0.2);
    expect(q3.lateFilingReductionRate).toBe(0.5);
    expect(q2.grossFilingPenalty).toBe(q3.grossFilingPenalty);
  });

  it("2011~2014 신고분의 납부 요건은 미납세액·기한이 둘 다 있을 때만 넘긴다", () => {
    const facts: StockDeadlineFacts[] = [{ marketType: "unlisted", transferDate: d("2012-02-10") }];
    const axis = {
      filingViolation: "non_report" as const,
      filingDate: d("2012-05-10"),
      unpaidTax: 1_000_000,
      paymentDeadline: d("2012-05-31"),
    };
    // 예정기한 2012-05-31(분기 말 03-31 + 2개월) 이내라 감면 대상이 아니다
    expect(computeStockFilingPenalty(10_000_000, axis, facts).lateFilingEcho).toBeUndefined();
    // 기한 뒤 신고 + 미납이 남아 있으면 「신고ㆍ납부」 요건이 안 차 감면 0
    const late = computeStockFilingPenalty(10_000_000, { ...axis, filingDate: d("2012-06-10") }, facts);
    expect(late.penalty).toBe(2_000_000);
    expect(late.lateFilingEcho?.lateFilingReductionRate).toBe(0);
    const noPayInput = computeStockFilingPenalty(
      10_000_000,
      { filingViolation: "non_report", filingDate: d("2012-06-10") },
      facts,
    );
    expect(noPayInput.penalty).toBe(1_000_000);
  });
});

describe("ST-57 국외 — §110① 기한, 2호만", () => {
  it.each([
    ["57-o 1주일 75%", d("2027-06-05"), 475_000, 9_975_000],
    ["57-p 3개월 30%", d("2027-07-15"), 1_330_000, 10_830_000],
  ] as const)("%s", (_n, filingDate, penalty, final) => {
    const r = calculateStockTransferTax(fx({ filingDate }));
    expect(r.incomeTax).toBe(9_500_000);
    expect(r.grossFilingPenalty).toBe(1_900_000);
    expect(r.underReportPenalty).toBe(penalty);
    expect(r.finalTax).toBe(final);
  });
});

describe("법정신고기한 leaf", () => {
  const until = (f: StockDeadlineFacts) =>
    stockStatutoryDeadline(stockDeadlineClause(f), f.transferDate).toISOString().slice(0, 10);

  it.each([
    ["§105①2호 상반기", { marketType: "unlisted", transferDate: d("2026-02-20") }, "2026-08-31"],
    ["§105①2호 하반기 — 역상 2.28.", { marketType: "kospi", transferDate: d("2026-07-10") }, "2027-02-28"],
    ["§105①2호 2018.1.1. 이후는 반기", { marketType: "kospi", transferDate: d("2018-01-02") }, "2018-08-31"],
    ["§105①2호 2017.12.31. 이전은 분기", { marketType: "kospi", transferDate: d("2017-07-10") }, "2017-11-30"],
    ["§105①1호 기타자산", { marketType: "other_asset", transferDate: d("2026-02-20") }, "2026-04-30"],
    [
      "§105①3호 부담부증여",
      { marketType: "unlisted", transferDate: d("2026-02-20"), burdenedGiftValuationAmount: 1 },
      "2026-05-31",
    ],
    ["§110① 국외", { marketType: "foreign_stock", transferDate: d("2026-07-10") }, "2027-05-31"],
  ] as [string, StockDeadlineFacts, string][])("%s", (_n, f, expected) => {
    expect(until(f)).toBe(expected);
  });

  it("부담부증여 3호의 5.31.(일요일)은 6.1.까지 — 6.1. 신고는 기한 내", () => {
    const facts: StockDeadlineFacts[] = [
      { marketType: "unlisted", transferDate: d("2026-02-20"), burdenedGiftValuationAmount: 1 },
    ];
    const axis = { filingViolation: "non_report" as const };
    expect(computeStockFilingPenalty(1_000_000, { ...axis, filingDate: d("2026-06-01") }, facts).lateFilingEcho).toBeUndefined();
    expect(
      computeStockFilingPenalty(1_000_000, { ...axis, filingDate: d("2026-06-02") }, facts).lateFilingEcho
        ?.lateFilingReductionRate,
    ).toBe(0.5);
  });

  /** §105①1호를 쓰는가가 분류의 «기타자산 그룹»과 갈리지 않는다 */
  it("§94② 판정이 classifyStockTransfer의 basicDeductionGroup과 같다 (격자)", () => {
    const blockPass = {
      isQualifyingBlockShareholder: true,
      blockShareholderRealEstateRatio: 0.6,
      blockShareholderOwnershipRatio: 0.6,
      cumulativeTransferRatio: 0.6,
      aggregationFirstTransferDate: d("2025-03-01"),
    };
    const variants: Partial<StockTransferInput>[] = [
      {},
      blockPass,
      { ...blockPass, cumulativeTransferRatio: 0.3 },
      { ...blockPass, blockShareholderOwnershipRatio: 0.5 },
      { isHeavyRealEstateForRate: true },
      { ...blockPass, cumulativeTransferRatio: 0.3, isHeavyRealEstateForRate: true },
    ];
    for (const marketType of ["kospi", "kosdaq", "konex", "unlisted", "other_asset"] as const) {
      for (const v of variants) {
        const input = dom({ ...v, marketType });
        const group = classifyStockTransfer(input).basicDeductionGroup;
        expect(stockDeadlineClause(input), JSON.stringify({ marketType, v })).toBe(
          group === "real_estate_and_other_asset" ? "105-1-1" : "105-1-2",
        );
      }
    }
  });
});
