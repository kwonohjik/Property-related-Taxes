/**
 * 주식 양도세 리뷰 묶음 F — ST-03·05·10·11·13 손계산 anchor
 * 설계: docs/02-design/features/stock-review-medium-F.design.md
 *
 * 과세표준은 (1,000주 × (1주당 양도가 − 취득가 100,000) − 기본공제 2,500,000)으로 맞춘다.
 *   400,000,000 → 1주당 502,500 / 600,000,000 → 1주당 702,500
 */
import { describe, it, expect } from "vitest";
import {
  calculateStockTransferTax,
  calculateStockTransferTaxAggregate,
} from "@/lib/tax-engine/stock-transfer/stock-transfer-tax";
import { calcPreliminaryDeadline } from "@/lib/calc/stock-filing-type";
import type { StockTransferInput } from "@/lib/tax-engine/stock-transfer/types/stock-transfer.types";

const TB6 = 702_500; // 과세표준 600,000,000
const TB4 = 502_500; // 과세표준 400,000,000

function input(o: Partial<StockTransferInput> & { transferDate: Date }): StockTransferInput {
  const y = o.transferDate.getUTCFullYear();
  return {
    marketType: "kospi",
    isMajorShareholder: false,
    selfShareRatio: 0.03,
    selfMarketCap: 0,
    isLargestShareholderGroup: false,
    combinedShareRatio: 0,
    combinedMarketCap: 0,
    priorYearEndDate: new Date(`${y - 1}-12-31`),
    isQualifyingBlockShareholder: false,
    isHeavyRealEstateForRate: false,
    isHeavyRealEstateForValuation: false,
    isSmallMediumEnterprise: false,
    isMidsizeEnterprise: false,
    isVentureCompany: false,
    isKOTCTrading: false,
    acquisitionDate: new Date("1999-03-02"),
    shareCount: 1000,
    totalIssuedShares: 100_000,
    acquisitionCause: "purchase",
    transferPriceMode: "actual",
    perShareTransferPrice: TB6,
    acquisitionMode: "actual",
    perShareAcquisitionPrice: 100_000,
    acquiredBeforeListing: false,
    tradingHaltAtTransfer: false,
    bookLost: false,
    expenseMode: "actual",
    actualExpenses: 0,
    filingType: "preliminary",
    isElectronicFiling: false,
    filingViolation: "none",
    isFraudulent: false,
    isInternationalTransaction: false,
    realEstateGroupBasicDeductionUsed: 0,
    ...o,
  } as StockTransferInput;
}

const d = (s: string) => new Date(s);
const tax = (o: Partial<StockTransferInput> & { transferDate: Date }) =>
  calculateStockTransferTax(input(o));

describe("ST-03 합산 (비상장 · 2022.12.31. 이전 상장)", () => {
  const unl = {
    marketType: "unlisted" as const,
    transferDate: d("2025-05-20"),
    selfShareRatio: 0.02,
    selfMarketCap: 100_000_000,
    combinedShareRatio: 0.05,
    combinedMarketCap: 250_000_000,
    perShareTransferPrice: TB4,
  };
  it("03-1 비상장 중소 외 · 토글 OFF → 85,000,000", () => {
    const r = tax(unl);
    expect(r.calculatedTax).toBe(85_000_000);
    expect(r.appliedThreshold?.aggregatedWithoutToggle).toBe(true);
    expect(r.warnings.some((w) => w.includes("합산"))).toBe(true);
  });
  it("03-2 비상장 중소 · 토글 OFF → 85,000,000", () => {
    expect(tax({ ...unl, isSmallMediumEnterprise: true }).calculatedTax).toBe(85_000_000);
  });

  const listed = {
    selfShareRatio: 0.006,
    selfMarketCap: 600_000_000,
    combinedShareRatio: 0.012,
    combinedMarketCap: 1_200_000_000,
  };
  it("03-3 2022-09-15 코스피 · 토글 OFF → 135,000,000", () => {
    expect(tax({ ...listed, transferDate: d("2022-09-15") }).finalTax).toBe(135_000_000);
  });
  it("03-4 2023-09-15 코스피 · 토글 OFF → 0", () => {
    expect(tax({ ...listed, transferDate: d("2023-09-15") }).finalTax).toBe(0);
  });
  it("03-5 경계 2022-12-29 / 2023-01-02", () => {
    expect(tax({ ...listed, transferDate: d("2022-12-29") }).finalTax).toBe(135_000_000);
    expect(tax({ ...listed, transferDate: d("2023-01-02") }).finalTax).toBe(0);
  });
});

describe("ST-05 포괄적 교환·이전 (상장 비대주주 장외)", () => {
  const otc = {
    selfShareRatio: 0.001,
    selfMarketCap: 100_000_000,
    isOnMarketTransaction: false,
    perShareTransferPrice: TB4,
  };
  const ex = (date: string, flag: boolean) =>
    tax({ ...otc, transferDate: d(date), isComprehensiveShareExchange: flag });
  it("2017-06-30 ON → 80,000,000 (단서 신설 전)", () => {
    expect(ex("2017-06-30", true).finalTax).toBe(80_000_000);
  });
  it("2018-01-02 ON → 0", () => {
    const r = ex("2018-01-02", true);
    expect(r.finalTax).toBe(0);
    expect(r.isExempt).toBe(true);
    expect(r.exemptReason).toBe("share_exchange");
    expect(r.taxCategory).toBe("listed_off_market_non_major");
  });
  it("2026-05-20 ON → 0 / OFF → 80,000,000", () => {
    expect(ex("2026-05-20", true).finalTax).toBe(0);
    expect(ex("2026-05-20", false).finalTax).toBe(80_000_000);
  });
  it("2027-01-05 ON → 0", () => {
    expect(ex("2027-01-05", true).finalTax).toBe(0);
  });
  it("대주주 ON → 85,000,000 + 경고", () => {
    const r = tax({
      ...otc,
      selfShareRatio: 0.03,
      transferDate: d("2026-05-20"),
      isComprehensiveShareExchange: true,
    });
    expect(r.finalTax).toBe(85_000_000);
    expect(r.warnings.some((w) => w.includes("대주주는"))).toBe(true);
    // 장내 양도에는 교환 칸이 없다 — 남은 값으로 경고하지 않는다
    const onMarket = tax({
      ...otc,
      isOnMarketTransaction: true,
      selfShareRatio: 0.03,
      transferDate: d("2026-05-20"),
      isComprehensiveShareExchange: true,
    });
    expect(onMarket.finalTax).toBe(85_000_000);
    expect(onMarket.warnings.some((w) => w.includes("대주주는"))).toBe(false);
  });
  it("비상장 ON → 과세 그대로 80,000,000", () => {
    expect(
      tax({
        ...otc,
        marketType: "unlisted",
        transferDate: d("2026-05-20"),
        isComprehensiveShareExchange: true,
      }).finalTax,
    ).toBe(80_000_000);
  });
});

describe("ST-10 대주주 세율 연혁", () => {
  const cases: [string, Partial<StockTransferInput>, string, number][] = [
    ["2015-09-15 중소", { isSmallMediumEnterprise: true }, "2015-09-15", 60_000_000],
    ["2015-12-30 중소", { isSmallMediumEnterprise: true }, "2015-12-30", 60_000_000],
    ["2016-01-04 중소", { isSmallMediumEnterprise: true }, "2016-01-04", 120_000_000],
    ["2016-09-15 중소", { isSmallMediumEnterprise: true }, "2016-09-15", 120_000_000],
    ["2017-09-15 중소 외 1년 이상", {}, "2017-09-15", 120_000_000],
    ["2017-09-15 중소 외 1년 미만", { acquisitionDate: d("2017-03-02") }, "2017-09-15", 180_000_000],
    ["2017-12-28 중소 외", {}, "2017-12-28", 120_000_000],
    ["2018-01-02 중소 외", {}, "2018-01-02", 135_000_000],
    ["2018 비상장 중소", { marketType: "unlisted", selfShareRatio: 0.05, isSmallMediumEnterprise: true }, "2018-09-14", 120_000_000],
    ["2019-12-30 비상장 중소", { marketType: "unlisted", selfShareRatio: 0.05, isSmallMediumEnterprise: true }, "2019-12-30", 120_000_000],
    ["2020-01-02 비상장 중소", { marketType: "unlisted", selfShareRatio: 0.05, isSmallMediumEnterprise: true }, "2020-01-02", 135_000_000],
    ["2019 비상장 중소 1년 미만", { marketType: "unlisted", selfShareRatio: 0.05, isSmallMediumEnterprise: true, acquisitionDate: d("2019-03-04") }, "2019-09-16", 120_000_000],
    ["2019 비상장 중소 외", { marketType: "unlisted", selfShareRatio: 0.05 }, "2019-09-16", 135_000_000],
  ];
  it.each(cases)("%s", (_n, o, date, want) => {
    const r = tax({ ...o, transferDate: d(date) });
    expect(r.taxBase).toBe(600_000_000);
    expect(r.calculatedTax).toBe(want);
  });

  it("단일세율 echo·근거, 누진공제 없음", () => {
    const r = tax({ transferDate: d("2015-09-15"), isSmallMediumEnterprise: true });
    expect(r.appliedRate).toBe(0.1);
    expect(r.progressiveDeduction).toBeUndefined();
    expect(r.majorFlatRate?.rate).toBe(0.1);
    expect(r.majorFlatRate?.basis).toContain("§104①11");
  });
  it("2016~2017 중소 대주주 → 보호예수 안내", () => {
    const r = tax({ transferDate: d("2016-09-15"), isSmallMediumEnterprise: true });
    expect(r.warnings.some((w) => w.includes("보호예수"))).toBe(true);
  });
  it("2001.12.31. 이전 대주주 → 확인 필요", () => {
    const r = tax({ transferDate: d("2001-09-14"), selfShareRatio: 0.04 });
    expect(r.warnings.some((w) => w.includes("2001.12.31."))).toBe(true);
  });
  it("비대주주는 불변 — 2015 중소 10% / 그 밖 20%", () => {
    const non = { marketType: "unlisted" as const, selfShareRatio: 0.001, transferDate: d("2015-09-15") };
    expect(tax({ ...non, isSmallMediumEnterprise: true }).calculatedTax).toBe(60_000_000);
    expect(tax(non).calculatedTax).toBe(120_000_000);
  });

  it("2019 다종목 합산: 중소 대주주 3억 + 중소 외 대주주 3억 = 120,000,000", () => {
    const base = { marketType: "unlisted" as const, selfShareRatio: 0.05 };
    const agg = calculateStockTransferTaxAggregate([
      // 먼저 양도 → 기본공제 2,500,000 → 과세표준 300,000,000
      input({ ...base, transferDate: d("2019-03-15"), isSmallMediumEnterprise: true, perShareTransferPrice: 402_500 }),
      input({ ...base, transferDate: d("2019-09-16"), perShareTransferPrice: 400_000 }),
    ]);
    expect(agg.items.map((i) => i.taxBase)).toEqual([300_000_000, 300_000_000]);
    expect(agg.totalCalculatedTax).toBe(120_000_000);
  });
});

describe("ST-11 대주주 기준표 2016.12.31. 이전", () => {
  const cases: [string, Partial<StockTransferInput>, string, number][] = [
    ["2015 코스닥 3%·20억 → 비과세", { marketType: "kosdaq", selfMarketCap: 2_000_000_000 }, "2015-09-15", 0],
    ["2012 코스피 4%·30억 → 대주주 20%", { selfShareRatio: 0.04, selfMarketCap: 3_000_000_000 }, "2012-09-14", 120_000_000],
    ["2016-03 비상장 중소 3% → 대주주 20%", { marketType: "unlisted", isSmallMediumEnterprise: true }, "2016-03-15", 120_000_000],
    ["2013-11 코스닥 3%·20억 → 0", { marketType: "kosdaq", selfMarketCap: 2_000_000_000 }, "2013-11-15", 0],
    ["2012 코스닥 4%·10억 → 0", { marketType: "kosdaq", selfShareRatio: 0.04, selfMarketCap: 1_000_000_000 }, "2012-09-14", 0],
    ["2012 비상장 4%·8개월 → 30%", { marketType: "unlisted", selfShareRatio: 0.04, acquisitionDate: d("2012-01-16") }, "2012-09-14", 180_000_000],
    ["2016-09 비상장 벤처 K-OTC 3%·10억 → 0", { marketType: "unlisted", isVentureCompany: true, isKOTCTrading: true, selfMarketCap: 1_000_000_000 }, "2016-09-15", 0],
    ["코스닥 4.5%·30억 2013-12-31 → 0", { marketType: "kosdaq", selfShareRatio: 0.045, selfMarketCap: 3_000_000_000 }, "2013-12-31", 0],
    ["코스닥 4.5%·30억 2014-01-02 → 120,000,000", { marketType: "kosdaq", selfShareRatio: 0.045, selfMarketCap: 3_000_000_000 }, "2014-01-02", 120_000_000],
    // 부칙 ③(제18988호)은 시가총액만 그 사업연도 말까지 종전 100억 — 지분율은 시행일부터 5%
    ["코스닥 2005-09 3.5%·70억 → 0", { marketType: "kosdaq", selfShareRatio: 0.035, selfMarketCap: 7_000_000_000 }, "2005-09-15", 0],
    ["코스닥 2005-09 5%·40억 → 대주주", { marketType: "kosdaq", selfShareRatio: 0.05, selfMarketCap: 4_000_000_000 }, "2005-09-15", 120_000_000],
    ["코스닥 2005-09 2%·100억 → 대주주", { marketType: "kosdaq", selfShareRatio: 0.02, selfMarketCap: 10_000_000_000 }, "2005-09-15", 120_000_000],
    ["코스닥 2005-08-04 3.5%·70억 → 대주주(종전 3%)", { marketType: "kosdaq", selfShareRatio: 0.035, selfMarketCap: 7_000_000_000 }, "2005-08-04", 120_000_000],
    ["코스닥 2005-09 2%·70억 → 0 (시총 경과조치)", { marketType: "kosdaq", selfShareRatio: 0.02, selfMarketCap: 7_000_000_000 }, "2005-09-15", 0],
    ["코스닥 2006-01 2%·70억 → 대주주", { marketType: "kosdaq", selfShareRatio: 0.02, selfMarketCap: 7_000_000_000 }, "2006-01-02", 120_000_000],
    ["코스닥 2005-09 3.5%·40억 → 0", { marketType: "kosdaq", selfShareRatio: 0.035, selfMarketCap: 4_000_000_000 }, "2005-09-15", 0],
    ["비상장 2.5%·8개월 2013-12-31 → 비대주주 20%", { marketType: "unlisted", selfShareRatio: 0.025, acquisitionDate: d("2013-05-02") }, "2013-12-31", 120_000_000],
    ["비상장 2.5%·8개월 2014-01-02 → 30%", { marketType: "unlisted", selfShareRatio: 0.025, acquisitionDate: d("2013-05-02") }, "2014-01-02", 180_000_000],
    ["코스피 2.5%·60억 2013-12-31 → 0", { selfShareRatio: 0.015, selfMarketCap: 6_000_000_000 }, "2013-12-31", 0],
    ["코스피 2.5%·60억 2014-01-02 → 대주주", { selfShareRatio: 0.015, selfMarketCap: 6_000_000_000 }, "2014-01-02", 120_000_000],
  ];
  it.each(cases)("%s", (_n, o, date, want) => {
    expect(tax({ ...o, transferDate: d(date) }).finalTax).toBe(want);
  });

  it("적용 기준 echo (2005-09 코스닥) — 5%·100억", () => {
    const r = tax({ marketType: "kosdaq", selfShareRatio: 0.035, selfMarketCap: 7_000_000_000, transferDate: d("2005-09-15") });
    expect(r.appliedThreshold).toMatchObject({ shareRatio: 0.05, marketCap: 10_000_000_000 });
    expect(r.appliedThreshold?.fromDate).toBe("2005-08-05");
  });
});

describe("ST-13 2017.12.31. 이전 예정신고 = 분기", () => {
  it.each([
    ["2017-02-15", "2017-05-31"],
    ["2017-03-31", "2017-05-31"],
    ["2017-04-01", "2017-08-31"],
    ["2017-08-15", "2017-11-30"],
    ["2017-12-29", "2018-02-28"],
    ["2018-02-15", "2018-08-31"],
  ])("%s → %s", (transfer, deadline) => {
    expect(calcPreliminaryDeadline(transfer, "kospi")).toBe(deadline);
  });
});
