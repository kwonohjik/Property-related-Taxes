/**
 * RO2612 X-inh — 상속 결과 화면 고지 anchor.
 *  (1) 비거주자: 가업상속공제(§18의2①)·영농상속공제(§18의3①)는 「거주자의 사망으로」 상속이 개시된 경우만
 *      적용 — 입력이 있어도 카드가 빠지는 이유를 한 줄로 고지한다(KoreanLaw 원문, 시행 20260102).
 *  (2) 상속인별 집계표: §29·§30 세액공제를 상속인별로 배부하지 않아 ⑭·⑮ 합계 ≠ 결정세액일 때 고지.
 */
import { describe, it, expect } from "vitest";
import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { calcInheritanceTax } from "@/lib/tax-engine/inheritance-tax";
import type {
  InheritanceTaxInput,
  Heir,
} from "@/lib/tax-engine/types/inheritance-gift.types";
import { DeductionBreakdownSection } from "@/components/calc/results/deduction-breakdown/DeductionBreakdownSection";
import { HeirAllocationSummaryTable } from "@/components/calc/results/HeirAllocationSummaryTable";

const txt = (h: string) => h.replace(/<[^>]+>/g, " ").replace(/\s+/g, " ").trim();
// eslint-disable-next-line @typescript-eslint/no-explicit-any
const show = (c: any, props: any) => renderToStaticMarkup(createElement(c, props));

const DEATH = "2024-03-01"; // §18의2·§18의3 시행(2023.1.1.) 이후
const HEIRS: Heir[] = [
  { id: "s", relation: "spouse" },
  { id: "c", relation: "child" },
];

function input(decedentType: "resident" | "non_resident", over: Partial<InheritanceTaxInput> = {}): InheritanceTaxInput {
  return {
    decedentType,
    deathDate: DEATH,
    estateItems: [{ id: "e1", category: "real_estate_land", name: "토지", marketValue: 3_000_000_000 }],
    funeralExpense: 0,
    funeralIncludesBongan: false,
    debts: 0,
    debtItems: [],
    preGiftsWithin10Years: [],
    heirs: HEIRS,
    deductionInput: { heirs: HEIRS, decedentType },
    creditInput: { priorGifts: [], isFiledOnTime: true },
    isGenerationSkip: false,
    ...over,
  } as InheritanceTaxInput;
}

describe("비거주자 — 가업·영농상속공제 배제 사유 고지", () => {
  const withBiz = (t: "resident" | "non_resident") =>
    calcInheritanceTax(
      input(t, { deductionInput: { heirs: HEIRS, decedentType: t, familyBusinessDirectAmount: 1_000_000_000 } } as Partial<InheritanceTaxInput>),
    );

  it("비거주자 + 가업 입력 → 카드 대신 §18의2①·§18의3① 「거주자의 사망」 사유 한 줄", () => {
    const r = withBiz("non_resident");
    expect(r.deductionDetail.familyBusinessDeduction).toBe(0);
    const s = txt(show(DeductionBreakdownSection, { result: r, heirs: HEIRS, deathDate: DEATH }));
    expect(s).toContain("비거주자 — 가업상속공제(§18의2①)·영농상속공제(§18의3①)는 거주자의 사망으로 개시된 상속에만 적용");
  });

  it("2023.1.1. 전 상속개시는 구 §18② 인용 (§18의2·§18의3 분리 전)", () => {
    const r = withBiz("non_resident");
    const s = txt(show(DeductionBreakdownSection, { result: r, heirs: HEIRS, deathDate: "2022-06-01" }));
    expect(s).toContain("가업상속공제·영농상속공제(구 §18②)는 거주자의 사망으로 개시된 상속에만 적용");
  });

  it("비거주자라도 가업·영농 입력이 없으면 고지하지 않는다", () => {
    const r = calcInheritanceTax(input("non_resident"));
    const s = txt(show(DeductionBreakdownSection, { result: r, heirs: HEIRS, deathDate: DEATH }));
    expect(s).not.toContain("§18의2①");
  });

  it("거주자는 고지 없이 가업 카드", () => {
    const r = withBiz("resident");
    const s = txt(show(DeductionBreakdownSection, { result: r, heirs: HEIRS, deathDate: DEATH }));
    expect(s).toContain("가업상속 공제 (§18의2)");
    expect(s).not.toContain("거주자의 사망으로 개시된 상속에만");
  });
});

describe("상속인별 집계표 — §29·§30 미배부 고지", () => {
  it("외국납부세액공제가 있으면 미반영 금액·결정세액을 고지", () => {
    const r = calcInheritanceTax(
      input("resident", {
        creditInput: { priorGifts: [], isFiledOnTime: true, foreignTaxPaid: 50_000_000, foreignInheritanceTaxBase: 1_000_000_000 },
      }),
    );
    const html = show(HeirAllocationSummaryTable, { result: r, heirs: HEIRS });
    expect(html).toContain('data-testid="heir-summary-unallocated-credit-note"');
    const s = txt(html);
    expect(s).toContain(`${r.creditDetail!.foreignTaxCredit.toLocaleString()}원`);
    expect(s).toContain(`결정세액 ${r.finalTax.toLocaleString()}원`);
  });

  it("공제가 없으면 고지 없음", () => {
    const r = calcInheritanceTax(input("resident"));
    expect(show(HeirAllocationSummaryTable, { result: r, heirs: HEIRS })).not.toContain("heir-summary-unallocated-credit-note");
  });
});
