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

  it("BO-3 배당소득 공제 — 5천만 × 9억 ÷ (50억 × 40%) = 22,500,000 → 877,500,000 (비율 0.45 — 한도 없음)", () => {
    const r = calcBusinessOpportunityGift(base({ dividendIncome: 50_000_000, distributableProfit: 5_000_000_000 }));
    expect(r.businessOpportunityDetail?.dividendDeduction).toBe(22_500_000);
    expect(r.businessOpportunityDetail?.dividendRatioCapped).toBe(false);
    expect(r.deemedGiftValue).toBe(877_500_000);
  });

  it("BO-3b 비율 9억 ÷ (10억 × 40%) = 2.25 ≥ 1 → 1로 보아 배당소득 5천만 전액 공제 → 850,000,000 (국세청 2026 신고안내 사례 1)", () => {
    const r = calcBusinessOpportunityGift(base({ dividendIncome: 50_000_000, distributableProfit: 1_000_000_000 }));
    expect(r.businessOpportunityDetail?.dividendDeduction).toBe(50_000_000);
    expect(r.businessOpportunityDetail?.dividendRatioCapped).toBe(true);
    expect(r.deemedGiftValue).toBe(850_000_000);
  });

  it("BO-3c 비율이 정확히 1 — 9억 ÷ (22.5억 × 40%) = 1 → 배당소득 전액 · 한도 표시", () => {
    const r = calcBusinessOpportunityGift(base({ dividendIncome: 50_000_000, distributableProfit: 2_250_000_000 }));
    expect(r.businessOpportunityDetail?.dividendDeduction).toBe(50_000_000);
    expect(r.businessOpportunityDetail?.dividendRatioCapped).toBe(true);
  });

  it("BO-4 배당 공제가 증여의제이익을 넘으면 0 (영 §34의4⑤ 괄호) — 배당소득 10억 ≥ 9억", () => {
    const r = calcBusinessOpportunityGift(base({ dividendIncome: 1_000_000_000, distributableProfit: 1_000_000_000 }));
    expect(r.businessOpportunityDetail?.dividendDeduction).toBe(900_000_000);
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

describe("§45의4 시기 구간 (2016 시행본 영 §34의3·상증칙 §10의8 대조)", () => {
  const era = (end: string | undefined, months = 12, over: { profitMode?: "division" | "sales_ratio"; owned50?: boolean } = {}) =>
    businessOpportunityEraBlock({
      fiscalYearEndDate: end,
      months,
      profitMode: over.profitMode ?? "division",
      providerOwnedByBeneficiary50: over.owned50 ?? false,
    });

  it("2015.7.1.~2016.6.30.(2016.1.1. 전 시작) → 차단 — 법률 제13557호 부칙 §4", () => {
    expect(era("2016-06-30")).toContain("2016.1.1. 전에 시작");
    expect(era("2016-06-30")).toContain("2015-07-01~2016-06-30");
  });
  it("2016.1.1.~2016.2.29.(상증칙 §10의8 시행 전 종료) → 차단 / 2016.1.1.~3.31. → 계산", () => {
    expect(era("2016-02-29", 2)).toContain("2016.3.21. 전");
    expect(era("2016-03-31", 3)).toBeUndefined();
  });
  it("2016.1.1.~2016.12.31. 부문 영업이익 → 현행과 같은 9억", () => {
    expect(era("2016-12-31")).toBeUndefined();
    const r = calcBusinessOpportunityGift(base({ fiscalYearEndDate: "2016-12-31" }));
    expect(r.applied).toBe(true);
    expect(r.deemedGiftValue).toBe(900_000_000);
  });
  it("매출액 비율 안분은 2017.3.10. 전 종료면 차단 · 이후 계산", () => {
    expect(era("2017-03-09", 3, { profitMode: "sales_ratio" })).toContain("상증칙 §10의9②");
    expect(era("2017-03-10", 3, { profitMode: "sales_ratio" })).toBeUndefined();
    expect(era("2017-03-09", 3, { profitMode: "division" })).toBeUndefined();
  });
  it("50% 보유 법인 토글은 2017.2.7. 전 종료면 확인 필요 차단 · 이후는 과세 제외", () => {
    expect(era("2016-12-31", 12, { owned50: true })).toContain("확인이 필요합니다");
    expect(era("2017-02-07", 2, { owned50: true })).toBeUndefined();
    const r = calcBusinessOpportunityGift(base({ fiscalYearEndDate: "2017-12-31", providerOwnedByBeneficiary50: true }));
    expect(r.exclusionReason).toContain("50% 이상 보유");
  });
  it("중소기업 제외 인용 — 2017.2.7. 전 종료는 법 §45의4① 괄호", () => {
    expect(calcBusinessOpportunityGift(base({ fiscalYearEndDate: "2016-12-31", providerIsSme: true })).exclusionReason).toContain(
      "조특법 §5①",
    );
    expect(calcBusinessOpportunityGift(base({ providerIsSme: true })).exclusionReason).toContain("영 §34의4⑦");
  });
  it("날짜 없음 → 판정 안 함(⑧이 강제)", () => {
    expect(era(undefined)).toBeUndefined();
  });
});
