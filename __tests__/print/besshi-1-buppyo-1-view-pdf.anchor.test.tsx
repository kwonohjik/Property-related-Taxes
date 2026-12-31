/**
 * 별지 제1호서식 부표 1 — 화면 서식·PDF
 * 계획: docs/00-pm/inheritance-buppyo-3-2-and-attached-forms.plan.md §3
 */
import { describe, it, expect, afterEach, beforeAll } from "vitest";
import { cleanup, render, screen } from "@testing-library/react";
import { renderToBuffer } from "@react-pdf/renderer";
import { getDocument } from "pdfjs-dist/legacy/build/pdf.mjs";
import { BesshiFb1Buppyo1Section } from "@/components/calc/inheritance/besshi-1-buppyo-1";
import { buildBesshi1Buppyo1Data } from "@/lib/calc/besshi-1-buppyo-1-data";
import { InheritanceFb1Buppyo1PdfDocument } from "@/lib/pdf/InheritanceFb1Buppyo1PdfDocument";
import { calcInheritanceTax } from "@/lib/tax-engine/inheritance-tax";
import type { EstateItem, Heir, InheritanceTaxInput } from "@/lib/tax-engine/types/inheritance-gift.types";
import { registerLocalTestFonts } from "../_helpers/pdf-local-fonts";

afterEach(cleanup);
beforeAll(registerLocalTestFonts);

const DEATH = "2026-02-10";
const HEIRS: Heir[] = [{ id: "c1", relation: "child", name: "일", birthDate: "1973-01-01", isHeir: true }];
const ITEMS: EstateItem[] = [
  {
    id: "st", category: "unlisted_stock", name: "법인", marketValue: 600_000_000,
    familyBusinessCategory: "corporate_stock", heirAllocations: [{ heirId: "c1", amount: 600_000_000 }],
    corporateTotalAssets: 2_000_000_000, corporateNonBusinessAssets: { nonBusinessLand: 733_200_000 },
  },
];
const result = () =>
  calcInheritanceTax({
    decedentType: "resident", deathDate: DEATH, funeralExpense: 0, funeralIncludesBongan: false, debts: 0,
    estateItems: ITEMS, preGiftsWithin10Years: [], heirs: HEIRS,
    deductionInput: { heirs: HEIRS, deathDate: DEATH, familyBusinessDirectAmount: 380_000_000, familyBusinessYears: 18 },
    creditInput: { isFiledOnTime: true },
  } as InheritanceTaxInput);

describe("별지 1호 부표 1 화면·PDF", () => {
  it("①~⑦과 10~20년 줄의 ⑨·⑪을 그리고, 접혀 있어도 인쇄된다", () => {
    render(<BesshiFb1Buppyo1Section result={result()} estateItems={ITEMS} deathDate={DEATH} />);
    expect(screen.getByTestId("fbb1-box-6").textContent).toContain("63.34%");
    expect(screen.getByTestId("fbb1-box-7").textContent).toContain("380,040,000");
    expect(screen.getByTestId("fbb1-da-10").textContent).toContain("380,000,000");
    expect(screen.getByTestId("fbb1-da-20").textContent).not.toContain("380,");
    expect(screen.getByTestId("fbb1-box-6").closest("div.hidden")!.className).toContain("print:block");
  });

  it("PDF — A4 세로 1쪽", async () => {
    const data = buildBesshi1Buppyo1Data(result(), ITEMS, undefined, DEATH)!;
    const buf = await renderToBuffer(<InheritanceFb1Buppyo1PdfDocument data={data} />);
    const doc = await getDocument({ data: new Uint8Array(buf) }).promise;
    expect(doc.numPages).toBe(1);
    const page = await doc.getPage(1);
    // 테스트 글꼴에는 한글 글리프가 없어 금액으로 본다
    const text = (await page.getTextContent()).items.map((i) => ("str" in i ? i.str : "")).join("");
    expect(text).toContain("380,040,000");
    expect(text).toContain("380,000,000");
  });
});
