/**
 * 가업승계 특례 2027.7.1. 개정 연혁 구간 — 계획서 C-4 ER-1~6 (법률 제22152호 §30의6①·⑧, MST 292831 실독)
 *
 * 20년 이상 50년 미만: 경영 연수(1년 미만 버림) × 20억 · 50년 이상: 1,000억 · 공제 10억 · 10%/120억 초과 20%.
 * 금번 증여는 ⑧·⑫가 막으므로(C-1) ER-3~6은 엔진 직접 호출이다.
 */
import { describe, expect, it } from "vitest";
import { calcGiftTax } from "@/lib/tax-engine/gift-tax";
import { familyBusinessEraAt, familyBusinessLimit } from "@/lib/tax-engine/special-treatment-eras";
import { specialTreatmentExclusionIssue } from "@/lib/tax-engine/gift-special-exclusion-gate";
import type { GiftTaxInput } from "@/lib/tax-engine/types/inheritance-gift.types";

const EOK = 100_000_000;
const gift = (eok: number, years: number | undefined, giftDate: string): GiftTaxInput =>
  ({
    giftDate,
    donor: "father",
    giftItems: [{ id: "s", category: "cash", name: "가업주식", marketValue: eok * EOK }],
    priorGiftsWithin10Years: [],
    deductionInput: { donorRelation: "lineal_ascendant_adult", priorUsedDeduction: 0 },
    creditInput: {
      isFiledOnTime: true,
      specialTreatment: "family_business",
      specialTreatmentDoneeAge: 30,
      specialTreatmentDonorAge: 65,
      familyBusinessYears: years,
    },
  }) as unknown as GiftTaxInput;
const tax = (eok: number, years: number | undefined, d: string) => calcGiftTax(gift(eok, years, d)).finalTax;

describe("연혁표 2027-07-01 구간", () => {
  it.each([
    [20, 400],
    [20.9, 400],
    [25, 500],
    [49, 980],
    [50, 1000],
    [70, 1000],
  ])("영위 %s년 한도 %s억", (years, limit) => {
    expect(familyBusinessLimit(familyBusinessEraAt("2027-07-01"), years)).toBe(limit * EOK);
  });
  it("전날은 종전 30년 600억", () => {
    expect(familyBusinessLimit(familyBusinessEraAt("2027-06-30"), 50)).toBe(600 * EOK);
  });
});

describe("ER-3~6 — 엔진 직접 호출", () => {
  it("ER-3 500억·25년 2027-07-01 = 8,600,000,000", () => {
    expect(tax(500, 25, "2027-07-01")).toBe(8_600_000_000);
  });
  it("ER-4 700억·35년: 2027-07-01 = 12,600,000,000 / 2027-06-30 = 14,979,550,000", () => {
    expect(tax(700, 35, "2027-07-01")).toBe(12_600_000_000);
    expect(tax(700, 35, "2027-06-30")).toBe(14_979_550_000);
  });
  it("ER-5 1,000억·49년 = 18,801,400,000 / 1,200억·50년 = 27,829,550,000", () => {
    expect(tax(1000, 49, "2027-07-01")).toBe(18_801_400_000);
    expect(tax(1200, 50, "2027-07-01")).toBe(27_829_550_000);
  });
  it("ER-6 300억·19년 특례 없음 / 400억·20년·20.9년 = 6,600,000,000", () => {
    const r = calcGiftTax(gift(300, 19, "2027-07-01"));
    expect(r.finalTax).toBe(14_079_550_000);
    expect(r.specialTreatmentEligible).toBe(false);
    expect(tax(400, 20, "2027-07-01")).toBe(6_600_000_000);
    expect(tax(400, 20.9, "2027-07-01")).toBe(6_600_000_000);
  });
  it("새 구간에서 영위기간이 비면 10년으로 보지 않는다(특례 없음) · 전날은 빈칸 10년 300억", () => {
    const r = calcGiftTax(gift(300, undefined, "2027-07-01"));
    expect(r.specialTreatmentEligible).toBe(false);
    expect(r.finalTax).toBe(14_079_550_000);
    expect(calcGiftTax(gift(300, undefined, "2027-06-30")).specialTreatmentEligible).toBe(true);
  });
});

describe("중복 적용 배제 항 번호 — ⑦ → 2027.7.1.부터 ⑧", () => {
  const priors = [{ specialTreatmentType: "family_business" as const, giftDate: "2026-01-01" }];
  it("전날 ⑦ · 당일 ⑧", () => {
    expect(specialTreatmentExclusionIssue("startup", priors, "2027-06-30")!.warning).toContain("§30의6⑦");
    expect(specialTreatmentExclusionIssue("startup", priors, "2027-07-01")!.warning).toContain("§30의6⑧");
  });
});
