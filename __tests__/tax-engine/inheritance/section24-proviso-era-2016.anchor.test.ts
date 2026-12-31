/**
 * 상증법 §24 단서(제3호는 과세가액 5억원 초과 시에만)의 시행 시기 — 세액공제 리뷰 2026-12-25 N-08
 *
 * 단서는 2015.12.15. 개정(법률 제13557호, 2016.1.1. 시행)으로 신설됐고, 부칙 제2조가 「이 법 시행 이후 상속이
 * 개시되거나 증여받는 경우부터」로 정한다. 2015.3.19. 시행본 §24에는 단서가 없다.
 * ⇒ 2015.12.31. 이전 개시분은 과세가액이 5억원 이하라도 가산한 증여재산(공제액 차감 후)을 한도에서 뺀다.
 */
import { describe, it, expect } from "vitest";
import { calcInheritanceTax } from "@/lib/tax-engine/inheritance-tax";
import { applyDeductionLimit } from "@/lib/tax-engine/deductions/inheritance-deduction-limit";
import type { Heir, InheritanceTaxInput } from "@/lib/tax-engine/types/inheritance-gift.types";

const D = { id: "d", relation: "child", name: "딸", birthDate: "1975-01-01", isHeir: true } as Heir;

/** 딸 1명 · 현금 상속 · 2010-03-01 딸에게 증여 3억(증여세 3천만) · 기한 내 신고 */
function run(deathDate: string, cash: number) {
  const gifts = [
    { giftDate: "2010-03-01", isHeir: true, doneeId: "d", doneeName: "딸", beneficiaryType: "individual", doneeRelation: "lineal_descendant", giftAmount: 300_000_000, giftTaxPaid: 30_000_000 },
  ];
  return calcInheritanceTax({
    decedentType: "resident",
    deathDate,
    estateItems: [{ id: "c", category: "cash", name: "현금", marketValue: cash, heirAllocations: [{ heirId: "d", amount: cash }] }],
    funeralExpense: 0,
    funeralIncludesBongan: false,
    debts: 0,
    preGiftsWithin10Years: gifts,
    heirs: [D],
    deductionInput: { heirs: [D] },
    creditInput: { priorGifts: gifts, isFiledOnTime: true },
  } as unknown as InheritanceTaxInput);
}

describe("§24 단서 시기 — 상속개시일 2016.1.1. 경계", () => {
  it("2015-12-31 개시 · 과세가액 4.45억 → 3호를 뺀다: 과세표준 2.7억 · 결정 12,600,000", () => {
    // 과세가액 1.5억 + 3억 − 장례비 5백만 = 445,000,000
    // 한도 445,000,000 − (3억 − §53 3천만) = 175,000,000 → 과세표준 270,000,000
    // 산출 270,000,000 × 20% − 1천만 = 44,000,000 · §28 30,000,000 · 신고 10% 1,400,000
    const r = run("2015-12-31", 150_000_000);
    expect(r.taxableEstateValue).toBe(445_000_000);
    expect(r.deductionDetail.deductionLimitDetail?.netPriorGiftDeducted).toBe(270_000_000);
    expect(r.taxBase).toBe(270_000_000);
    expect(r.computedTax).toBe(44_000_000);
    expect(r.finalTax).toBe(12_600_000);
  });

  it("2015-12-31 개시 · 과세가액이 5억원을 넘어도 과세표준은 같다(증여분만 남는다)", () => {
    const r = run("2015-12-31", 210_000_000);
    expect(r.taxableEstateValue).toBe(505_000_000);
    expect(r.taxBase).toBe(270_000_000);
    expect(r.finalTax).toBe(12_600_000);
  });

  it("2016-01-01 개시 · 과세가액 4.45억 → 단서로 3호를 빼지 않는다: 과세표준 0", () => {
    const r = run("2016-01-01", 150_000_000);
    expect(r.deductionDetail.deductionLimitDetail?.netPriorGiftDeducted).toBe(0);
    expect(r.taxBase).toBe(0);
    expect(r.finalTax).toBe(0);
  });

  it("2016-01-01 개시 · 과세가액 5억원 경계 — 5억원 이하면 빼지 않고 초과하면 뺀다", () => {
    expect(run("2016-01-01", 205_000_000).taxBase).toBe(0); // 과세가액 정확히 5억
    expect(run("2016-01-01", 205_000_001).taxBase).toBeGreaterThan(0);
  });

  it("applyDeductionLimit — 상속개시일을 주지 않으면 현행 규정, 두 경로(수증자 전체·상속인만)가 같은 시기를 쓴다", () => {
    const limit = (deathDate?: string) => [
      applyDeductionLimit(1_000_000_000, 400_000_000, 100_000_000, undefined, deathDate).ceiling,
      applyDeductionLimit(1_000_000_000, 400_000_000, 0, { totalPriorGiftAmount: 100_000_000 }, deathDate).ceiling,
    ];
    expect(limit()).toEqual([400_000_000, 400_000_000]);
    expect(limit("2016-01-01")).toEqual([400_000_000, 400_000_000]);
    expect(limit("2015-12-31")).toEqual([300_000_000, 300_000_000]);
  });
});
