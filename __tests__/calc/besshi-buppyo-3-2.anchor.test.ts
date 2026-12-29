/**
 * 별지 제9호서식 부표 3의2 — 배우자 상속공제 명세서 어댑터
 * 계획: docs/00-pm/inheritance-buppyo-3-2-and-attached-forms.plan.md §2
 * 사용자 결정 2026-12-29: ⑦은 작성방법 3대로 부표 1 ㉑(장례비 포함)을 옮긴다.
 */
import { describe, it, expect } from "vitest";
import { buildBuppyo32Data } from "@/lib/calc/besshi-buppyo-3-2-data";
import { calcInheritanceTax } from "@/lib/tax-engine/inheritance-tax";
import type { DebtItem, EstateItem, Heir, InheritanceTaxInput } from "@/lib/tax-engine/types/inheritance-gift.types";

const DEATH = "2026-02-10";
const HEIRS: Heir[] = [
  { id: "s", relation: "spouse", name: "배우", birthDate: "1949-01-01", isHeir: true },
  { id: "c1", relation: "child", name: "일", birthDate: "1973-01-01", isHeir: true },
  { id: "c2", relation: "child", name: "이", birthDate: "1975-01-01", isHeir: true },
];
const land = (id: string, value: number, heirId: string): EstateItem => ({
  id, category: "real_estate_land", name: `토지${id}`, marketValue: value, heirAllocations: [{ heirId, amount: value }],
});
const ITEMS = [land("a", 1_500_000_000, "s"), land("b", 2_000_000_000, "c1")];
const DEBTS: DebtItem[] = [
  { id: "d", category: "financial", name: "은행", amount: 500_000_000, heirAllocations: [{ heirId: "s", amount: 500_000_000 }] },
  { id: "f", category: "funeral", name: "장례", amount: 10_000_000 },
];

function build(heirs: Heir[] = HEIRS, decedentType: "resident" | "non_resident" = "resident") {
  const result = calcInheritanceTax({
    decedentType, deathDate: DEATH, funeralExpense: 0, funeralIncludesBongan: false, debts: 0,
    estateItems: ITEMS, debtItems: DEBTS, preGiftsWithin10Years: [], heirs,
    deductionInput: { heirs, deathDate: DEATH }, creditInput: { isFiledOnTime: true },
  } as InheritanceTaxInput);
  return { result, data: buildBuppyo32Data({ result, heirs, estateItems: ITEMS, priorGifts: [], debtItems: DEBTS, deathDate: DEATH }) };
}

describe("부표 3의2", () => {
  it("가. 실제 상속받은 금액 ①~④", () => {
    const { data } = build();
    expect([data!.spouseEstate, data!.spouseDebt, data!.spouseExempt, data!.actualAmount]).toEqual([
      1_500_000_000, 500_000_000, 0, 1_000_000_000,
    ]);
  });

  it("나. ⑤~⑨는 부표 1에서 옮긴다 — ⑦은 장례비 포함", () => {
    const { data } = build();
    expect([data!.grossTotal, data!.nonTaxable, data!.debts, data!.excluded, data!.base]).toEqual([
      3_500_000_000, 0, 510_000_000, 0, 2_990_000_000,
    ]);
    expect(data!.ratio).toBe("3/7");
    // ⑭ = floor(2,990,000,000 × 3 / 7)
    expect(data!.limit).toBe(1_281_428_571);
  });

  it("⑮는 세액 계산에 쓴 공제액이고, 한도액이 다르면 주석", () => {
    const { data, result } = build();
    expect(data!.deduction).toBe(result.deductionDetail.spouseDeduction);
    expect(data!.deduction).toBe(1_000_000_000);
    expect(data!.notes.join()).toContain("1,285,714,285원");
  });

  it("배우자가 없거나 비거주자면 서식이 없다", () => {
    expect(build(HEIRS.slice(1)).data).toBeNull();
    expect(build(HEIRS, "non_resident").data).toBeNull();
  });
});
