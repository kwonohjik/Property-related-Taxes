import { describe, it, expect } from "vitest";
import { evaluateUnlistedStockV2 } from "@/lib/tax-engine/property-valuation/unlisted-orchestrator";
import type { UnlistedStockValuationInput } from "@/lib/tax-engine/types/unlisted-stock-valuation.types";

/**
 * 교재(회계사18) 문제19 「비상장주식 평가(1)」 — ㈜대한, 상속개시일 2026.7.1., 상속 주식 70,000주(총 100,000주).
 * 「상증법」§63 · 「상증령」§54·§55·§56 · 「상증규」§17·§17의2 (KoreanLaw 본문 대조, 2026-12-02).
 *
 * 손계산:
 *  · 순자산가액 = 자산 100억 − 개발비 5억(상증규 §17의2 2호 · 법인세법 시행령 §24①2호 바목 무형자산)
 *                 + 영업권 5억(상증령 §55③ — 문제가 «주어진 값»으로 줌)
 *                 − 부채 [50억 − 퇴직급여충당금 8억(§17의2 4호) + 퇴직금추계액 16억(§17의2 3호 다목; 8억 = 추계액의 50%)]
 *                 = 100억 − 58억 = 42억 → 1주당 42,000원.
 *  · 순손익액(상증령 §56④) = 소득금액 + 가산(환급금이자 = 법인세법 §18 4호) − 차감(법인세 등·§25 기업업무추진비·§28 지급이자)
 *      2025 650+5−150 = 505M(5,050원/주) · 2024 580−20−110 = 450M(4,500) · 2023 470−15−80 = 375M(3,750)
 *      가중평균 (5,050×3 + 4,500×2 + 3,750)/6 = 4,650원 → ÷10% = 순손익가치 46,500원.
 *  · 1주당 평가액 = (46,500×3 + 42,000×2)/5 = 44,700원 (하한 42,000×80% = 33,600 미적용, 부동산과다 아님 3:2).
 *  · 70,000주 × 44,700 = 3,129,000,000원 → 일반기업 최대주주 할증 20%(상증법 §63③): 53,640원/주 → 3,754,800,000원.
 *
 * ⚠️ 엔진은 영업권을 입력받지 않고 §59②로 자체 산출한다. 이 자료로는 초과이익이 음수(나 232.5M < 마 370M)라
 *    영업권 0원 → 순자산 37억(37,000원/주) → 평가 42,700 → 할증 51,240 → 3,586,800,000원.
 *    교재의 «영업권 5억»을 재현하려면 ② 평가차액 칸에 5억을 넣는다([Q19-GW]).
 */
const input = (deltaWon: number, size: "small" | "large" = "large"): UnlistedStockValuationInput => ({
  corpName: "㈜대한",
  businessStartDate: new Date("2011-01-01"),
  evaluationDate: new Date("2026-07-01"),
  faceValuePerShare: 5_000,
  totalShares: 100_000,
  ownedShares: 70_000,
  isRealEstateHeavy: false,
  fiscalYears: [
    { fiscalYearLabel: "2025", fiscalYearEndDate: new Date("2025-12-31"), taxableIncome: 650_000_000, addRefundInterest: 5_000_000, subCorporateTax: 150_000_000 },
    { fiscalYearLabel: "2024", fiscalYearEndDate: new Date("2024-12-31"), taxableIncome: 580_000_000, subEntertainmentExcess: 20_000_000, subCorporateTax: 110_000_000 },
    { fiscalYearLabel: "2023", fiscalYearEndDate: new Date("2023-12-31"), taxableIncome: 470_000_000, subInterestPayment: 15_000_000, subCorporateTax: 80_000_000 },
  ],
  capitalChanges: [],
  netAssetValueRaw: {
    bsTotalAssets: 10_000_000_000,
    assetValuationDelta: deltaWon,
    corpTaxReservedAmount: 0,
    paidInCapitalIncrease: 0,
    otherEarnedRights: 0,
    prepaidExpenses: 500_000_000, // 개발비 — 자산 차감
    preGiftRetainedEarnings: 0,
    bsTotalLiabilities: 5_000_000_000,
    corporateTaxPayable: 0,
    farmingSurtax: 0,
    localIncomeTax: 0,
    dividendPayable: 0,
    retirementProvision: 1_600_000_000, // 퇴직금추계액 = 8억 ÷ 50% — 부채 가산
    otherProvision: 0,
    reserveExcluded: 0,
    allowanceExcluded: 800_000_000, // 퇴직급여충당금 계상액 — 부채 차감
    deferredTaxAdjustment: 0,
  },
  isContinuousLossLastThreeYears: false,
  capitalizationRate: 0.1,
  isMaxShareholder: true,
  companySize: size,
});

describe("교재 문제19 비상장주식 평가(1) — 손계산 anchor", () => {
  it("[Q19-NI] 사업연도별 순손익액 505M/450M/375M → 1주당 5,050/4,500/3,750 → 가중평균 4,650 → 순손익가치 46,500", () => {
    const r = evaluateUnlistedStockV2(input(0));
    expect(r.fiscalYearBreakdowns.map((f) => f.adjustedNetIncome)).toEqual([505_000_000, 450_000_000, 375_000_000]);
    expect(r.fiscalYearBreakdowns.map((f) => f.perShareNetIncome)).toEqual([5_050, 4_500, 3_750]);
    expect(r.weightedNetIncomePerShare).toBe(4_650);
    expect(r.netIncomePerShare).toBe(46_500);
  });

  it("[Q19-ANS] 영업권 5억(문제의 주어진 값)을 평가차액으로 반영 — 순자산 42,000 · 평가 44,700 · 할증 53,640 · 3,754,800,000", () => {
    const r = evaluateUnlistedStockV2(input(500_000_000));
    expect(r.netAssetTotal).toBe(4_200_000_000);
    expect(r.netAssetPerShare).toBe(42_000);
    expect(r.netIncomePerShare).toBe(46_500);
    expect(r.weightedAvgPerShare).toBe(44_700);
    expect(r.netAssetFloor80).toBe(33_600);
    expect(r.finalPerShareValue).toBe(44_700);
    expect(r.premiumPerShare).toBe(53_640);
    expect(r.totalValuation).toBe(3_754_800_000);
  });

  it("[Q19-GW] 영업권을 §59②로 자체 산출하면 0원 — 순자산 37,000 · 평가 42,700 · 할증 51,240 · 3,586,800,000 (교재 5억과 다름)", () => {
    const r = evaluateUnlistedStockV2(input(0));
    expect(r.goodwillCalculation.weightedAvg3y).toBe(465_000_000);
    expect(r.goodwillCalculation.selfCapital).toBe(3_700_000_000);
    expect(r.goodwillCalculation.goodwillFinal).toBe(0); // 가중평균×50% 232.5M < 자기자본×10% 370M
    expect(r.netAssetPerShare).toBe(37_000);
    expect(r.weightedAvgPerShare).toBe(42_700);
    expect(r.premiumPerShare).toBe(51_240);
    expect(r.totalValuation).toBe(3_586_800_000);
  });

  it("[Q19-PREM] 할증 전 총액 3,129,000,000 (44,700 × 70,000) — 중소기업이면 할증 배제로 이 값", () => {
    const r = evaluateUnlistedStockV2(input(500_000_000, "small"));
    expect(r.finalPerShareForReporting).toBe(44_700);
    expect(r.totalValuation).toBe(3_129_000_000);
  });
});
