/**
 * @vitest-environment jsdom
 *
 * §45의4 별지 제10호의4서식(본표)·부표3 재현 — 국세청 「2026년 일감몰아주기·일감떼어주기 증여세 신고안내」 사례 1 기재례 대조.
 * 계획: docs/02-design/features/gift-45-4-besshi10-4.plan.md §4 케이스 매트릭스(F-1~F-6).
 */
import { describe, it, expect, afterEach } from "vitest";
import { render, cleanup } from "@testing-library/react";
import { calcBusinessOpportunityGift } from "@/lib/tax-engine/gift-deemed/business-opportunity";
import { calcGiftTax } from "@/lib/tax-engine/gift-tax";
import { BoBesshiDeemedSection, BoBesshiGiftSection } from "@/components/calc/results/BusinessOpportunityBesshiSection";
import type { BusinessOpportunityInput, BusinessOpportunityYear } from "@/lib/tax-engine/gift-deemed/gift-deemed-input-phase3";
import type { EstateItem, GiftTaxInput } from "@/lib/tax-engine/types/inheritance-gift.types";

afterEach(cleanup);

const COMMON = {
  fiscalYearEndDate: "2025-12-31",
  fiscalYearMonths: 12,
  corpTaxComputed: 350_000_000,
  corpTaxCredits: 10_000_000,
  corpIncome: 2_200_000_000,
  doneeRatio: { numer: 44, denom: 100 },
  groupRatio: { numer: 78, denom: 100 },
  providerRelated: true,
  providerIsSme: false,
  providerOwnedByBeneficiary50: false,
  provisionMethodMet: true,
  dividendIncome: 205_650_000,
  distributableProfit: 2_000_000_000,
} satisfies Partial<BusinessOpportunityInput>;
const A: BusinessOpportunityInput = { ...COMMON, profitMode: "division", divisionProfit: 2_850_000_000 };
const B: BusinessOpportunityInput = { ...COMMON, profitMode: "sales_ratio", totalOperatingProfit: 3_970_000_000, divisionSales: 10_000_000_000, totalSales: 14_000_000_000 };
const YEARS_A: BusinessOpportunityYear[] = [
  { fiscalYearEndDate: "2026-12-31", months: 12, divisionProfit: 3_370_000_000, corpTaxComputed: 360_000_000, corpTaxCredits: 11_000_000, corpIncome: 2_400_000_000 },
  { fiscalYearEndDate: "2027-12-31", months: 12, divisionProfit: 2_600_000_000, corpTaxComputed: 340_000_000, corpTaxCredits: 9_000_000, corpIncome: 1_950_000_000 },
];
const YEARS_B: BusinessOpportunityYear[] = [
  { fiscalYearEndDate: "2026-12-31", months: 12, totalOperatingProfit: 4_820_000_000, divisionSales: 11_000_000_000, totalSales: 16_000_000_000, corpTaxComputed: 360_000_000, corpTaxCredits: 11_000_000, corpIncome: 2_400_000_000 },
  { fiscalYearEndDate: "2027-12-31", months: 12, totalOperatingProfit: 4_510_000_000, divisionSales: 9_500_000_000, totalSales: 13_000_000_000, corpTaxComputed: 340_000_000, corpTaxCredits: 9_000_000, corpIncome: 1_950_000_000 },
];
const settle = (input: BusinessOpportunityInput, years: BusinessOpportunityYear[], initialDeemedValue: number, initialTaxPaid: number) =>
  calcBusinessOpportunityGift({
    ...input,
    settlement: { provisionDate: "2025-01-01", years, dividendIncome: 205_650_000, initialDeemedValue, initialTaxPaid, filedOnTime: true },
  }).businessOpportunityDetail!;

const text = (c: HTMLElement, id: string) => c.querySelector(`[data-testid="${id}"]`)?.textContent ?? null;

describe("별지 제10호의4서식 — 사업기회 결과 화면", () => {
  it("F-1 당초(부문 직접): 부표3 ⑮ 2,850,000,000 · ⑳ 340,000,000 · ㉑ 2,742,000,000 · ㉖ 205,650,000 · ㉗ 2,536,350,000 · 본표 세액 칸 빈칸", () => {
    const { container: c } = render(<BoBesshiDeemedSection detail={calcBusinessOpportunityGift(A).businessOpportunityDetail!} />);
    expect(text(c, "bo104b-5")).toBe("나-1");
    expect(text(c, "bo104b-15-1")).toBe("2,850,000,000");
    expect(text(c, "bo104b-16-1")).toBe("2,200,000,000");
    expect(text(c, "bo104b-19-1")).toBe("340,000,000");
    expect(text(c, "bo104b-20-1")).toBe("340,000,000");
    expect(text(c, "bo104b-21")).toBe("2,742,000,000");
    expect(text(c, "bo104b-25")).toBe("44%");
    expect(text(c, "bo104b-26")).toBe("205,650,000");
    expect(text(c, "bo104b-27")).toBe("2,536,350,000");
    expect(text(c, "bo104b-15-2")).toBe("");
    expect(text(c, "bo104-17")).toBe("2025.12.31");
    expect(text(c, "bo104-19")).toBe("2,850,000,000");
    expect(text(c, "bo104-22")).toBe("2,536,350,000");
    expect(text(c, "bo104-26")).toBe("");
    expect(text(c, "bo104-notes")).toContain("간접보유비율을 입력하지 않아");
    expect(text(c, "bo104-31")).toBe("");
  });

  it("F-2 정산(부문 직접): 본표 ⑲ 8,820,000,000 · ㉖ 902,060,000 · ㉗ 854,540,000 · ㉘ 1,425,600 · ㉛ 46,094,400 — 책자와 원 단위 일치", () => {
    const { container: c } = render(<BoBesshiDeemedSection detail={settle(A, YEARS_A, 2_536_350_000, 828_903_800)} />);
    expect(text(c, "bo104-18")).toContain("2년경과연도[○]");
    expect(text(c, "bo104-19")).toBe("8,820,000,000");
    expect(text(c, "bo104-21")).toBe("205,650,000");
    expect(text(c, "bo104-22")).toBe("2,655,150,000");
    expect(text(c, "bo104-23")).toBe("2,655,150,000");
    expect(text(c, "bo104-25")).toBe("40%");
    expect(text(c, "bo104-26")).toBe("902,060,000");
    expect(text(c, "bo104-27")).toBe("854,540,000");
    expect(text(c, "bo104-28")).toBe("1,425,600");
    expect(text(c, "bo104-31")).toBe("46,094,400");
    expect(text(c, "bo104-34")).toBe("46,094,400");
    // 부표3 마
    expect(text(c, "bo104b-15-3")).toBe("2,600,000,000");
    expect(text(c, "bo104b-20-3")).toBe("331,000,000");
    expect(text(c, "bo104b-28")).toBe("8,820,000,000");
    expect(text(c, "bo104b-30")).toBe("1,020,000,000");
    expect(text(c, "bo104b-31")).toBe("2,860,800,000");
    expect(text(c, "bo104b-32")).toBe("2,655,150,000");
    expect(text(c, "bo104b-21")).toBe("");
    expect(text(c, "bo104-notes")).not.toContain("확인이 필요합니다");
  });

  it("F-3 정산(매출액 비율): ㉗ 846,997,142(책자 143 — 끝수 절사 차) → ㉛ 160,150,838이 정산 카드 추가 납부 160,150,837과 달라 안내", () => {
    const { container: c } = render(<BoBesshiDeemedSection detail={settle(B, YEARS_B, 2_517_492_855, 821_587_229)} />);
    expect(text(c, "bo104b-5")).toBe("나");
    expect(text(c, "bo104b-8-1")).toBe("3,970,000,000");
    expect(text(c, "bo104b-11-2")).toBe("3,313,750,000");
    expect(text(c, "bo104b-11-3")).toBe("3,295,769,230");
    expect(text(c, "bo104-26")).toBe("1,012,101,098");
    expect(text(c, "bo104-27")).toBe("846,997,142");
    expect(text(c, "bo104-28")).toBe("4,953,118");
    expect(text(c, "bo104-31")).toBe("160,150,838");
    expect(text(c, "bo104-notes")).toContain("160,150,837");
  });

  it("F-6 정산 환급(㉖ < ㉗): ㉛ 빈칸 + 환급 안내", () => {
    const { container: c } = render(<BoBesshiDeemedSection detail={settle(A, YEARS_A, 4_000_000_000, 1_400_000_000)} />);
    expect(text(c, "bo104-31")).toBe("");
    expect(text(c, "bo104-28")).toBe("0");
    expect(text(c, "bo104-notes")).toContain("환급");
  });
});

describe("별지 제10호의4서식 — 본표 ⑳·㉒ 직접·간접 행(간접보유비율 입력)", () => {
  const IND = { ...A, doneeIndirectRatio: { numer: 4, denom: 100 } };
  it("F-8 당초: ⑳ 직접 40% · 간접 4% · ㉒ 직접 2,305,772,727 · 간접 230,577,273 — 책자 사례 1 기재례와 원 단위 일치", () => {
    const { container: c } = render(<BoBesshiDeemedSection detail={calcBusinessOpportunityGift(IND).businessOpportunityDetail!} />);
    expect(text(c, "bo104-20-direct")).toBe("40%");
    expect(text(c, "bo104-20-indirect")).toBe("4%");
    expect(text(c, "bo104-22-direct")).toBe("2,305,772,727");
    expect(text(c, "bo104-22-indirect")).toBe("230,577,273");
    expect(text(c, "bo104-22")).toBeNull();
    expect(text(c, "bo104-notes")).toContain("직접·간접 주식보유비율로 나눈");
    expect(text(c, "bo104-notes")).not.toContain("입력하지 않아");
    expect(text(c, "bo104b-27")).toBe("2,536,350,000");
  });
  it("F-9 정산: ㉒ 직접 2,413,772,727 · 간접 241,377,273 — 책자 사례 1 기재례와 원 단위 일치(세액 칸은 합계 기준 그대로)", () => {
    const { container: c } = render(<BoBesshiDeemedSection detail={settle(IND, YEARS_A, 2_536_350_000, 828_903_800)} />);
    expect(text(c, "bo104-22-direct")).toBe("2,413,772,727");
    expect(text(c, "bo104-22-indirect")).toBe("241,377,273");
    expect(text(c, "bo104-31")).toBe("46,094,400");
  });
  it("F-10 간접 0%: 전부 직접 행 · 간접 = 합계면 전부 간접 행", () => {
    const zero = render(<BoBesshiDeemedSection detail={calcBusinessOpportunityGift({ ...A, doneeIndirectRatio: { numer: 0, denom: 100 } }).businessOpportunityDetail!} />);
    expect(text(zero.container, "bo104-22-direct")).toBe("2,536,350,000");
    expect(text(zero.container, "bo104-22-indirect")).toBe("0");
    cleanup();
    const all = render(<BoBesshiDeemedSection detail={calcBusinessOpportunityGift({ ...A, doneeIndirectRatio: { numer: 44, denom: 100 } }).businessOpportunityDetail!} />);
    expect(text(all.container, "bo104-20-direct")).toBe("0%");
    expect(text(all.container, "bo104-22-direct")).toBe("0");
    expect(text(all.container, "bo104-22-indirect")).toBe("2,536,350,000");
  });
});

describe("별지 제10호의4서식 — 손익 명세 입력 시 부표4 · 부표3 ⑥⑦·⑬⑭ (책자 사례 1 기재례)", () => {
  const M = 1_000_000;
  const ST_A = { totalSales: 14_000 * M, totalCostOfSales: 9_000 * M, totalSga: 1_000 * M, divisionSales: 10_000 * M, divisionCostOfSales: 6_400 * M, divisionSga: 720 * M, adjustmentPlus: 42 * M, adjustmentMinus: 72 * M };
  it("F-11 부문(나-1): ⑬ 2,880,000,000 · ⑭ +42,000,000 −72,000,000 · ⑮ 2,850,000,000 · 부표4 1~5행", () => {
    const { divisionProfit: _omit, ...base } = A;
    void _omit;
    const { container: c } = render(<BoBesshiDeemedSection detail={calcBusinessOpportunityGift({ ...base, statement: ST_A }).businessOpportunityDetail!} />);
    expect(text(c, "bo104b-13-1")).toBe("2,880,000,000");
    expect(text(c, "bo104b-14p-1")).toBe("42,000,000");
    expect(text(c, "bo104b-14m-1")).toBe("72,000,000");
    expect(text(c, "bo104b-15-1")).toBe("2,850,000,000");
    expect([1, 2, 3, 4, 5].map((k) => text(c, `bo104d-1-${k}-total`))).toEqual(["14,000,000,000", "9,000,000,000", "5,000,000,000", "1,000,000,000", "4,000,000,000"]);
    expect([1, 2, 3, 4, 5].map((k) => text(c, `bo104d-1-${k}-div`))).toEqual(["10,000,000,000", "6,400,000,000", "3,600,000,000", "720,000,000", "2,880,000,000"]);
    expect(text(c, "bo104b-note-preadjust")).toBeNull();
    expect(text(c, "bo104-section")).toContain("부표 3·4");
  });
  it("F-12 매출액 비율(나): ⑥ 4,000,000,000 · ⑦ +42,000,000 −72,000,000 · ⑧ 3,970,000,000 · 부표4 부문은 총매출액만", () => {
    const { totalOperatingProfit: _t, divisionSales: _d, totalSales: _s, ...base } = B;
    void _t; void _d; void _s;
    const { divisionCostOfSales: _c, divisionSga: _g, ...stB } = ST_A;
    void _c; void _g;
    const { container: c } = render(<BoBesshiDeemedSection detail={calcBusinessOpportunityGift({ ...base, statement: stB }).businessOpportunityDetail!} />);
    expect(text(c, "bo104b-6-1")).toBe("4,000,000,000");
    expect(text(c, "bo104b-7p-1")).toBe("42,000,000");
    expect(text(c, "bo104b-7m-1")).toBe("72,000,000");
    expect(text(c, "bo104b-8-1")).toBe("3,970,000,000");
    expect(text(c, "bo104b-13-1")).toBe("");
    expect(text(c, "bo104d-1-1-div")).toBe("10,000,000,000");
    expect(text(c, "bo104d-1-5-div")).toBe("");
    expect(text(c, "bo104d-1-5-total")).toBe("4,000,000,000");
  });
  it("F-13 직접 입력이면 부표4 없음 · ⑬⑭ 빈칸 + 각주", () => {
    const { container: c } = render(<BoBesshiDeemedSection detail={calcBusinessOpportunityGift(A).businessOpportunityDetail!} />);
    expect(c.querySelector('[data-testid="bo104d-1"]')).toBeNull();
    expect(text(c, "bo104b-13-1")).toBe("");
    expect(text(c, "bo104b-note-preadjust")).toContain("손익 명세로 계산");
  });
});

describe("별지 제10호의4서식 — 증여세 결과 화면(당초 신고)", () => {
  const detail = calcBusinessOpportunityGift(A).businessOpportunityDetail!;
  const item: EstateItem = {
    id: "deemed-business_opportunity",
    category: "other",
    name: "사업기회 증여이익",
    marketValue: 2_536_350_000,
    isAggregationExcludedGift: true,
    aggregationExcludedClass: "deemed_profit",
    businessOpportunityDetail: detail,
  };
  const input = (items: EstateItem[]): GiftTaxInput => ({
    giftDate: "2025-12-31",
    // 증여자는 법인이지만 §55①2호 스트림은 관계 공제를 쓰지 않는다 — 일반 스트림이 빈 계산을 만드는 유효한 관계값
    donorRelation: "lineal_ascendant_adult",
    donor: "father",
    giftItems: items,
    priorGiftsWithin10Years: [],
    isGenerationSkip: false,
    isMinorDonee: false,
    deductionInput: { donorRelation: "lineal_ascendant_adult" },
    creditInput: { isFiledOnTime: true },
  });

  it("F-4 항목 하나: ㉓ 2,536,350,000 · ㉕ 40% · ㉖ 854,540,000 · ㉘ 25,636,200 · ㉛ 828,903,800 — 책자와 원 단위 일치", () => {
    const r = calcGiftTax(input([item]));
    const { container: c } = render(<BoBesshiGiftSection detail={detail} result={r} singleItem />);
    expect(text(c, "bo104-23")).toBe("2,536,350,000");
    expect(text(c, "bo104-24")).toBe("2,536,350,000");
    expect(text(c, "bo104-25")).toBe("40%");
    expect(text(c, "bo104-26")).toBe("854,540,000");
    expect(text(c, "bo104-27")).toBe("");
    expect(text(c, "bo104-28")).toBe("25,636,200");
    expect(text(c, "bo104-31")).toBe("828,903,800");
  });

  it("F-5 다른 증여가 섞임: 세액 칸 빈칸 + 안내", () => {
    const r = calcGiftTax(input([item, { id: "c", category: "cash", name: "현금", marketValue: 100_000_000 }]));
    const { container: c } = render(<BoBesshiGiftSection detail={detail} result={r} singleItem={false} />);
    expect(text(c, "bo104-26")).toBe("");
    expect(text(c, "bo104-22")).toBe("2,536,350,000");
    expect(text(c, "bo104-notes")).toContain("다른 증여");
  });
});
