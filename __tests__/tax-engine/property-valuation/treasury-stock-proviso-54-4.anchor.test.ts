/**
 * U-22 (비상장주식 리뷰 2026-11-28) — 자기주식 일시보유 × 상증령 §54④ 3·5호.
 *
 * - 단서 신설(대통령령 제36131호, 2026.2.27.) 전 평가기준일: 3·5호는 무조건 순자산가치 → 자기참조 X = floor(A/(N−t)).
 * - 단서 시대: 「제1항 본문에 따라 평가한 가액이 1주당 순자산가치보다 낮은 경우로 한정」 →
 *   가중평균 자기참조 X_w < floor(A/(N−t))일 때만 순자산 자기참조.
 *
 * 시료(리뷰 실패 시나리오): A 1,800,000,000 · N 30,000 · t 6,000(일시보유) · 부동산과다 · ⑤ 20,000 · 보유 30,000주.
 *   종전: 3·5호를 무시하고 80% 자기참조 57,142 (총 1,714,260,000).
 *   법령: X_w = 50,000 < floor(1.8B/24,000) = 75,000 → 75,000 (총 2,250,000,000 · +535,740,000).
 */
import { describe, it, expect } from "vitest";
import { evaluateUnlistedStockV2 } from "@/lib/tax-engine/property-valuation/unlisted-orchestrator";
import type { UnlistedStockValuationInput } from "@/lib/tax-engine/types/unlisted-stock-valuation.types";

const N = 30_000;

function input(opts: {
  evaluationDate: string;
  perShareIncome: number; // 1주당 순손익액 — ⑤ = ×10
  reason?: UnlistedStockValuationInput["netAssetOnlyReason"];
  treasury?: boolean;
}): UnlistedStockValuationInput {
  const fy = opts.perShareIncome * N;
  return {
    corpName: "㈜자기주식",
    businessStartDate: new Date("2000-01-01"),
    evaluationDate: new Date(opts.evaluationDate),
    faceValuePerShare: 5_000,
    totalShares: N,
    ownedShares: N,
    isRealEstateHeavy: true,
    netAssetOnlyReason: opts.reason ?? "real_estate_80",
    fiscalYears: [
      { fiscalYearLabel: "Y-1", fiscalYearEndDate: new Date("2024-12-31"), taxableIncome: fy },
      { fiscalYearLabel: "Y-2", fiscalYearEndDate: new Date("2023-12-31"), taxableIncome: fy },
      { fiscalYearLabel: "Y-3", fiscalYearEndDate: new Date("2022-12-31"), taxableIncome: fy },
    ],
    capitalChanges: [],
    netAssetValueRaw: {
      bsTotalAssets: 2_000_000_000, assetValuationDelta: 0,
      corpTaxReservedAmount: 0, paidInCapitalIncrease: 0, otherEarnedRights: 0,
      prepaidExpenses: 0, preGiftRetainedEarnings: 0,
      bsTotalLiabilities: 200_000_000, corporateTaxPayable: 0,
      farmingSurtax: 0, localIncomeTax: 0, dividendPayable: 0,
      retirementProvision: 0, otherProvision: 0,
      reserveExcluded: 0, allowanceExcluded: 0, deferredTaxAdjustment: 0,
    },
    isContinuousLossLastThreeYears: false,
    capitalizationRate: 0.10,
    isMaxShareholder: false,
    companySize: "large",
    treasuryStock: opts.treasury === false ? undefined : { shares: 6_000, purpose: "temporary_holding" },
  };
}

describe("U-22 — 자기주식 일시보유 × §54④ 3·5호", () => {
  it("단서 시대(2026-06-01) · X_w 50,000 < 75,000 → 순자산 자기참조 75,000 · 총 2,250,000,000 (종전 57,142 · 1,714,260,000)", () => {
    const r = evaluateUnlistedStockV2(input({ evaluationDate: "2026-06-01", perShareIncome: 2_000 }));
    expect(r.netIncomePerShare).toBe(20_000);
    expect(r.goodwillCalculation.goodwillFinal).toBe(0);
    expect(r.weightedAvgPerShare).toBe(50_000);
    expect(r.finalPerShareValue).toBe(75_000);
    expect(r.netAssetFloorApplied).toBe(false);
    expect(r.totalValuation).toBe(2_250_000_000);
    expect(r.appliedRules.some((x) => x.includes("real_estate_80 단서 발동"))).toBe(true);
  });

  it("5호(stock_holding_80)도 같다", () => {
    const r = evaluateUnlistedStockV2(
      input({ evaluationDate: "2026-06-01", perShareIncome: 2_000, reason: "stock_holding_80" }),
    );
    expect(r.finalPerShareValue).toBe(75_000);
  });

  it("단서 시대 · X_w 131,818 ≥ 75,000 → 단서 미발동, 가중평균 자기참조 131,818 유지", () => {
    const r = evaluateUnlistedStockV2(input({ evaluationDate: "2026-06-01", perShareIncome: 20_000 }));
    expect(r.finalPerShareValue).toBe(131_818);
    expect(r.appliedRules.some((x) => x.includes("단서 발동"))).toBe(false);
  });

  it("단서 신설 전(2025-12-01) · X_w가 커도 무조건 순자산 자기참조 75,000", () => {
    const r = evaluateUnlistedStockV2(input({ evaluationDate: "2025-12-01", perShareIncome: 20_000 }));
    expect(r.finalPerShareValue).toBe(75_000);
    expect(r.appliedRules.some((x) => x.includes("단서 신설 전"))).toBe(true);
  });

  it("단서 신설 전(2025-12-01) · 리뷰 시료 → 75,000 (종전 57,142)", () => {
    const r = evaluateUnlistedStockV2(input({ evaluationDate: "2025-12-01", perShareIncome: 2_000 }));
    expect(r.finalPerShareValue).toBe(75_000);
  });

  it("사유 없음(본칙)은 불변 — 80% 자기참조 57,142", () => {
    const r = evaluateUnlistedStockV2({
      ...input({ evaluationDate: "2026-06-01", perShareIncome: 2_000 }),
      netAssetOnlyReason: undefined,
    });
    expect(r.finalPerShareValue).toBe(57_142);
    expect(r.netAssetFloorApplied).toBe(true);
  });
});
