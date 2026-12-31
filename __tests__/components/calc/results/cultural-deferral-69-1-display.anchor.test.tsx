/**
 * @vitest-environment jsdom
 *
 * 상증법 §69①1호 징수유예 차감 — 화면·PDF 표시 anchor (RO2612 별건, 2026-12-08)
 * | # | 주장 |
 * |---|---|
 * | D-1 | 상속인별 집계표: ⑬과 ⑭ 사이 「문화유산 등 징수유예」 행(상속인별 몫), ⑭ 라벨 「(⑬ − 징수유예) × 3%」, Σ⑮ = 결정세액 |
 * | D-2 | 귀속 방식 확인 필요 고지가 화면·PDF에 같은 문구로 나온다 |
 * | D-3 | 징수유예가 없으면 행·고지가 없고 ⑭ 라벨은 종전 「(⑬ × 3%)」 |
 * | D-4 | 세액공제 카드 §69 펼침: 「− 문화유산 등 징수유예(상증법 §74)」 항과 금액, 등식 = 기준 |
 * | D-5 | 옛 이력(echo 없음)은 §69 산식에 징수유예 항을 그리지 않는다 |
 * | D-6 | 입력 화면: 2022.12.31. 이전 상속개시 + 3호는 구 §12 2호 비과세 안내, 2023.1.1. 이후는 없음 |
 * | D-7 | 사이드바(결과 전): 2022.12.31. 이전 개시 3호 평가액을 비과세 추정에 넣는다 |
 */
import { describe, it, expect, afterEach } from "vitest";
import { createElement, isValidElement, type ReactElement, type ReactNode } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { render, screen, cleanup, fireEvent } from "@testing-library/react";
import { calcInheritanceTax } from "@/lib/tax-engine/inheritance-tax";
import type { EstateItem, Heir, InheritanceTaxInput } from "@/lib/tax-engine/types/inheritance-gift.types";
import { HeirAllocationSummaryTable } from "@/components/calc/results/HeirAllocationSummaryTable";
import { InheritanceHeirAllocationSection } from "@/lib/pdf/sections/inheritance-heir-allocation-section";
import { buildSummaryTable } from "@/lib/calc/heir-allocation-summary";
import { TaxCreditBreakdownCard } from "@/components/calc/TaxCreditBreakdownCard";
import { CulturalHeritageSection } from "@/components/calc/inheritance/CulturalHeritageSection";
import { computeInheritanceSummary } from "@/lib/stores/inheritance-summary";

afterEach(cleanup);

const txt = (h: string) => h.replace(/<[^>]+>/g, " ").replace(/\s+/g, " ").trim();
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

const SP = { id: "s1", relation: "spouse", name: "배우자", birthDate: "1950-01-01", isHeir: true } as Heir;
const CH = { id: "c1", relation: "child", name: "자녀", birthDate: "1970-01-01", isHeir: true } as Heir;
const HEIRS = [SP, CH];
const land: EstateItem = {
  id: "e1", category: "real_estate_land", name: "토지", marketValue: 3_000_000_000,
  heirAllocations: [{ heirId: "s1", amount: 1_500_000_000 }, { heirId: "c1", amount: 1_500_000_000 }],
} as EstateItem;
const heritage: EstateItem = {
  id: "e2", category: "other", name: "국가지정문화유산", marketValue: 1_000_000_000, culturalHeritageType: "designated",
  heirAllocations: [{ heirId: "c1", amount: 1_000_000_000 }],
} as EstateItem;
const mk = (items: EstateItem[], deathDate = "2026-06-01") => ({
  decedentType: "resident", deathDate, estateItems: items, funeralExpense: 0, funeralIncludesBongan: false, debts: 0,
  // 배우자공제 = 한도액으로 고정(30억 = 상한) — 이 시료가 검증하는 것은 배우자 실제 상속액 자동 계산이 아니다
  preGiftsWithin10Years: [], heirs: HEIRS, deductionInput: { heirs: HEIRS, spouseActualAmount: 3_000_000_000, deathDate }, creditInput: { isFiledOnTime: true },
}) as InheritanceTaxInput;

describe("상속인별 집계표 — 징수유예 행·⑭ 라벨·고지", () => {
  const r = calcInheritanceTax(mk([land, heritage]));

  it("D-1 ⑬·⑭ 사이 징수유예 행(자녀 69,586,983), ⑭ 라벨, Σ⑮ = 결정세액", () => {
    const d = buildSummaryTable(r, HEIRS);
    const ids = d.rows.map((x) => x.rowId);
    const i13 = ids.indexOf("row-13-preFiling");
    expect(ids[i13 + 1]).toBe("row-cultural-deferral");
    expect(ids[i13 + 2]).toBe("row-14-filingCredit");
    const row = d.rows[i13 + 1];
    expect(row.total).toBe(69_586_983);
    expect(row.perHeir.c1).toBe(69_586_983);
    expect(row.perHeir.s1).toBeNull();
    expect(d.rows[i13 + 2].label).toBe("신고세액공제 ((⑬ − 징수유예) × 3%)");
    expect(d.rows[i13 + 2].total).toBe(r.creditDetail.filingCredit);
    expect(d.rows.find((x) => x.rowId === "row-15-finalTax")?.total).toBe(r.finalTax);
  });

  it("D-2 귀속 방식 확인 필요 고지 — 화면·PDF 같은 문구", () => {
    const html = renderToStaticMarkup(createElement(HeirAllocationSummaryTable, { result: r, heirs: HEIRS }));
    expect(html).toContain('data-testid="heir-summary-cultural-deferral-note"');
    const msg = "징수유예를 상속인별로 나누는 방식을 정한 명문 규정·해석례를 찾지 못했습니다(확인 필요)";
    expect(txt(html)).toContain(msg);
    expect(txt(html)).toContain("상증법 §69①1호에 따라 신고세액공제 기준에서 뺍니다");
    expect(collectText(createElement(InheritanceHeirAllocationSection, { result: r, heirs: HEIRS })).join("")).toContain(msg);
  });

  it("D-3 징수유예 없으면 행·고지 없음, ⑭ 라벨 종전", () => {
    const r0 = calcInheritanceTax(mk([land]));
    const d = buildSummaryTable(r0, HEIRS);
    expect(d.rows.some((x) => x.rowId === "row-cultural-deferral")).toBe(false);
    expect(d.rows.find((x) => x.rowId === "row-14-filingCredit")?.label).toBe("신고세액공제 (⑬ × 3%)");
    expect(renderToStaticMarkup(createElement(HeirAllocationSummaryTable, { result: r0, heirs: HEIRS }))).not.toContain("cultural-deferral-note");
  });
});

describe("세액공제 카드 §69 산식", () => {
  const r = calcInheritanceTax(mk([land, heritage]));

  it("D-4 「− 문화유산 등 징수유예(상증법 §74)」 항과 금액, 등식 = 기준 208,413,017", () => {
    const { container } = render(
      <TaxCreditBreakdownCard
        credit={r.creditDetail}
        taxBeforeCredit={r.creditDetail.totalComputedTaxWithSurcharge ?? r.computedTax}
        computedTax={r.computedTax}
        culturalDeferral={r.creditDetail.filingCreditCulturalDeferral ?? 0}
      />,
    );
    for (const b of screen.queryAllByRole("button", { name: /펼치기/ })) fireEvent.click(b);
    const t = container.textContent ?? "";
    expect(r.creditDetail.filingCreditCulturalDeferral).toBe(69_586_983);
    expect(t).toContain("− 문화유산 등 징수유예(상증법 §74)");
    expect(t).toContain("278,000,000 − 0 − 69,586,983 = 208,413,017");
  });

  it("D-5 옛 이력(echo 없음)은 징수유예 항 없음", () => {
    const old = { ...r.creditDetail, filingCreditCulturalDeferral: undefined };
    const { container } = render(
      <TaxCreditBreakdownCard credit={old} taxBeforeCredit={r.computedTax} computedTax={r.computedTax}
        culturalDeferral={old.filingCreditCulturalDeferral ?? 0} />,
    );
    for (const b of screen.queryAllByRole("button", { name: /펼치기/ })) fireEvent.click(b);
    expect(container.textContent).not.toContain("문화유산 등 징수유예");
  });
});

describe("입력 화면·사이드바 — 구 §12 2호 시기 게이트", () => {
  it("D-6 2022-06-01 + 3호 → 비과세 안내, 2023-01-01 → 없음", () => {
    const noop = () => {};
    render(<CulturalHeritageSection item={heritage} onUpdate={noop} deathDate="2022-06-01" />);
    expect(screen.getByTestId("cultural-heritage-legacy-nontaxable-e2").textContent).toContain("구 상증법 §12 2호 비과세");
    cleanup();
    render(<CulturalHeritageSection item={heritage} onUpdate={noop} deathDate="2023-01-01" />);
    expect(screen.queryByTestId("cultural-heritage-legacy-nontaxable-e2")).toBeNull();
  });

  it("D-7 결과 전 사이드바 비과세 추정에 3호 평가액(10억) 포함 — 2023 이후 개시는 0", () => {
    const form = (deathDate: string) => ({
      estateItems: [land, heritage], stockItems: [], presumedItems: [], debtItems: [], priorGifts: [], exemptionItems: [],
      deathDate, valuationDate: deathDate,
    });
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    expect(computeInheritanceSummary(form("2022-06-01") as any, null).exemptEstimate).toBe(1_000_000_000);
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    expect(computeInheritanceSummary(form("2026-06-01") as any, null).exemptEstimate).toBe(0);
  });
});
