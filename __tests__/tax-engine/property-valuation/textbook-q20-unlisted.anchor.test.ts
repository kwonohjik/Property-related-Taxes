import { describe, it, expect } from "vitest";
import { evaluateUnlistedStockV2 } from "@/lib/tax-engine/property-valuation/unlisted-orchestrator";
import type { UnlistedStockValuationInput } from "@/lib/tax-engine/types/unlisted-stock-valuation.types";

/**
 * 교재(회계사21) 문제20 「비상장주식 평가(2)」 — ㈜한국(제조업), 상속개시일 2026.6.15., 상속 주식 50,000주(총 125,000주 · 40% · 최대주주).
 * 「상증법」§63 · 「상증령」§54·§55·§56 · 「상증규」§17의2 — 문제19 anchor와 같은 조문 체계.
 *
 * 손계산(교재 해답 883쪽과 칸 단위 일치):
 *  · 수정 전 순자산가치 7,000M(선급비용 100M·영업권 평가액 1,000M·수선충당금 600M·퇴직급여충당금 1,200M 반영됨)
 *      − 선급비용 100M(상증규 §17의2 2호) + 수선충당금 600M·퇴직급여충당금 1,200M(§17의2 4호 — 부채에서 제외)
 *      − 퇴직급여추계액 1,200M(§17의2 3호 다목 — 부채에 가산) = 7,500M → 1주당 60,000원.
 *  · 순손익액 300M/200M/140M → 1주당 2,400/1,600/1,120 → 가중평균 1,920 → ÷10% = 순손익가치 19,200원.
 *  · 1주당 평가액 = Max[(19,200×3 + 60,000×2)/5 = 35,520, 60,000×80% = 48,000] = 48,000원(상증령 §54① 단서 하한).
 *  · 최대주주 할증 20%(상증법 §63③, 교재가 할증률 20% 제시 = 일반기업): 57,600원 × 50,000주 = 2,880,000,000원.
 *
 * 입력 구성: 교재는 순자산 합계만 준다 → 부채를 두 충당금 1,800M로, 자산을 그에 맞춰 8,800M로 둔다(결과는 차액에만 의존).
 * ⚠️ 문제19와 같은 사안: 교재의 «영업권 평가액 1,000M»은 주어진 값이다. 엔진은 영업권을 §59②로 자체 산출하므로
 *    장부 자산에서 1,000M을 빼고 ② 평가차액 칸으로 넣어 재현한다([Q20-ANS]). 자료 그대로 자체 산출하면
 *    가중평균 240M×50% = 120M < 자기자본 6,500M×10% = 650M → 영업권 0원([Q20-GW]).
 */
const input = (goodwillAsDeltaWon: number, size: "small" | "large" = "large"): UnlistedStockValuationInput => ({
  corpName: "㈜한국",
  businessStartDate: new Date("2011-01-01"),
  evaluationDate: new Date("2026-06-15"),
  faceValuePerShare: 5_000,
  totalShares: 125_000,
  ownedShares: 50_000,
  isRealEstateHeavy: false,
  fiscalYears: [
    { fiscalYearLabel: "2025", fiscalYearEndDate: new Date("2025-12-31"), taxableIncome: 300_000_000 },
    { fiscalYearLabel: "2024", fiscalYearEndDate: new Date("2024-12-31"), taxableIncome: 200_000_000 },
    { fiscalYearLabel: "2023", fiscalYearEndDate: new Date("2023-12-31"), taxableIncome: 140_000_000 },
  ],
  capitalChanges: [],
  netAssetValueRaw: {
    bsTotalAssets: 7_800_000_000, // 자산 8,800M − 영업권 1,000M(② 평가차액으로 분리)
    assetValuationDelta: goodwillAsDeltaWon,
    corpTaxReservedAmount: 0,
    paidInCapitalIncrease: 0,
    otherEarnedRights: 0,
    prepaidExpenses: 100_000_000, // 선급비용 — 자산 차감
    preGiftRetainedEarnings: 0,
    bsTotalLiabilities: 1_800_000_000, // 수선충당금 600M + 퇴직급여충당금 1,200M
    corporateTaxPayable: 0,
    farmingSurtax: 0,
    localIncomeTax: 0,
    dividendPayable: 0,
    retirementProvision: 1_200_000_000, // 퇴직급여추계액 — 부채 가산
    otherProvision: 0,
    reserveExcluded: 0,
    allowanceExcluded: 1_800_000_000, // 수선충당금 + 퇴직급여충당금 — 부채 차감
    deferredTaxAdjustment: 0,
  },
  isContinuousLossLastThreeYears: false,
  capitalizationRate: 0.1,
  isMaxShareholder: true,
  companySize: size,
});

describe("교재 문제20 비상장주식 평가(2) — 손계산 anchor", () => {
  it("[Q20-NI] 순손익액 300M/200M/140M → 1주당 2,400/1,600/1,120 → 가중평균 1,920 → 순손익가치 19,200", () => {
    const r = evaluateUnlistedStockV2(input(0));
    expect(r.fiscalYearBreakdowns.map((f) => f.adjustedNetIncome)).toEqual([300_000_000, 200_000_000, 140_000_000]);
    expect(r.fiscalYearBreakdowns.map((f) => f.perShareNetIncome)).toEqual([2_400, 1_600, 1_120]);
    expect(r.weightedNetIncomePerShare).toBe(1_920);
    expect(r.netIncomePerShare).toBe(19_200);
  });

  it("[Q20-ANS] 영업권 1,000M(주어진 값)을 평가차액으로 반영 — 순자산 60,000 · 가중 35,520 < 하한 48,000 · 할증 57,600 · 2,880,000,000", () => {
    const r = evaluateUnlistedStockV2(input(1_000_000_000));
    expect(r.netAssetTotal).toBe(7_500_000_000);
    expect(r.netAssetPerShare).toBe(60_000);
    expect(r.netIncomePerShare).toBe(19_200);
    expect(r.weightedAvgPerShare).toBe(35_520);
    expect(r.netAssetFloor80).toBe(48_000);
    expect(r.finalPerShareValue).toBe(48_000);
    expect(r.premiumPerShare).toBe(57_600);
    expect(r.totalValuation).toBe(2_880_000_000);
  });

  it("[Q20-GW] 영업권을 §59②로 자체 산출하면 0원 — 순자산 52,000 · 하한 41,600 · 할증 49,920 · 2,496,000,000 (교재 1,000M과 다름)", () => {
    const r = evaluateUnlistedStockV2(input(0));
    expect(r.goodwillCalculation.weightedAvg3y).toBe(240_000_000);
    expect(r.goodwillCalculation.selfCapital).toBe(6_500_000_000);
    expect(r.goodwillCalculation.goodwillFinal).toBe(0); // 가중평균×50% 120M < 자기자본×10% 650M
    expect(r.netAssetPerShare).toBe(52_000);
    expect(r.weightedAvgPerShare).toBe(32_320);
    expect(r.finalPerShareValue).toBe(41_600);
    expect(r.premiumPerShare).toBe(49_920);
    expect(r.totalValuation).toBe(2_496_000_000);
  });

  it("[Q20-PREM] 할증 전 총액 2,400,000,000 (48,000 × 50,000) — 중소기업이면 할증 배제로 이 값", () => {
    const r = evaluateUnlistedStockV2(input(1_000_000_000, "small"));
    expect(r.finalPerShareForReporting).toBe(48_000);
    expect(r.totalValuation).toBe(2_400_000_000);
  });
});
