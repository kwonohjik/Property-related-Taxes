/**
 * 별지 제9호서식 부표 4 — 화면 표·인쇄 선택 조건·PDF 쪽 넘김 (계획서 §3 · §5 B1·B13·B14)
 */
import { describe, it, expect, afterEach, beforeAll } from "vitest";
import { cleanup, render, renderHook, screen, within } from "@testing-library/react";
import { renderToBuffer } from "@react-pdf/renderer";
import { getDocument } from "pdfjs-dist/legacy/build/pdf.mjs";
import { BesshiBuppyo4Section } from "@/components/calc/inheritance/besshi-buppyo-4";
import { useInheritanceResultDerived } from "@/components/calc/results/useInheritanceResultDerived";
import { buildBuppyo4Data } from "@/lib/calc/besshi-buppyo-4-data";
import { InheritanceBuppyo4PdfDocument } from "@/lib/pdf/InheritanceBuppyo4PdfDocument";
import { InheritanceSelectedBesshiPages } from "@/lib/pdf/inheritance-besshi-pages";
import { PRINT_LANDSCAPE_SHEET } from "@/lib/print/landscape-sheet";
import { calcInheritanceTax } from "@/lib/tax-engine/inheritance-tax";
import type { Heir } from "@/lib/tax-engine/types/inheritance-gift.types";
import type { InheritanceTaxInput } from "@/lib/tax-engine/types/inheritance-gift.types";
import type { PresumedInheritanceItem } from "@/lib/tax-engine/types/inheritance-gift.types";
import { registerLocalTestFonts } from "../_helpers/pdf-local-fonts";

afterEach(cleanup);
beforeAll(registerLocalTestFonts);

const DEATH = "2023-10-15";
const HEIRS = [{ id: "c1", relation: "child", name: "자녀", birthDate: "1970-01-01", isHeir: true }] as Heir[];
const row = (name: string, receivedDate: string, amount: number, verifiedUseAmount = 0) => ({
  id: name, name, receivedDate, amount, verifiedUseAmount,
});
const realEstate = (rows: PresumedInheritanceItem["rows"]): PresumedInheritanceItem => ({
  id: "re", category: "real_estate", amountWithin1Y: 0, amountWithin2Y: 0, verifiedUseAmount: 0, rows,
});
const NTS = [realEstate([row("오피스텔 101호", "2023-02-15", 500_000_000, 200_000_000)])];

const calc = (presumedItems?: PresumedInheritanceItem[]) =>
  calcInheritanceTax({
    decedentType: "resident", deathDate: DEATH, funeralExpense: 0, funeralIncludesBongan: false, debts: 0,
    estateItems: [{ id: "e", category: "cash", name: "예금", marketValue: 1_000_000_000 }],
    preGiftsWithin10Years: [], heirs: HEIRS, deductionInput: { heirs: HEIRS, deathDate: DEATH },
    creditInput: { isFiledOnTime: true }, ...(presumedItems ? { presumedItems } : {}),
  } as unknown as InheritanceTaxInput);

const cells = (testId: string) =>
  within(screen.getByTestId(testId)).getAllByRole("cell", { hidden: true }).map((c) => c.textContent?.trim());

describe("화면", () => {
  it("국세청 작성사례 02의 (갑)·(을) 기입값", () => {
    render(<BesshiBuppyo4Section result={calc(NTS)} deathDate={DEATH} />);
    expect(cells("bp4-gap-02").slice(1)).toEqual([
      "500,000,000", "[√]여 [ ]부", "200,000,000", "300,000,000", "100,000,000", "[√]여 [ ]부", "200,000,000",
    ]);
    expect(cells("bp4-gap-01").slice(1)).toEqual(["", "[ ]여 [ ]부", "", "", "", "[ ]여 [ ]부", ""]);
    expect(cells("bp4-gap-asset-total").at(-1)).toBe("200,000,000");
    expect(cells("bp4-gap-debt-total").at(-1)).toBe("");
    expect(screen.getByTestId("bp4-total").textContent).toContain("200,000,000 원");
    expect(cells("bp4-eul-asset-0")).toEqual([
      "02", "오피스텔 101호", "2023-02-15", "500,000,000", "", "", "200,000,000", "", "", "", "", "300,000,000",
    ]);
  });

  it("채권자 구분 — (갑) Ⅰ·Ⅱ 줄과 (을) ⑪ 체크, Ⅱ의 ⑫·⑮는 회색 칸", () => {
    const debt = (lenders: ("institution" | "other" | undefined)[]): PresumedInheritanceItem => ({
      id: "d", category: "financial_debt", amountWithin1Y: 0, amountWithin2Y: 0, verifiedUseAmount: 0,
      rows: lenders.map((lender, i) => ({ ...row(`채권자${i}`, "2023-05-01", 600_000_000), lender })),
    });
    render(<BesshiBuppyo4Section result={calc([debt(["institution", "other"])])} />);
    expect(cells("bp4-gap-debt-1").slice(1)).toEqual(["600,000,000", "[√]여 [ ]부", "0", "600,000,000", "", "[ ]여 [ ]부", ""]);
    expect(cells("bp4-gap-debt-2").slice(1)).toEqual(["600,000,000", "", "0", "600,000,000", "", "[ ]여 [ ]부", ""]);
    expect(cells("bp4-gap-debt-total").at(-1)).toBe("1,000,000,000");
    expect([0, 1, 2].map((i) => cells(`bp4-eul-debt-${i}`)[0])).toEqual(["[√]여 [ ]부", "[ ]여 [√]부", "[ ]여 [ ]부"]);
    cleanup();
    render(<BesshiBuppyo4Section result={calc([debt(["institution"])])} />);
    expect(cells("bp4-gap-debt-1").slice(1)).toEqual([
      "600,000,000", "[√]여 [ ]부", "0", "600,000,000", "120,000,000", "[√]여 [ ]부", "480,000,000",
    ]);
  });

  it("(을) 가·나는 서식대로 10줄씩이고, 넘으면 늘어난다", () => {
    const many = Array.from({ length: 13 }, (_, i) => row(`토지${i + 1}`, "2023-02-15", 50_000_000));
    render(<BesshiBuppyo4Section result={calc([realEstate(many)])} />);
    expect(screen.getAllByTestId(/^bp4-eul-asset-\d+$/)).toHaveLength(13);
    expect(screen.getAllByTestId(/^bp4-eul-debt-\d+$/)).toHaveLength(10);
  });

  it("(갑)·(을)은 접혀 있어도 가로 쪽에 인쇄된다", () => {
    render(<BesshiBuppyo4Section result={calc(NTS)} />);
    for (const id of ["bp4-gap", "bp4-eul"]) {
      const sheet = screen.getByTestId(id);
      expect(sheet.className).toContain(PRINT_LANDSCAPE_SHEET);
      expect(sheet.parentElement!.className).toContain("hidden print:block");
    }
  });
});

describe("B14 화면 표시 조건 = 인쇄 선택 조건", () => {
  const available = (result: ReturnType<typeof calc>) =>
    renderHook(() =>
      useInheritanceResultDerived({
        result, heirs: HEIRS, estateItems: [], priorGifts: [], deathDate: DEATH, installmentEnabled: false,
        paymentInKindEnabled: false, paymentInKindIneligibleAmount: "", paymentInKindLaterIneligibleAmount: "", paymentInKindRequestedAmount: "", paymentInKindApplicationDate: "", lateFilingDate: "", isUnfiled: false,
      }),
    ).result.current.availablePrintIds.has("besshi-buppyo-4");

  it.each([
    ["명세 있음", NTS, true],
    ["기준 미달도 표시", [realEstate([row("a", "2023-02-15", 10_000_000)])], true],
    ["금액 없는 항목", [realEstate([])], false],
    ["입력 없음", undefined, false],
  ] as const)("%s", (_n, items, shown) => {
    const result = calc(items as PresumedInheritanceItem[] | undefined);
    const { container } = render(<BesshiBuppyo4Section result={result} />);
    expect(container.innerHTML !== "").toBe(shown);
    expect(available(result)).toBe(shown);
  });
});

describe("PDF", () => {
  async function pages(items: PresumedInheritanceItem[]) {
    const data = buildBuppyo4Data(calc(items))!;
    const buffer = await renderToBuffer(InheritanceBuppyo4PdfDocument({ data }));
    const doc = await getDocument({ data: new Uint8Array(buffer) }).promise;
    return Promise.all(
      Array.from({ length: doc.numPages }, async (_, i) => {
        const page = await doc.getPage(i + 1);
        const { width, height } = page.getViewport({ scale: 1 });
        const { items: texts } = await page.getTextContent();
        return { landscape: width > height, texts: texts.flatMap((t) => ("str" in t ? [t.str.trim()] : [])) };
      }),
    );
  }

  it("10줄 이하는 (갑)·(을) 가로 2쪽", async () => {
    const p = await pages(NTS);
    expect(p.map((x) => x.landscape)).toEqual([true, true]);
    expect(p[0].texts).toContain("300,000,000");
    expect(p[1].texts).toContain("2023-02-15");
  }, 30_000);

  it("B13 줄이 많으면 다음 쪽으로 이어지고 빠지는 줄이 없다", async () => {
    const rows = Array.from({ length: 45 }, (_, i) => row(`R${i + 1}`, "2023-02-15", 20_000_000 + i));
    const p = await pages([realEstate(rows)]);
    expect(p.length).toBeGreaterThan(2);
    const all = p.flatMap((x) => x.texts);
    for (let i = 0; i < 45; i++) expect(all.filter((t) => t === (20_000_000 + i).toLocaleString("ko-KR")).length).toBeGreaterThan(0);
  }, 30_000);

  it("통합 PDF는 선택했을 때만 싣는다", () => {
    const resultData = JSON.parse(JSON.stringify(calc(NTS)));
    const has = (selectedSectionIds: string[]) =>
      JSON.stringify(InheritanceSelectedBesshiPages({ resultData, selectedSectionIds })).includes("오피스텔 101호");
    expect(has(["besshi-buppyo-4"])).toBe(true);
    expect(has(["filing-form-9"])).toBe(false);
  });
});
