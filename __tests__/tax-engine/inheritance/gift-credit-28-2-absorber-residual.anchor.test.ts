/**
 * §28② 후단 — 「각자가 납부할 상속세액에서 공제」: 상속인별 증여세액공제는 그 사람의 산출세액(⑪ + 할증)을 넘지 않는다.
 *
 * 입력: 자녀 A·B + 세대생략 손자(수유자), 현금 16억(B 10.72억 · 손자 5.28억), 2016-12-01 증여 B 10억 · A 31억.
 * A의 ⑪은 2,137,500,000 × 30.5억 ÷ 51.95억 = 1,254,932,627.52 → 반올림 …628이지만, 상속인별 ⑪ 합을 배부대상
 * 산출세액에 맞추는 끝수 조정으로 …627이 된다. 한도를 조정 전 값에서 반올림하면 ⑫가 …628이 되어 ⑮ = −1이었다.
 */
import { describe, it, expect } from "vitest";
import { calcInheritanceTax } from "@/lib/tax-engine/inheritance-tax";
import type { Heir, InheritanceTaxInput, PriorGift } from "@/lib/tax-engine/types/inheritance-gift.types";

const HEIRS: Heir[] = [
  { id: "a", relation: "child", name: "A", birthDate: "1975-01-01" },
  { id: "b", relation: "child", name: "B", birthDate: "1977-01-01" },
  { id: "g", relation: "legatee", name: "손자", birthDate: "2000-01-01", isGenerationSkipBeneficiary: true },
];
const gift = (doneeId: string, giftAmount: number, giftTaxPaid: number) =>
  ({ giftDate: "2016-12-01", isHeir: true, doneeId, giftAmount, giftTaxPaid }) as PriorGift;
const GIFTS = [gift("b", 1_000_000_000, 310_000_000), gift("a", 3_100_000_000, 1_612_000_000)];

describe.each([true, false])("끝수 조정을 받은 상속인의 §28② 한도 (기한 내 신고 %s)", (isFiledOnTime) => {
  const r = calcInheritanceTax({
    decedentType: "resident", deathDate: "2026-06-01", funeralExpense: 0, funeralIncludesBongan: false, debts: 0,
    estateItems: [{
      id: "c", category: "cash", name: "현금", marketValue: 1_600_000_000,
      heirAllocations: [{ heirId: "b", amount: 1_072_000_000 }, { heirId: "g", amount: 528_000_000 }],
    }],
    preGiftsWithin10Years: GIFTS, heirs: HEIRS, deductionInput: { heirs: HEIRS },
    creditInput: { priorGifts: GIFTS, isFiledOnTime },
  } as InheritanceTaxInput);
  const ph = r.heirAllocationResult!.perHeir;

  it("A의 ⑫ = ⑪ = 1,254,932,627 · ⑮ = 0 (종전 ⑫ …628 · ⑮ −1)", () => {
    expect(ph.a.computedTaxShare).toBe(1_254_932_627);
    expect(ph.a.priorGiftCredit).toBe(1_254_932_627);
    expect(ph.a.priorGiftCreditLimit).toBe(1_254_932_627);
    expect(ph.a.finalTax).toBe(0);
  });

  it("요약 §28 = Σ상속인별 ⑫ · Σ⑮ = 결정세액", () => {
    expect(r.creditDetail!.giftTaxCredit).toBe(1_564_932_627);
    expect(r.finalTax).toBe(isFiledOnTime ? 613_058_938 : 632_019_524);
    expect(Object.values(ph).reduce((s, h) => s + h.finalTax, 0)).toBe(r.finalTax);
    expect(Object.values(ph).every((h) => h.finalTax >= 0)).toBe(true);
  });
});
