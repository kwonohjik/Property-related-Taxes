import { describe, it, expect } from "vitest";
import { evaluateUnlistedStockV2 } from "@/lib/tax-engine/property-valuation/unlisted-orchestrator";
import type { UnlistedStockValuationInput } from "@/lib/tax-engine/types/unlisted-stock-valuation.types";

/**
 * 영업권 교재 사례 2건 — 3년 순손익액 → 가중평균(상증령 §59③ 준용 §56①) → §59② 영업권까지 오케스트레이터 경유 anchor.
 * `calcGoodwill` 단위 테스트(goodwill-sigma·case-3-net-asset-goodwill)는 가중평균을 직접 넣는다 —
 * 이 파일은 연도별 순손익액에서 가중평균을 만드는 단계(가중치 최근 연도 ×3, 결손 연도는 음수 그대로)까지 고정한다.
 */
type YearIncome = [year: string, taxableIncome: number];
const fy = ([year, taxableIncome]: YearIncome) => ({
  fiscalYearLabel: year,
  fiscalYearEndDate: new Date(`${year}-12-31`),
  taxableIncome,
});

const base = (
  evaluationDate: string,
  incomes: [YearIncome, YearIncome, YearIncome],
  netAssets: { bsTotalAssets: number; bsTotalLiabilities: number },
): UnlistedStockValuationInput => ({
  corpName: "영업권 사례",
  businessStartDate: new Date("2000-01-01"),
  evaluationDate: new Date(evaluationDate),
  faceValuePerShare: 5_000,
  totalShares: 50_000,
  ownedShares: 10_000,
  isRealEstateHeavy: false,
  fiscalYears: [fy(incomes[0]), fy(incomes[1]), fy(incomes[2])],
  capitalChanges: [],
  netAssetValueRaw: {
    bsTotalAssets: netAssets.bsTotalAssets,
    assetValuationDelta: 0,
    corpTaxReservedAmount: 0,
    paidInCapitalIncrease: 0,
    otherEarnedRights: 0,
    prepaidExpenses: 0,
    preGiftRetainedEarnings: 0,
    bsTotalLiabilities: netAssets.bsTotalLiabilities,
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
});

describe("영업권 교재 사례 — 3년 순손익액부터 영업권 평가액까지", () => {
  it("[GW-TB-1] 영업권 계산사례(상증기준 64-59-2) — 가중평균 90,000,000 · 초과이익 15,000,000 · 영업권 56,861,799(교재 56,861천원)", () => {
    // 2022년 50M ×3 + 2021년 150M ×2 + 2020년 90M ×1 = 540M ÷ 6 = 90M
    // 나 45M − 자기자본 300M × 10% 30M = 15M → Σ floor(15M ÷ 1.1ⁿ)(n=1~5, 해마다 원 미만 버림) = 56,861,799
    // 교재는 천원 미만을 버린 56,861천원(간편법 계수 3.79079로도 56,861,850 → 같은 천원 단위)
    const r = evaluateUnlistedStockV2(
      base(
        "2023-02-20",
        [
          ["2022", 50_000_000],
          ["2021", 150_000_000],
          ["2020", 90_000_000],
        ],
        { bsTotalAssets: 500_000_000, bsTotalLiabilities: 200_000_000 },
      ),
    );
    const gw = r.goodwillCalculation;
    expect(gw.weightedAvg3y).toBe(90_000_000);
    expect(gw.weightedAvgHalf).toBe(45_000_000);
    expect(gw.selfCapital).toBe(300_000_000);
    expect(gw.selfCapitalRate).toBe(30_000_000);
    expect(gw.annualExcessProfit).toBe(15_000_000);
    expect(gw.goodwillCalc).toBe(56_861_799);
    expect(gw.goodwillFinal).toBe(56_861_799);
    expect(gw.excludedByLaw).toBeUndefined();
  });

  it("[GW-TB-2] 별지 부표3 6.영업권 사례 6 — 3년 전 결손 △5,311,910 포함 가중평균 58,341,511 · 영업권 0(산식상 음수)", () => {
    // (76,842,660 ×3 + 62,416,500 ×2 − 5,311,910) ÷ 6 = 58,341,511.67 → 원 미만 버림
    // 나 29,170,755 − 마 48,935,170 = △19,764,415 → 0 (§55③ 배제 사유 아님)
    const r = evaluateUnlistedStockV2(
      base(
        "2024-01-20",
        [
          ["2023", 76_842_660],
          ["2022", 62_416_500],
          ["2021", -5_311_910],
        ],
        { bsTotalAssets: 1_000_000_000, bsTotalLiabilities: 510_648_300 },
      ),
    );
    const gw = r.goodwillCalculation;
    expect(gw.weightedAvg3y).toBe(58_341_511);
    expect(gw.weightedAvgHalf).toBe(29_170_755);
    expect(gw.selfCapital).toBe(489_351_700);
    expect(gw.selfCapitalRate).toBe(48_935_170);
    expect(gw.annualExcessProfit).toBe(0);
    expect(gw.goodwillFinal).toBe(0);
    expect(gw.excludedByLaw).toBeUndefined();
  });
});
