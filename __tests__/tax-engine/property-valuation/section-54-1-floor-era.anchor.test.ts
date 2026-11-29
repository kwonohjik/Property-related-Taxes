/**
 * U-19 (비상장주식 리뷰 2026-11-28) — 상증령 §54① 단서(순자산가치 하한) 평가기준일 연혁.
 *
 * - 부칙 <제27835호, 2017.2.7.> 제1조 단서: §54① 단서는 2017.4.1.부터 시행 → 그 전은 하한 없음.
 * - 같은 부칙 제7조: 2017.4.1.~2018.3.31. 상속개시·증여분은 100분의 80을 100분의 70으로 한다.
 * - 2018.4.1. 이후 80%. 날짜를 모르면 80%(종전 동작).
 * (KoreanLaw MST 191562 부칙 원문 실독 2026-11-29)
 *
 * 시료: 자산 5억·부채 0·10,000주·3년 순손익 0 → ④ 50,000 · ⑤ 0 · 가중평균 20,000.
 *   종전(연혁 없음): 모든 날짜 final 40,000 · 총 400,000,000.
 */
import { describe, it, expect } from "vitest";
import { evaluateUnlistedStockV2 } from "@/lib/tax-engine/property-valuation/unlisted-orchestrator";
import { calcUnlistedStockPerShareValue } from "@/lib/tax-engine/property-valuation-stock";
import { solveSelfReferentialValuation } from "@/lib/tax-engine/property-valuation/treasury-stock";
import { solveCrossHolding } from "@/lib/tax-engine/property-valuation/cross-holding-equations";
import { resolveSection54_1FloorRate } from "@/lib/tax-engine/property-valuation/section-54-1-floor-era";
import { section54_1EraNotices } from "@/lib/tax-engine/property-valuation/section-54-1-floor-era";
import { evaluateAllEstateItems } from "@/lib/tax-engine/property-valuation";
import type { UnlistedStockValuationInput } from "@/lib/tax-engine/types/unlisted-stock-valuation.types";
import type { UnlistedStockData } from "@/lib/tax-engine/types/inheritance-gift.types";
import type { EstateItem } from "@/lib/tax-engine/types/inheritance-gift.types";

const v2 = (evaluationDate: string): UnlistedStockValuationInput => ({
  corpName: "㈜하한",
  businessStartDate: new Date("2000-01-01"),
  evaluationDate: new Date(evaluationDate),
  faceValuePerShare: 5_000,
  totalShares: 10_000,
  ownedShares: 10_000,
  isRealEstateHeavy: false,
  fiscalYears: [
    { fiscalYearLabel: "Y-1", fiscalYearEndDate: new Date("2015-12-31"), taxableIncome: 0 },
    { fiscalYearLabel: "Y-2", fiscalYearEndDate: new Date("2014-12-31"), taxableIncome: 0 },
    { fiscalYearLabel: "Y-3", fiscalYearEndDate: new Date("2013-12-31"), taxableIncome: 0 },
  ],
  capitalChanges: [],
  netAssetValueRaw: {
    bsTotalAssets: 500_000_000, assetValuationDelta: 0,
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
});

const v1: UnlistedStockData = {
  totalShares: 10_000,
  ownedShares: 10_000,
  weightedNetIncome: 0,
  netIncomeY1: 0,
  netIncomeY2: 0,
  netIncomeY3: 0,
  capitalizationRate: 0.1,
  netAssetValue: 500_000_000,
};

describe("U-19 — §54① 단서 하한율 연혁", () => {
  it("경계: 2017-03-31 없음 · 2017-04-01 70% · 2018-03-31 70% · 2018-04-01 80% · 날짜 없음 80%", () => {
    expect(resolveSection54_1FloorRate(new Date("2017-03-31"))).toBe(0);
    expect(resolveSection54_1FloorRate(new Date("2017-04-01"))).toBe(0.7);
    expect(resolveSection54_1FloorRate(new Date("2018-03-31"))).toBe(0.7);
    expect(resolveSection54_1FloorRate(new Date("2018-04-01"))).toBe(0.8);
    expect(resolveSection54_1FloorRate(undefined)).toBe(0.8);
  });

  it("V2 2016-06-01: 하한 없음 → 가중평균 20,000 · 총 200,000,000 (종전 400,000,000 — 2억 과대)", () => {
    const r = evaluateUnlistedStockV2(v2("2016-06-01"));
    expect(r.netAssetPerShare).toBe(50_000);
    expect(r.weightedAvgPerShare).toBe(20_000);
    expect(r.netAssetFloorRate).toBe(0);
    expect(r.netAssetFloor80).toBe(0);
    expect(r.netAssetFloorApplied).toBe(false);
    expect(r.finalPerShareValue).toBe(20_000);
    expect(r.totalValuation).toBe(200_000_000);
    // 2018.2.13. 전 — §54④ 호 구성 차이 확인 필요 고지
    expect(r.warnings.some((w) => w.includes("확인 필요") && w.includes("2018.2.13."))).toBe(true);
  });

  it("V2 2017-10-01: 70% 하한 35,000 · 총 350,000,000 (종전 400,000,000 — 5천만 과대)", () => {
    const r = evaluateUnlistedStockV2(v2("2017-10-01"));
    expect(r.netAssetFloorRate).toBe(0.7);
    expect(r.netAssetFloor80).toBe(35_000);
    expect(r.netAssetFloorApplied).toBe(true);
    expect(r.finalPerShareValue).toBe(35_000);
    expect(r.totalValuation).toBe(350_000_000);
    expect(r.appliedRules).toContain("§54① 단서 — 70% 하한 발동");
  });

  it("V2 2026-06-01: 80% 하한 40,000 · 총 400,000,000 (불변) · 연혁 고지 없음", () => {
    const r = evaluateUnlistedStockV2(v2("2026-06-01"));
    expect(r.netAssetFloorRate).toBe(0.8);
    expect(r.finalPerShareValue).toBe(40_000);
    expect(r.totalValuation).toBe(400_000_000);
    expect(r.warnings.some((w) => w.includes("2018.2.13."))).toBe(false);
  });

  it("V1 간편평가도 같은 율: 2016 20,000 · 2017-10 35,000 · 2026 40,000 · 날짜 없음 40,000", () => {
    expect(calcUnlistedStockPerShareValue(v1, false, new Date("2016-06-01")).perShareFinalValue).toBe(20_000);
    const r17 = calcUnlistedStockPerShareValue(v1, false, new Date("2017-10-01"));
    expect(r17.perShareMinRate).toBe(0.7);
    expect(r17.perShareMinValue).toBe(35_000);
    expect(r17.perShareFinalValue).toBe(35_000);
    expect(calcUnlistedStockPerShareValue(v1, false, new Date("2026-06-01")).perShareFinalValue).toBe(40_000);
    expect(calcUnlistedStockPerShareValue(v1, false).perShareFinalValue).toBe(40_000);
  });

  it("V1 세액 경로 evaluateAllEstateItems warnings에도 V2와 같은 연혁 고지 (리뷰 후속 — 종전 [])", () => {
    const it1 = {
      id: "v1", category: "unlisted_stock", name: "간편", unlistedValuationMode: "simple", unlistedStockData: v1,
    } as unknown as EstateItem;
    const w17 = evaluateAllEstateItems([it1], "2017-10-01")[0];
    expect(w17.valuatedAmount).toBe(350_000_000);
    expect(w17.warnings).toEqual(section54_1EraNotices(new Date("2017-10-01")));
    expect(w17.warnings.some((w) => w.includes("100분의 70"))).toBe(true);
    expect(w17.warnings.some((w) => w.startsWith("확인 필요") && w.includes("2018.2.13."))).toBe(true);
    const w16 = evaluateAllEstateItems([it1], "2016-06-01")[0];
    expect(w16.valuatedAmount).toBe(200_000_000);
    expect(w16.warnings.some((w) => w.includes("2017.4.1. 전"))).toBe(true);
    // 2018-03-31: 70%지만 §54④ 현행 호 구성(2018.2.13.~) → 호 구성 고지 없음
    const w18 = evaluateAllEstateItems([it1], "2018-03-31")[0].warnings;
    expect(w18.some((w) => w.includes("100분의 70"))).toBe(true);
    expect(w18.some((w) => w.includes("2018.2.13."))).toBe(false);
    expect(evaluateAllEstateItems([it1], "2026-06-01")[0].warnings).toEqual([]);
    // 명시 시가가 있으면 §54 경로가 아니므로 고지하지 않는다
    expect(evaluateAllEstateItems([{ ...it1, marketValue: 1_000 } as EstateItem], "2017-10-01")[0].warnings).toEqual([]);
  });

  it("자기주식 일시보유 자기참조(p=0, A=1.8B·N=30,000·t=6,000): 70% → floor(floor(10A/(10N−7t)) × 0.7) = 48,836 · 하한 없음 → 26,086", () => {
    const base = {
      netAssetTotal: 1_800_000_000, treasuryShares: 6_000, totalShares: 30_000,
      netIncomeValuePerShare: 0, isRealEstateHeavy: false, netAssetOnly: false,
    };
    const r70 = solveSelfReferentialValuation({ ...base, floorRate: 0.7 });
    expect(r70.floor80Applied).toBe(true);
    expect(r70.floor80NetAssetValue).toBe(69_767);
    expect(r70.finalPerShareValue).toBe(48_836);
    const r0 = solveSelfReferentialValuation({ ...base, floorRate: 0 });
    expect(r0.floor80Applied).toBe(false);
    expect(r0.finalPerShareValue).toBe(26_086);
    // 80%는 기존 C-05 값 그대로
    expect(solveSelfReferentialValuation({ ...base, floorRate: 0.8 }).finalPerShareValue).toBe(57_142);
  });

  it("상호출자 비순환 노드(ρ=0·α=10,000): 70% 7,000 · 하한 없음 가중평균 4,000 · 80% 8,000", () => {
    const B = {
      corpId: "B", corpName: "B", netAssetExStock: 10_000_000, totalLiabilities: 0,
      issuedShares: 1_000, netIncomePerShare: 0, isRealEstateHeavy: false,
      valuationBasis: "weighted" as const, heldShares: {}, premiumOnHeld: false, premiumRate: 0,
    };
    expect(solveCrossHolding([B], 0.7).perShareSupplementary.B).toBe(7_000);
    expect(solveCrossHolding([B], 0).perShareSupplementary.B).toBe(4_000);
    expect(solveCrossHolding([B], 0.8).perShareSupplementary.B).toBe(8_000);
  });
});

describe("범위 밖 ③ — 세액 경로 breakdown ⑥ note 하한율 (종전 율과 무관하게 「80% 하한 발동」)", () => {
  const note = (date: string) => {
    const [r] = evaluateAllEstateItems([
      { id: "s-1", category: "unlisted_stock", name: "㈜하한", unlistedValuationMode: "formal", unlistedStockValuationV2: v2(date) } as EstateItem,
    ]);
    return r.breakdown.find((b) => b.label === "1주당 평가액 ⑥")?.note;
  };
  it("2017-10-01 → 「70% 하한 발동」 · 2026-06-01 → 「80% 하한 발동」 · 2016-06-01 하한 없음 → 「가중평균 본칙」", () => {
    expect(note("2017-10-01")).toBe("70% 하한 발동");
    expect(note("2026-06-01")).toBe("80% 하한 발동");
    expect(note("2016-06-01")).toBe("가중평균 본칙");
  });
});
