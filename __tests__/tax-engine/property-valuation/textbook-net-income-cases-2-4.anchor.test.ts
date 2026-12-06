/**
 * 교재 순손익가치 계산사례 (2)·(3)·(4) — 전체 파이프라인(evaluateUnlistedStockV2) anchor.
 *
 * case-1-net-income-calc.test.ts(U-7~U-9)는 같은 숫자를 계산 함수 단위로만 고정한다.
 * 여기서는 화면이 부르는 오케스트레이터 경로로 고정한다 — 특히 사례 (2) 2022.1.5.는
 * 사업개시일(2019.3.1.)로 상증령 §54④2호(3년 미만)를 자동 판정해 순자산가치 단독이 되어야 한다.
 *
 * 사례 (5)(유상증자·중소기업 최대주주 10,456)는 case-4-integration.test.ts가 고정한다.
 */
import { describe, it, expect } from "vitest";
import { evaluateUnlistedStockV2 } from "@/lib/tax-engine/property-valuation/unlisted-orchestrator";
import type { UnlistedStockValuationInput } from "@/lib/tax-engine/types/unlisted-stock-valuation.types";

const d = (s: string) => new Date(s);

/** 발행 100,000주 · 액면 5,000 · 사업개시 2019.3.1. · 최대주주 아님 · 부동산과다보유법인 아님 */
function textbookCase(opts: {
  evaluationDate: string;
  netAsset: number;
  incomes: [number, number, number]; // [2021, 2020, 2019]
}): UnlistedStockValuationInput {
  const [i2021, i2020, i2019] = opts.incomes;
  return {
    corpName: "교재 사례",
    businessStartDate: d("2019-03-01"),
    evaluationDate: d(opts.evaluationDate),
    faceValuePerShare: 5_000,
    totalShares: 100_000,
    ownedShares: 100_000,
    isRealEstateHeavy: false,
    fiscalYears: [
      { fiscalYearLabel: "2021", fiscalYearEndDate: d("2021-12-31"), taxableIncome: i2021 },
      { fiscalYearLabel: "2020", fiscalYearEndDate: d("2020-12-31"), taxableIncome: i2020 },
      { fiscalYearLabel: "2019", fiscalYearEndDate: d("2019-12-31"), taxableIncome: i2019 },
    ],
    capitalChanges: [],
    netAssetValueRaw: {
      bsTotalAssets: Math.max(opts.netAsset, 0),
      assetValuationDelta: 0,
      corpTaxReservedAmount: 0,
      paidInCapitalIncrease: 0,
      otherEarnedRights: 0,
      prepaidExpenses: 0,
      preGiftRetainedEarnings: 0,
      bsTotalLiabilities: Math.max(-opts.netAsset, 0),
      corporateTaxPayable: 0,
      farmingSurtax: 0,
      localIncomeTax: 0,
      dividendPayable: 0,
      retirementProvision: 0,
      otherProvision: 0,
      reserveExcluded: 0,
      allowanceExcluded: 0,
      deferredTaxAdjustment: 0,
    },
    isContinuousLossLastThreeYears: false,
    capitalizationRate: 0.1,
    isMaxShareholder: false,
    companySize: "large",
  };
}

describe("교재 사례 (2) — 사업개시 후 3년 미만이거나 3년 이상인 법인", () => {
  const incomes: [number, number, number] = [56_400_000, 42_500_000, 36_400_000];

  it("2022.1.5. — 사업개시 후 3년 미만 → 순자산가치 단독 5,000원 (영업권 합산 안 함)", () => {
    const r = evaluateUnlistedStockV2(
      textbookCase({ evaluationDate: "2022-01-05", netAsset: 500_000_000, incomes }),
    );
    expect(r.section54_4_2ByBusinessStart?.status).toBe("under_3y");
    expect(r.netAssetOnlyBasis).toBe("unconditional");
    expect(r.goodwillCalculation?.goodwillFinal).toBe(0);
    expect(r.netAssetPerShare).toBe(5_000);
    expect(r.finalPerShareValue).toBe(5_000);
  });

  it("2022.6.30. — 가중평균 484 → 순손익가치 4,840 → (4,840×3 + 5,000×2)/5 = 4,904원", () => {
    const r = evaluateUnlistedStockV2(
      textbookCase({ evaluationDate: "2022-06-30", netAsset: 500_000_000, incomes }),
    );
    expect(r.fiscalYearBreakdowns.map((f) => f.perShareNetIncome)).toEqual([564, 425, 364]);
    expect(r.weightedNetIncomePerShare).toBe(484);
    expect(r.netIncomePerShare).toBe(4_840);
    expect(r.netAssetPerShare).toBe(5_000);
    expect(r.netAssetFloorApplied).toBe(false);
    expect(r.finalPerShareValue).toBe(4_904);
  });
});

describe("교재 사례 (3) — 순자산가치가 부수인 경우", () => {
  it("순자산 △300,000,000 → 0 · 가중평균 200 → 순손익가치 2,000 → (2,000×3 + 0×2)/5 = 1,200원", () => {
    const r = evaluateUnlistedStockV2(
      textbookCase({
        evaluationDate: "2022-06-30",
        netAsset: -300_000_000,
        incomes: [55_000_000, -12_000_000, -21_000_000],
      }),
    );
    expect(r.fiscalYearBreakdowns.map((f) => f.perShareNetIncome)).toEqual([550, -120, -210]);
    expect(r.netAssetPerShare).toBe(0);
    expect(r.weightedNetIncomePerShare).toBe(200);
    expect(r.netIncomePerShare).toBe(2_000);
    expect(r.finalPerShareValue).toBe(1_200);
  });
});

describe("교재 사례 (4) — 1주당 순자산가치·순손익가치가 부수인 경우", () => {
  it("가중평균 △758 → 0 · 순자산 0 → 1주당 가액 0", () => {
    const r = evaluateUnlistedStockV2(
      textbookCase({
        evaluationDate: "2022-06-30",
        netAsset: -300_000_000,
        incomes: [-120_000_000, -80_000_000, 65_200_000],
      }),
    );
    expect(r.fiscalYearBreakdowns.map((f) => f.perShareNetIncome)).toEqual([-1_200, -800, 652]);
    expect(r.netAssetPerShare).toBe(0);
    expect(r.netIncomePerShare).toBe(0);
    expect(r.finalPerShareValue).toBe(0);
    expect(r.totalValuation).toBe(0);
  });
});
