/**
 * 2027.7.1. 이후 가업승계 특례 «사전증여 행» — 계획서 C-4 ER-1·ER-2 · FB27-3 (사용자 결정 Q-7: 행은 연다)
 *
 * 법률 제22152호 §30의6① — 20년 이상, 경영 연수 × 20억(50년 이상 1,000억). 부칙 §49(2027.7.1. 전 증여는 종전).
 * 영위기간 빈칸: 2023~2027.6.30. 행은 10년 300억(사용자 결정 2026-12-21 유지), 2027.7.1. 이후 행은 입력 필수.
 */
import { describe, expect, it } from "vitest";
import { checkSpecialTreatmentEraRule, familyBusinessYearsHint, priorFamilyBusinessYearsHint } from "@/lib/calc/special-treatment-era-rule";
import { specialPriorGiftTaxAt } from "@/lib/calc/prior-gift-auto-tax-special";
import { validateInheritanceTaxInput } from "@/lib/calc/inheritance-validate";
import { inheritanceTaxInputSchema } from "@/lib/validators/property-valuation-input";
import type { Heir, InheritanceTaxInput, PriorGift } from "@/lib/tax-engine/types/inheritance-gift.types";

const EOK = 100_000_000;
const child = { id: "c1", name: "자녀", relation: "child", residentNumber: "6001011234567" } as Heir;
const row = (giftDate: string, eok: number, years: number | undefined): PriorGift => ({
  giftDate,
  isHeir: true,
  beneficiaryType: "heir",
  doneeId: "c1",
  doneeRelation: "lineal_descendant",
  giftAmount: eok * EOK,
  giftTaxPaid: 3_000_000_000,
  specialTreatmentType: "family_business",
  ...(years === undefined ? {} : { familyBusinessYears: years }),
});
const input = (g: PriorGift): InheritanceTaxInput =>
  ({
    decedentType: "resident",
    deathDate: "2028-01-01",
    estateItems: [{ id: "c", category: "cash", name: "현금", marketValue: 3_000_000_000 }],
    heirs: [child],
    preGiftsWithin10Years: [g],
    funeralExpense: 0,
    funeralIncludesBongan: false,
    debts: 0,
    deductionInput: { heirs: [child], deathDate: "2028-01-01" },
    creditInput: { priorGifts: [g], isFiledOnTime: true },
  }) as unknown as InheritanceTaxInput;
const zodMessages = (g: PriorGift) => {
  const r = inheritanceTaxInputSchema.safeParse(JSON.parse(JSON.stringify(input(g))));
  return r.success ? [] : r.error.issues.map((i) => i.message);
};
const passes = (g: PriorGift) => {
  expect(checkSpecialTreatmentEraRule(g)).toBeNull();
  expect(validateInheritanceTaxInput(input(g))).toBeNull();
  expect(zodMessages(g)).toEqual([]);
};
const blockedWith = (g: PriorGift, text: string) => {
  expect(validateInheritanceTaxInput(input(g))).toContain(text);
  expect(zodMessages(g).join()).toContain(text);
};

describe("ER-1 · FB27-3 — 사전증여 행 한도·요건", () => {
  it("ER-1 2027-07-15 · 25년 · 450억 통과(한도 500억), 전날은 400억 초과", () => {
    passes(row("2027-07-15", 450, 25));
    blockedWith(row("2027-06-30", 450, 25), "400억원");
  });
  it("FB27-3 2027-07-15 · 15년 · 250억은 「20년 이상」으로 차단, 전날은 통과", () => {
    blockedWith(row("2027-07-15", 250, 15), "20년 이상");
    passes(row("2027-06-30", 250, 15));
  });
  it("25년 500억 초과 1원은 한도 문구(경영 연수 × 20억원)로 차단", () => {
    blockedWith({ ...row("2027-07-15", 500, 25), giftAmount: 500 * EOK + 1 }, "경영 연수 × 20억원");
  });
  it("영위기간 빈칸 — 2027-07-01 행은 입력하라고 막고, 2027-06-30 행은 10년 300억으로 통과", () => {
    blockedWith(row("2027-07-01", 250, undefined), "「부모 가업 영위기간」을 입력");
    passes(row("2027-06-30", 250, undefined));
    blockedWith(row("2027-06-30", 301, undefined), "영위기간을 비워 10년 기준");
  });
});

describe("ER-2 — 기납부 자동값은 영위 50년 한도까지", () => {
  it("50년 900억 = 16,600,000,000 / 전날 행은 600억 한도로 10,600,000,000", () => {
    const auto = (d: string) => specialPriorGiftTaxAt([row(d, 900, 50)], 0);
    expect(auto("2027-07-15")).toBe(16_600_000_000);
    expect(auto("2027-06-30")).toBe(10_600_000_000);
  });
});

describe("안내 문구 — 구간별 표를 그대로 읽고, 증여일이 비면 오늘 시행 구간", () => {
  it("새 구간은 산식 문구(「10년 이상 960억」처럼 표 행을 나열하지 않는다) · hint 150자 이내", () => {
    for (const text of [priorFamilyBusinessYearsHint("2027-07-01"), familyBusinessYearsHint("2027-07-01")]) {
      expect(text).toContain("경영 연수 × 20억원(50년 이상 1000억원)");
      expect(text).toContain("20년");
      expect(text).not.toContain("960억");
      expect(text.length).toBeLessThanOrEqual(150);
    }
  });
  it("증여일 빈칸 — 2027-06-30에는 종전 300/400/600억, 2027-07-01에는 개정 문구", () => {
    expect(familyBusinessYearsHint("", "2027-06-30")).toContain("30년 이상 600억원");
    expect(familyBusinessYearsHint("", "2027-07-01")).toContain("경영 연수 × 20억원");
  });
});
