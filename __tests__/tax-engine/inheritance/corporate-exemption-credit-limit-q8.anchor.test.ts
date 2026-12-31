/**
 * 영리법인 면제분은 외국납부(§29)·단기재상속(§30) 세액공제의 한도에서도 뺀다 (세액공제 리뷰 Q-8)
 *
 * 사용자 결정(2026-12-29):
 *   공제 한도 = max(0, 산출세액(§26, 할증 제외) − 증여세액공제(§28·조특 특례) − 영리법인 공제·면제)
 *   §29·§30③ 문언은 영리법인 면제를 말하지 않고, 면제와 공제의 순서를 직접 정한 규정·해석례는 찾지 못했다(확인 필요).
 *   면제세액 자체는 종전대로 공제 전 산출세액 × 영리법인 비율이다.
 */
import { describe, it, expect } from "vitest";
import { calcInheritanceTax } from "@/lib/tax-engine/inheritance-tax";
import type { Heir, InheritanceTaxInput } from "@/lib/tax-engine/types/inheritance-gift.types";

const H = {
  a: { id: "a", relation: "child", name: "아들", birthDate: "1975-01-01" },
  g: { id: "g", relation: "legatee", name: "손녀", birthDate: "2000-01-01", isHeir: false, isGenerationSkipBeneficiary: true },
  co: { id: "co", relation: "corporate", name: "법인", isHeir: false, isForProfit: true },
} as unknown as Record<string, Heir>;

/** 현금 30억 한 건을 받은 사람별로 나눈다 */
const SINGLE = { a: 15e8, co: 15e8 }; // 할증 없음
const SKIP = { a: 10e8, g: 5e8, co: 15e8 }; // 손녀 세대생략 할증 있음

function run(split: Record<string, number>, credit: object) {
  const heirs = Object.keys(split).map((k) => H[k]);
  const r = calcInheritanceTax({
    decedentType: "resident", deathDate: "2026-05-01", funeralExpense: 0, funeralIncludesBongan: false, debts: 0,
    estateItems: [{
      id: "c", category: "cash", name: "현금", marketValue: 30e8,
      heirAllocations: Object.entries(split).map(([heirId, amount]) => ({ heirId, amount })),
    }],
    preGiftsWithin10Years: [], heirs, deductionInput: { heirs },
    creditInput: { priorGifts: [], isFiledOnTime: true, ...credit },
  } as unknown as InheritanceTaxInput);
  const sum15 = Object.values(r.heirAllocationResult!.perHeir)
    .filter((h) => h.isTaxPayer !== false)
    .reduce((s, h) => s + h.finalTax, 0);
  const exemption = r.corporateExemption?.amount ?? 0;
  return { r, c: r.creditDetail, sum15, exemption };
}
/** 1년 이내 재상속(공제율 100%) — 전의 산출세액이 그대로 §30 공제액이다 */
const shortTerm = (taxPaid: number) => ({
  shortTermReinheritPriorDeathDate: "2025-10-01", shortTermReinheritTaxPaid: taxPaid,
});
const limitWarnings = (w: string[]) => w.filter((s) => s.includes("영리법인 면제세액을 외국납부·단기재상속세액공제의 한도에서 뺐습니다"));

describe("Q-8 — §30 한도에서 영리법인 면제를 뺀다", () => {
  it("할증이 있으면 할증분은 남는다: §30 6억 → 결정세액 40,710,851(종전 0)", () => {
    const { r, c, sum15, exemption } = run(SKIP, shortTerm(6e8));
    expect([r.computedTax, r.generationSkipSurcharge]).toEqual([838_000_000, 41_969_949]);
    expect(c.shortTermReinheritCredit).toBe(838_000_000 - exemption);
    expect(r.finalTax).toBe(40_710_851);
    expect(sum15).toBe(r.finalTax);
    expect(c.shortTermReinheritDetail).toMatchObject({ limit: 838_000_000 - exemption, corporateExemptedTax: exemption });
    expect(c.shortTermReinheritDetail).not.toHaveProperty("corporatePriorGiftCredit");
    expect(limitWarnings(r.warnings)).toHaveLength(1);
  });

  it("할증이 없으면 결정세액은 그대로 0이고, 공제액만 남은 한도까지로 준다", () => {
    const { r, c, sum15, exemption } = run(SINGLE, shortTerm(6e8));
    expect(exemption).toBe(419_699_499);
    expect(c.shortTermReinheritCredit).toBe(838_000_000 - 419_699_499);
    expect([r.finalTax, sum15]).toEqual([0, 0]);
  });

  it.each([
    ["할증 없음", SINGLE, 114_751_486],
    ["할증 있음", SKIP, 155_462_336],
  ])("한도에 걸리지 않으면(%s · 3억) 종전 값이고 안내도 없다", (_, split, finalTax) => {
    const { r, c, sum15 } = run(split, shortTerm(3e8));
    expect(c.shortTermReinheritCredit).toBe(3e8);
    expect(r.finalTax).toBe(finalTax);
    expect(sum15).toBe(finalTax);
    expect(limitWarnings(r.warnings)).toEqual([]);
  });
});

describe("Q-8 — §29 한도에서 영리법인 면제를 뺀다", () => {
  const foreign = { foreignTaxPaid: 9e8, foreignInheritanceTaxBase: 30e8 };

  it("외국세액이 커도 할증분은 남는다 — 배부표 합 = 결정세액", () => {
    const { r, c, sum15, exemption } = run(SKIP, foreign);
    expect(c.foreignTaxCredit).toBe(838_000_000 - exemption);
    expect(r.finalTax).toBe(40_710_851);
    expect(sum15).toBe(r.finalTax);
    expect(limitWarnings(r.warnings)).toHaveLength(1);
    expect(r.breakdown.some((s) => s.label.includes("영리법인 면제"))).toBe(true);
  });

  it("§29와 §30이 함께면 §29가 먼저이고, 남은 한도가 없으면 §30은 0", () => {
    const { r, c, sum15, exemption } = run(SKIP, { ...foreign, ...shortTerm(3e8) });
    expect([c.foreignTaxCredit, c.shortTermReinheritCredit]).toEqual([838_000_000 - exemption, 0]);
    expect(r.finalTax).toBe(40_710_851);
    expect(sum15).toBe(r.finalTax);
  });
});
