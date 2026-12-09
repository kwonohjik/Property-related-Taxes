/**
 * 상속인별 집계표 — 공과금·채무 합산 입력 행·고지 렌더 anchor (RO2612 확인 필요 1 · 사용자 결정 B)
 *
 * 화면(HeirAllocationSummaryTable)과 PDF(InheritanceHeirAllocationSection)가 같은 buildSummaryTable·고지 단일 소스를 써서
 * ㉡ 「공과금·채무 합산 입력」 행(합계·상속인별)과 법정상속분 배분 고지를 함께 보이는지 단언한다.
 */
import { describe, it, expect } from "vitest";
import { createElement, isValidElement, type ReactElement, type ReactNode } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { calcInheritanceTax } from "@/lib/tax-engine/inheritance-tax";
import type { EstateItem, Heir, InheritanceTaxInput } from "@/lib/tax-engine/types/inheritance-gift.types";
import { HeirAllocationSummaryTable } from "@/components/calc/results/HeirAllocationSummaryTable";
import { InheritanceHeirAllocationSection } from "@/lib/pdf/sections/inheritance-heir-allocation-section";

function collectText(node: ReactNode, acc: string[] = []): string[] {
  if (node == null || typeof node === "boolean") return acc;
  if (typeof node === "string" || typeof node === "number") { acc.push(String(node)); return acc; }
  if (Array.isArray(node)) { node.forEach((n) => collectText(n, acc)); return acc; }
  if (isValidElement(node)) {
    const el = node as ReactElement<{ children?: ReactNode }>;
    if (typeof el.type === "function") return collectText((el.type as (p: unknown) => ReactNode)(el.props), acc);
    collectText(el.props.children, acc);
  }
  return acc;
}

const SP: Heir = { id: "sp", relation: "spouse", name: "배우자" };
const CH: Heir = { id: "ch", relation: "child", name: "장남", birthDate: "1975-01-01" };
const C2: Heir = { id: "c2", relation: "child", name: "차남", birthDate: "1977-01-01" };
const HEIRS = [SP, CH, C2];
const unsplit = { id: "e", category: "cash", name: "현금", marketValue: 2_000_000_000 } as EstateItem;

const mk = (debts: number): InheritanceTaxInput =>
  ({
    decedentType: "resident", deathDate: "2024-06-01", estateItems: [unsplit], funeralExpense: 0, funeralIncludesBongan: false, debts,
    preGiftsWithin10Years: [], heirs: HEIRS, deductionInput: { heirs: HEIRS, deathDate: "2024-06-01" },
    creditInput: { priorGifts: [], isFiledOnTime: true },
  }) as InheritanceTaxInput;

describe("공과금·채무 합산 입력 2억 — 화면·PDF", () => {
  const r = calcInheritanceTax(mk(200_000_000));

  it("화면: ㉡ 합산 입력 행(합계 200,000,000 · 배우자 85,714,286) + 법정상속분 고지", () => {
    const html = renderToStaticMarkup(createElement(HeirAllocationSummaryTable, { result: r, heirs: HEIRS }));
    expect(html).toContain('data-testid="heir-summary-row-row-b-debt-aggregate"');
    expect(html).toContain("공과금·채무 합산 입력 (법정상속분 배분)");
    expect(html).toContain("85,714,286");
    expect(html).toContain('data-testid="heir-summary-aggregate-debt-legal-share-note"');
    expect(html).toContain("국세기본법 §24③ · 국세기본법 시행령 §11④");
  });

  it("PDF: 같은 행 라벨·합계와 고지", () => {
    const text = collectText(InheritanceHeirAllocationSection({ result: r, heirs: HEIRS })).join(" ");
    expect(text).toContain("㉡ 공과금·채무 합산 입력 (법정상속분 배분)");
    expect(text).toContain("200,000,000");
    expect(text).toContain("법정상속분(민법 §1009 · 대법원 97다8809)");
  });

  it("합산 입력이 없으면 행·고지 없음", () => {
    const html = renderToStaticMarkup(createElement(HeirAllocationSummaryTable, { result: calcInheritanceTax(mk(0)), heirs: HEIRS }));
    expect(html).not.toContain("row-b-debt-aggregate");
    expect(html).not.toContain("aggregate-debt-legal-share-note");
  });
});
