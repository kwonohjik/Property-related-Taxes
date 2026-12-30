/**
 * 별지 제9호서식 부표 3의2 — 화면 서식·PDF (선택 출력 통합 PDF 포함)
 * 계획: docs/00-pm/inheritance-buppyo-3-2-and-attached-forms.plan.md §2·§5
 */
import { describe, it, expect, afterEach, beforeAll } from "vitest";
import { cleanup, render, screen } from "@testing-library/react";
import { renderToBuffer } from "@react-pdf/renderer";
import { getDocument } from "pdfjs-dist/legacy/build/pdf.mjs";
import { BesshiBuppyo32Section } from "@/components/calc/inheritance/besshi-buppyo-3-2";
import { buildBuppyo32Data } from "@/lib/calc/besshi-buppyo-3-2-data";
import { InheritanceBuppyo32PdfDocument } from "@/lib/pdf/InheritanceBuppyo32PdfDocument";
import { calcInheritanceTax } from "@/lib/tax-engine/inheritance-tax";
import type { EstateItem, Heir, InheritanceTaxInput } from "@/lib/tax-engine/types/inheritance-gift.types";
import { registerLocalTestFonts } from "../_helpers/pdf-local-fonts";

afterEach(cleanup);
beforeAll(registerLocalTestFonts);

const DEATH = "2026-02-10";
const HEIRS: Heir[] = [
  { id: "s", relation: "spouse", name: "배우", birthDate: "1949-01-01", isHeir: true },
  { id: "c1", relation: "child", name: "일", birthDate: "1973-01-01", isHeir: true },
];
const ITEMS: EstateItem[] = [
  { id: "a", category: "real_estate_land", name: "토지", marketValue: 2_000_000_000, heirAllocations: [{ heirId: "s", amount: 2_000_000_000 }] },
];
const result = () =>
  calcInheritanceTax({
    decedentType: "resident", deathDate: DEATH, funeralExpense: 0, funeralIncludesBongan: false, debts: 0,
    estateItems: ITEMS, preGiftsWithin10Years: [], heirs: HEIRS,
    deductionInput: { heirs: HEIRS, deathDate: DEATH }, creditInput: { isFiledOnTime: true },
  } as InheritanceTaxInput);
const props = () => ({ result: result(), heirs: HEIRS, estateItems: ITEMS, priorGifts: [], deathDate: DEATH });

describe("부표 3의2 화면·PDF", () => {
  it("15칸을 항목명과 금액으로 그리고, 접혀 있어도 인쇄된다", () => {
    render(<BesshiBuppyo32Section {...props()} />);
    expect(screen.getAllByTestId(/^bp32-box-\d+$/)).toHaveLength(15);
    expect(screen.getByTestId("bp32-box-5").textContent).toContain("2,000,000,000");
    expect(screen.getByTestId("bp32-box-12").textContent).toContain("3/5");
    expect(screen.getByTestId("bp32-box-5").closest("div.hidden")!.className).toContain("print:block");
    // 좁은 화면 — 표는 가로 스크롤 안 · 주석은 흰 서식 종이 밖(다크에서 흰 바탕에 밝은 글자가 되지 않게)
    expect(screen.getByTestId("bp32-box-5").closest('[data-testid="hsc-scroll"]')).not.toBeNull();
    expect(screen.getByTestId("bp32-notes").closest(".print-new-page-after-selection")).toBeNull();
  });

  it("PDF — A4 세로 1쪽에 ⑭·⑮ 금액까지 들어간다", async () => {
    const data = buildBuppyo32Data(props())!;
    const buf = await renderToBuffer(<InheritanceBuppyo32PdfDocument data={data} />);
    const doc = await getDocument({ data: new Uint8Array(buf) }).promise;
    expect(doc.numPages).toBe(1);
    const page = await doc.getPage(1);
    const text = (await page.getTextContent()).items.map((i) => ("str" in i ? i.str : "")).join("");
    // 테스트 글꼴에는 한글 글리프가 없어 금액으로 본다 — ⑭·⑮
    expect(text).toContain(data.limit!.toLocaleString("ko-KR"));
    expect(text).toContain(data.deduction.toLocaleString("ko-KR"));
    const { width, height } = page.getViewport({ scale: 1 });
    expect(height).toBeGreaterThan(width);
  });
});
