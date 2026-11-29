/**
 * U-20 (비상장주식 리뷰 2026-11-28) — 영업권 가.(회사 전체 가중평균 순손익액)에도 1년 미만 사업연도 1년 환산.
 *
 * 법 근거(KoreanLaw MCP 본문 확인):
 *   - 상증령 §59③ 「최근 3년간의 순손익액의 가중평균액은 제56조제1항 및 제2항을 준용하여 평가한다.
 *     이 경우 같은 조 제1항 중 1주당 순손익액…은 순손익액으로 본다」
 *   - 상증칙 §17의3② 「영 제56조제1항의 계산식에 따라 … 가중평균액을 계산할 때 사업연도가 1년 미만인 경우에는
 *     1년으로 계산한 가액으로 한다」
 *   ⇒ §59③이 §56① 계산식을 준용하므로 회사 전체 순손익액에도 §17의3② 연환산을 적용한다.
 *
 * 종전: 1주당 경로만 연환산하고 영업권 가.는 연환산 전 금액으로 가중평균 → 영업권·④·⑥ 과소.
 */
import { describe, it, expect } from "vitest";
import { evaluateUnlistedStockV2 } from "@/lib/tax-engine/property-valuation/unlisted-orchestrator";
import type { UnlistedStockValuationInput } from "@/lib/tax-engine/types/unlisted-stock-valuation.types";

/** 3년전 사업연도 2022-07-01~12-31(6개월) 소득 1억 · 1·2년전 각 2억 · 자산 3억 · 부채 0 · 10,000주 */
const SHORT_YEAR: UnlistedStockValuationInput = {
  corpName: "㈜단기사업연도",
  businessStartDate: new Date("2000-01-01"),
  evaluationDate: new Date("2025-06-01"),
  faceValuePerShare: 5_000,
  totalShares: 10_000,
  ownedShares: 10_000,
  isRealEstateHeavy: false,
  fiscalYears: [
    { fiscalYearLabel: "2024", fiscalYearStartDate: new Date("2024-01-01"), fiscalYearEndDate: new Date("2024-12-31"), taxableIncome: 200_000_000 },
    { fiscalYearLabel: "2023", fiscalYearStartDate: new Date("2023-01-01"), fiscalYearEndDate: new Date("2023-12-31"), taxableIncome: 200_000_000 },
    { fiscalYearLabel: "2022(6개월)", fiscalYearStartDate: new Date("2022-07-01"), fiscalYearEndDate: new Date("2022-12-31"), taxableIncome: 100_000_000 },
  ],
  capitalChanges: [],
  netAssetValueRaw: {
    bsTotalAssets: 300_000_000, assetValuationDelta: 0,
    corpTaxReservedAmount: 0, paidInCapitalIncrease: 0, otherEarnedRights: 0,
    prepaidExpenses: 0, preGiftRetainedEarnings: 0,
    bsTotalLiabilities: 0, corporateTaxPayable: 0,
    farmingSurtax: 0, localIncomeTax: 0, dividendPayable: 0,
    retirementProvision: 0, otherProvision: 0,
    reserveExcluded: 0, allowanceExcluded: 0, deferredTaxAdjustment: 0,
  },
  isContinuousLossLastThreeYears: false,
  capitalizationRate: 0.10,
  isMaxShareholder: false,
  companySize: "large",
};

/** 같은 법인을 3년전도 12개월 2억(=6개월 1억의 연환산값)으로 넣은 대조군 */
const FULL_YEAR: UnlistedStockValuationInput = {
  ...SHORT_YEAR,
  fiscalYears: [
    SHORT_YEAR.fiscalYears[0],
    SHORT_YEAR.fiscalYears[1],
    { fiscalYearLabel: "2022", fiscalYearStartDate: new Date("2022-01-01"), fiscalYearEndDate: new Date("2022-12-31"), taxableIncome: 200_000_000 },
  ],
};

describe("U-20 — 영업권 가.도 §17의3② 연환산", () => {
  const short = evaluateUnlistedStockV2(SHORT_YEAR);
  const full = evaluateUnlistedStockV2(FULL_YEAR);

  it("1주당 경로는 종전부터 연환산 — 가중평균 20,000원", () => {
    expect(short.weightedNetIncomePerShare).toBe(20_000);
    expect(full.weightedNetIncomePerShare).toBe(20_000);
  });

  it("영업권 가. 회사 전체 가중평균 = 200,000,000 (종전 183,333,333 — 6개월 1억 그대로)", () => {
    expect(short.goodwillCalculation.weightedAvg3y).toBe(200_000_000);
    expect(short.goodwillCalculation.weightedAvg3y).toBe(full.goodwillCalculation.weightedAvg3y);
  });

  it("④ 56,535 · ⑥ 142,614 · 총 1,426,140,000 (종전 53,376 · 141,350 · 1,413,500,000 — 12,640,000 과소)", () => {
    expect(short.netAssetPerShare).toBe(56_535);
    expect(short.finalPerShareValue).toBe(142_614);
    expect(short.totalValuation).toBe(1_426_140_000);
    expect(short.totalValuation).toBe(full.totalValuation);
  });
});
