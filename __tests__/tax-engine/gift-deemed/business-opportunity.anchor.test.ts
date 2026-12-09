/**
 * §45의4 사업기회 제공 증여의제 — 법 계산식 손계산 anchor.
 * 근거: 법 §45의4① · 영 §34의4③④⑤⑦⑧ · 상증칙 §10의9② · 별지 제10호의4서식 부표3 ㉑·㉖.
 */
import { describe, expect, it } from "vitest";
import { calcBusinessOpportunityGift, businessOpportunityEraBlock } from "@/lib/tax-engine/gift-deemed/business-opportunity";
import { calcDeemedGift } from "@/lib/tax-engine/gift-deemed/router";
import type { BusinessOpportunityInput } from "@/lib/tax-engine/gift-deemed/types";

const pct = (p: number) => ({ numer: p * 100, denom: 10_000 });

function base(over: Partial<BusinessOpportunityInput> = {}): BusinessOpportunityInput {
  return {
    fiscalYearEndDate: "2024-12-31",
    fiscalYearMonths: 12,
    profitMode: "division",
    divisionProfit: 1_000_000_000,
    corpTaxComputed: 200_000_000,
    corpTaxCredits: 0,
    corpIncome: 2_000_000_000,
    doneeRatio: pct(40),
    groupRatio: pct(40),
    providerRelated: true,
    providerIsSme: false,
    providerOwnedByBeneficiary50: false,
    provisionMethodMet: true,
    ...over,
  };
}

describe("§45의4 당초 증여의제이익 — 손계산", () => {
  it("BO-1 이익 10억·40%·법인세 2억×(10억/20억)=1억 → (4억 − 1억) × 12/12 × 3 = 9억", () => {
    const r = calcBusinessOpportunityGift(base());
    expect(r.applied).toBe(true);
    expect(r.businessOpportunityDetail?.shareProfit).toBe(400_000_000);
    expect(r.businessOpportunityDetail?.corpTaxEquivalent).toBe(100_000_000);
    expect(r.deemedGiftValue).toBe(900_000_000);
    expect(r.aggExclClass).toBe("deemed_profit");
    expect(r.aggregationExcluded).toBe(true);
    expect(r.appliedLawDate).toBe("2024-12-31");
  });

  it("BO-2 개시사업연도 6개월 → 3억 ÷ 6 × 12 × 3 = 18억", () => {
    expect(calcBusinessOpportunityGift(base({ fiscalYearMonths: 6, fiscalYearEndDate: "2024-12-31" })).deemedGiftValue).toBe(
      1_800_000_000,
    );
  });

  it("BO-3 배당소득 공제 — 5천만 × 9억 ÷ (10억 × 40%) = 112,500,000 → 787,500,000", () => {
    const r = calcBusinessOpportunityGift(base({ dividendIncome: 50_000_000, distributableProfit: 1_000_000_000 }));
    expect(r.businessOpportunityDetail?.dividendDeduction).toBe(112_500_000);
    expect(r.deemedGiftValue).toBe(787_500_000);
  });

  it("BO-4 배당 공제가 증여의제이익을 넘으면 0 (영 §34의4⑤ 괄호)", () => {
    const r = calcBusinessOpportunityGift(base({ dividendIncome: 500_000_000, distributableProfit: 1_000_000_000 }));
    expect(r.deemedGiftValue).toBe(0);
    expect(r.applied).toBe(false);
  });

  it("BO-5 법인세 비율 상한 1 — 이익 ≥ 각 사업연도 소득이면 법인세 순액 전액", () => {
    const r = calcBusinessOpportunityGift(base({ corpIncome: 800_000_000 }));
    expect(r.businessOpportunityDetail?.corpTaxEquivalent).toBe(200_000_000);
    expect(r.businessOpportunityDetail?.corpTaxRatioCapped).toBe(true);
    expect(r.deemedGiftValue).toBe(600_000_000);
  });

  it("BO-6 공제·감면 차감 — (2억 − 5천만) × 0.5 = 7,500만 → (4억 − 7,500만) × 3 = 975,000,000", () => {
    expect(calcBusinessOpportunityGift(base({ corpTaxCredits: 50_000_000 })).deemedGiftValue).toBe(975_000_000);
  });

  it("BO-7 매출액 비율 안분(상증칙 §10의9②) — 전체 30억 × 40억/120억 = 10억 → 9억", () => {
    const r = calcBusinessOpportunityGift(
      base({ profitMode: "sales_ratio", divisionProfit: undefined, totalOperatingProfit: 3_000_000_000, divisionSales: 4_000_000_000, totalSales: 12_000_000_000 }),
    );
    expect(r.businessOpportunityDetail?.profit).toBe(1_000_000_000);
    expect(r.deemedGiftValue).toBe(900_000_000);
  });

  it("BO-8 지배주주등이 여럿 — 법인세 상당액은 지분율을 곱하지 않고 전액 차감 + 고지 플래그", () => {
    const r = calcBusinessOpportunityGift(base({ doneeRatio: pct(20), groupRatio: pct(60) }));
    // (10억 × 20% − 1억) × 3 = 3억
    expect(r.deemedGiftValue).toBe(300_000_000);
    expect(r.businessOpportunityDetail?.multipleMembers).toBe(true);
  });

  it("BO-9 router 경유 동일", () => {
    expect(calcDeemedGift({ type: "business_opportunity", ...base() }).deemedGiftValue).toBe(900_000_000);
  });
});

describe("§45의4 과세요건·제외", () => {
  it.each([
    ["30% 미만", { groupRatio: pct(29.99), doneeRatio: pct(29.99) }, "30% 미만"],
    ["특수관계 없음", { providerRelated: false }, "영 §2의2①3호~8호"],
    ["제공법인 중소기업", { providerIsSme: true }, "영 §34의4⑦"],
    ["수혜법인 50% 이상 보유", { providerOwnedByBeneficiary50: true }, "영 §34의4⑧"],
    ["제공 방법 아님", { provisionMethodMet: false }, "상증칙 §10의9①"],
    ["손실", { divisionProfit: -100_000_000 }, "증여의제이익이 없습니다"],
  ] as const)("%s → 0", (_n, over, reason) => {
    const r = calcBusinessOpportunityGift(base(over as Partial<BusinessOpportunityInput>));
    expect(r.applied).toBe(false);
    expect(r.deemedGiftValue).toBe(0);
    expect(r.exclusionReason).toContain(reason);
  });

  it("30% 정확히는 수혜법인", () => {
    expect(calcBusinessOpportunityGift(base({ groupRatio: pct(30), doneeRatio: pct(30) })).applied).toBe(true);
  });
});

describe("§45의4 시기 차단", () => {
  it("2017.3.10. 전 종료 → 차단", () => {
    expect(businessOpportunityEraBlock("2017-03-09", 2)).toContain("계산하지 않습니다");
    expect(calcBusinessOpportunityGift(base({ fiscalYearEndDate: "2016-12-31" })).deemedGiftValue).toBe(0);
  });
  it("2017.1.1. 전 시작(2016.7.1.~2017.6.30.) → 차단", () => {
    expect(businessOpportunityEraBlock("2017-06-30", 12)).toContain("2016-07-01~2017-06-30");
  });
  it("2017.1.1.~2017.12.31. → 계산", () => {
    expect(businessOpportunityEraBlock("2017-12-31", 12)).toBeUndefined();
    expect(calcBusinessOpportunityGift(base({ fiscalYearEndDate: "2017-12-31" })).deemedGiftValue).toBe(900_000_000);
  });
  it("날짜 없음 → 판정 안 함(⑧이 강제)", () => {
    expect(businessOpportunityEraBlock(undefined, 12)).toBeUndefined();
  });
});
