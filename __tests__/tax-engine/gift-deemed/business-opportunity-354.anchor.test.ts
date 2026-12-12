/**
 * §45의4 — 기획재정부 재산세제과-354(2025.4.16.): 개시사업연도 이익이 0보다 크지 않더라도 개시사업연도부터 정산사업연도까지 발생한
 * 실제 이익(정산증여의제이익)이 0보다 크면 법 §45의4①③에 따라 정산증여의제이익에 증여세를 과세한다(KoreanLaw MCP 2026-12-12 원문 확인).
 *
 * 당초 계산에서 증여의제이익이 0원이면 사유에 이 안내를 붙이고(이익 0 이하 = 회신 그대로, 이익은 있으나 0원 = «확인 필요» 구분),
 * 정산 경로는 당초 0원이어도 정산증여의제이익에 과세한다(엔진 실측 — 손계산 일치).
 */
import { describe, expect, it } from "vitest";
import { calcBusinessOpportunityGift } from "@/lib/tax-engine/gift-deemed/business-opportunity";
import { boZeroInitialNotice } from "@/lib/tax-engine/gift-deemed/business-opportunity-settlement";
import type { BusinessOpportunityInput, BusinessOpportunityYear } from "@/lib/tax-engine/gift-deemed/gift-deemed-input-phase3";

const pct = (p: number) => ({ numer: p * 100, denom: 10_000 });
const year = (end: string, profit: number, corpTaxComputed: number, corpIncome: number): BusinessOpportunityYear => ({
  fiscalYearEndDate: end,
  months: 12,
  divisionProfit: profit,
  corpTaxComputed,
  corpTaxCredits: 0,
  corpIncome,
});
const base = (over: Partial<BusinessOpportunityInput> = {}): BusinessOpportunityInput => ({
  fiscalYearEndDate: "2024-12-31",
  fiscalYearMonths: 12,
  profitMode: "division",
  divisionProfit: 0,
  corpTaxComputed: 0,
  corpTaxCredits: 0,
  corpIncome: 0,
  doneeRatio: pct(40),
  groupRatio: pct(40),
  providerRelated: true,
  providerIsSme: false,
  providerOwnedByBeneficiary50: false,
  provisionMethodMet: true,
  ...over,
});
const NOTICE_A = boZeroInitialNotice(0);
const NOTICE_B = boZeroInitialNotice(1);

describe("재산세제과-354 안내 — 당초 증여의제이익 0원", () => {
  it("Z-1 개시사업연도 이익 0 → 증여세 미적용 + 회신 그대로의 안내(정산 때 과세)", () => {
    const r = calcBusinessOpportunityGift(base());
    expect(r.applied).toBe(false);
    expect(r.deemedGiftValue).toBe(0);
    expect(r.exclusionReason).toContain("증여의제이익이 없습니다");
    expect(r.exclusionReason).toContain(NOTICE_A);
    expect(r.exclusionReason).toContain("재산세제과-354");
    expect(r.exclusionReason).toContain("정산 신고");
    expect(r.exclusionReason).not.toContain("확인이 필요합니다");
  });

  it("Z-2 개시사업연도 손실(이익 < 0)도 같은 안내", () => {
    const r = calcBusinessOpportunityGift(base({ divisionProfit: -100_000_000, corpIncome: 1_000_000_000 }));
    expect(r.applied).toBe(false);
    expect(r.exclusionReason).toContain(NOTICE_A);
  });

  it("Z-3 이익은 있으나 법인세 상당액 ≥ 지분 이익이라 0원 → «확인 필요» 구분(회신은 이익 0 이하만 다룸)", () => {
    // 이익 10억 × 40% = 4억, 법인세 상당액: 산출세액 4.5억 × (10억 ÷ 20억) = 2.25억 → 아니므로 더 크게: 산출세액 10억 → 5억 ≥ 4억
    const r = calcBusinessOpportunityGift(base({ divisionProfit: 1_000_000_000, corpTaxComputed: 1_000_000_000, corpIncome: 2_000_000_000 }));
    expect(r.applied).toBe(false);
    expect(r.businessOpportunityDetail!.profit).toBe(1_000_000_000);
    expect(r.exclusionReason).toContain(NOTICE_B);
    expect(r.exclusionReason).toContain("확인이 필요합니다");
    expect(r.exclusionReason).not.toContain(NOTICE_A);
  });

  it("Z-4 과세요건을 충족하지 못해 제외되는 경우에는 이 안내를 붙이지 않는다", () => {
    for (const over of [
      { groupRatio: pct(29), doneeRatio: pct(29) },
      { providerRelated: false },
      { providerIsSme: true },
      { providerOwnedByBeneficiary50: true },
      { provisionMethodMet: false },
    ] satisfies Partial<BusinessOpportunityInput>[]) {
      const r = calcBusinessOpportunityGift(base(over));
      expect(r.applied).toBe(false);
      expect(r.exclusionReason).not.toContain("재산세제과-354");
    }
  });

  it("Z-5 당초 증여의제이익이 있으면(과세) 사유 자체가 없다", () => {
    const r = calcBusinessOpportunityGift(base({ divisionProfit: 1_000_000_000, corpTaxComputed: 200_000_000, corpIncome: 2_000_000_000 }));
    expect(r.applied).toBe(true);
    expect(r.exclusionReason).toBeUndefined();
  });
});

describe("재산세제과-354 — 정산 경로는 당초 0원이어도 정산증여의제이익에 과세", () => {
  // 개시 2024(이익 0) · 2025·2026 각 이익 15억·산출세액 2억·각 사업연도 소득 30억 · 수증자 40% · 제공일 2024.3.1.
  const UP = [year("2025-12-31", 1_500_000_000, 200_000_000, 3_000_000_000), year("2026-12-31", 1_500_000_000, 200_000_000, 3_000_000_000)];
  const settle = (years: BusinessOpportunityYear[]) =>
    base({ settlement: { provisionDate: "2024-03-01", years, initialDeemedValue: 0, initialTaxPaid: 0, filedOnTime: true } });

  it("Z-6 손계산: (이익 합계 30억 × 40%) − 법인세 상당액(15억/30억 × 2억 = 1억씩 2년) = 12억 − 2억 = 10억 → 세액 10억×30%−6천만 = 2.4억, 신고세액공제 3% → 추가 납부 232,800,000", () => {
    const r = calcBusinessOpportunityGift(settle(UP));
    const s = r.businessOpportunityDetail!.settlement!;
    expect(r.applied).toBe(true);
    expect(r.deemedGiftValue).toBe(1_000_000_000);
    expect(s.initialDeemedValue).toBe(0);
    expect(s.profitTotal).toBe(3_000_000_000);
    expect(s.shareProfitTotal).toBe(1_200_000_000);
    expect(s.corpTaxEquivalentTotal).toBe(200_000_000);
    expect(s.settlementValue).toBe(1_000_000_000);
    expect(s.computedTax).toBe(240_000_000);
    expect(s.additionalTax).toBe(232_800_000);
    expect(s.refundTax).toBe(0);
  });

  it("Z-7 개시사업연도도 정산 기간도 이익이 없으면 정산증여의제이익 0 — 과세 없음(추가 납부 0)", () => {
    const r = calcBusinessOpportunityGift(settle([year("2025-12-31", 0, 0, 0), year("2026-12-31", 0, 0, 0)]));
    expect(r.applied).toBe(true);
    expect(r.deemedGiftValue).toBe(0);
    expect(r.businessOpportunityDetail!.settlement!.additionalTax).toBe(0);
  });
});
