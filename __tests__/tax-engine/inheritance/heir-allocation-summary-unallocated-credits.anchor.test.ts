/**
 * 상속인별 집계표 ⑬~⑮ ↔ §29 외국납부·§30 단기재상속 세액공제 (RO2612 B1 지적 → 2026-12-08 안분 결정)
 *
 * 종전: 배부 엔진이 ⑬ = ⑪ + *4 − ⑫c(§28)까지만 빼고 §29·§30은 배부하지 않아, 공제가 있으면 집계표 ⑭·⑮ 합계가
 * 엔진 결정세액과 달랐다(상속인별 배부 기준을 직접 정한 해석례가 없어 「확인 필요」로 고지만 했다).
 * 지금: 사용자 결정(2026-12-08)으로 §29·§30 합계를 상증령 §3① 납부비율(⑪ 배부와 같은 과세표준상당액 비율)로
 * 납세의무자에게 안분해 ⑬에서 뺀다 → 「⑮ 합계 = 결정세액」으로 **의도적으로 반전**했다.
 * 안분 값의 정밀 anchor는 heir-allocation-other-credits-29-30.anchor.test.ts.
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

describe("집계표 — §29·§30 세액공제 상속인별 안분", () => {
  it("공제 없음 → 미반영 0, ⑮ 합계 = 결정세액", () => {
    const r = calcInheritanceTax(makeInput(0));
    const d = buildSummaryTable(r, HEIRS);
    expect(d.unallocatedCreditTotal).toBe(0);
    expect(d.otherCreditAllocatedTotal).toBe(0);
    expect(rowTotal(d, "row-15-finalTax")).toBe(r.finalTax);
  });

  it("외국납부세액공제 → 납부비율 안분액 = §29 공제액, 미배부 0, ⑮ 합계 = 결정세액", () => {
    const r = calcInheritanceTax(makeInput(50_000_000));
    expect(r.creditDetail?.foreignTaxCredit).toBeGreaterThan(0);
    const d = buildSummaryTable(r, HEIRS);
    expect(d.otherCreditAllocatedTotal).toBe(r.creditDetail!.foreignTaxCredit);
    expect(d.unallocatedCreditTotal).toBe(0);
    // 종전에는 ⑮ 합계 ≠ 결정세액(§29 미배부)이었다. 안분으로 합계가 결정세액과 같아진다(반올림 ±상속인 수 원).
    expect(Math.abs(rowTotal(d, "row-15-finalTax") - r.finalTax)).toBeLessThanOrEqual(HEIRS.length);
    expect(rowTotal(d, "row-15-finalTax")).toBe(r.finalTax);
  });
});
