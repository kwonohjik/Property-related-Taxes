/**
 * 2027.7.1. 이후 가업승계 특례 «사전증여 행» — 계획서 FB27-3 (C-1 단계: 개정 연혁표가 없어 차단)
 */
import { describe, expect, it } from "vitest";
import { checkSpecialTreatmentEraRule } from "@/lib/calc/special-treatment-era-rule";
import { validateInheritanceTaxInput } from "@/lib/calc/inheritance-validate";
import { inheritanceTaxInputSchema } from "@/lib/validators/property-valuation-input";
import type { Heir, InheritanceTaxInput, PriorGift } from "@/lib/tax-engine/types/inheritance-gift.types";

const child = { id: "c1", name: "자녀", relation: "child", residentNumber: "6001011234567" } as Heir;
const row = (giftDate: string): PriorGift => ({
  giftDate,
  isHeir: true,
  beneficiaryType: "heir",
  doneeId: "c1",
  doneeRelation: "lineal_descendant",
  giftAmount: 25_000_000_000,
  giftTaxPaid: 3_000_000_000,
  specialTreatmentType: "family_business",
  familyBusinessYears: 15,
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

describe("FB27-3 — 상속 사전증여 행 2027-07-15 · 250억 · 15년", () => {
  it("⑧·⑫ 모두 차단한다", () => {
    const g = row("2027-07-15");
    expect(checkSpecialTreatmentEraRule(g)).toContain("2027.7.1. 이후 증여");
    expect(validateInheritanceTaxInput(input(g))).not.toBeNull();
    expect(inheritanceTaxInputSchema.safeParse(JSON.parse(JSON.stringify(input(g)))).success).toBe(false);
  });
  it("전날(2027-06-30) 행은 통과한다", () => {
    const g = row("2027-06-30");
    expect(validateInheritanceTaxInput(input(g))).toBeNull();
    expect(inheritanceTaxInputSchema.safeParse(JSON.parse(JSON.stringify(input(g)))).success).toBe(true);
  });
});
