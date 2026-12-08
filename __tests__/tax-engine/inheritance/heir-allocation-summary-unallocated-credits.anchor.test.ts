/**
 * 상속인별 집계표 ⑬~⑮ ↔ §29 외국납부·§30 단기재상속 세액공제 (RO2612 B1 지적)
 *
 * 상속인별 배부(calcHeirAllocation)는 ⑬ = ⑪ + *4 − ⑫c(§28)까지만 상속인별로 빼고, §29·§30·조특법 특례
 * 세액공제는 상속인별로 배부하지 않는다. 그래서 그 공제가 있으면 집계표 ⑭·⑮ 합계가 엔진 결정세액과 다르다.
 * 상속인별 배부 기준은 상증법 §3의2①·상증령 §3①(과세표준 상당액 비율) 원문에 이 공제들의 배부 방법이
 * 적혀 있지 않아 「확인 필요」로 남기고, 표에 미반영 금액과 결정세액을 고지한다(표시 정합).
 */
import { describe, it, expect } from "vitest";
import { calcInheritanceTax } from "@/lib/tax-engine/inheritance-tax";
import { buildSummaryTable } from "@/lib/calc/heir-allocation-summary";
import type {
  Heir,
  InheritanceTaxInput,
} from "@/lib/tax-engine/types/inheritance-gift.types";

const HEIRS: Heir[] = [
  { id: "s", relation: "spouse" },
  { id: "c", relation: "child" },
];

function makeInput(foreignTaxPaid: number): InheritanceTaxInput {
  return {
    decedentType: "resident",
    deathDate: "2024-03-01",
    estateItems: [
      { id: "e1", category: "real_estate_land", name: "토지", marketValue: 3_000_000_000 },
    ],
    funeralExpense: 0,
    funeralIncludesBongan: false,
    debts: 0,
    debtItems: [],
    preGiftsWithin10Years: [],
    heirs: HEIRS,
    deductionInput: { heirs: HEIRS },
    creditInput: {
      priorGifts: [],
      isFiledOnTime: true,
      foreignTaxPaid,
      foreignInheritanceTaxBase: foreignTaxPaid > 0 ? 1_000_000_000 : undefined,
    },
    isGenerationSkip: false,
  };
}

const rowTotal = (d: ReturnType<typeof buildSummaryTable>, id: string) =>
  d.rows.find((r) => r.rowId === id)?.total ?? 0;

describe("집계표 — 상속인별로 배부하지 않은 §29·§30 세액공제 고지", () => {
  it("공제 없음 → 미반영 0, ⑮ 합계 = 결정세액", () => {
    const r = calcInheritanceTax(makeInput(0));
    const d = buildSummaryTable(r, HEIRS);
    expect(d.unallocatedCreditTotal).toBe(0);
    expect(rowTotal(d, "row-15-finalTax")).toBe(r.finalTax);
  });

  it("외국납부세액공제 → 미반영 금액 = §29 공제액, ⑮ 합계 ≠ 결정세액", () => {
    const r = calcInheritanceTax(makeInput(50_000_000));
    expect(r.creditDetail?.foreignTaxCredit).toBeGreaterThan(0);
    const d = buildSummaryTable(r, HEIRS);
    expect(d.unallocatedCreditTotal).toBe(r.creditDetail!.foreignTaxCredit);
    // 집계표 ⑮ 합계는 §29를 빼지 않은 값이라 결정세액과 다르다 — 그래서 고지가 필요하다
    expect(rowTotal(d, "row-15-finalTax")).not.toBe(r.finalTax);
  });
});
