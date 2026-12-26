/**
 * 별지 제9호서식 부표 1 — 화면 서식·인쇄 선택 조건·PDF
 * 설계: docs/02-design/features/inheritance-buppyo-1-5.ui.design.md §3
 * 값(데이터) 검증은 __tests__/calc/besshi-buppyo-1.anchor.test.ts — 여기서는 서식에 옮겨지는지만 본다.
 */
import { describe, it, expect, afterEach, beforeAll } from "vitest";
import { cleanup, render, renderHook, screen, within } from "@testing-library/react";
import { renderToBuffer } from "@react-pdf/renderer";
import { getDocument } from "pdfjs-dist/legacy/build/pdf.mjs";
import { BesshiBuppyo1Section } from "@/components/calc/inheritance/besshi-buppyo-1";
import { useInheritanceResultDerived } from "@/components/calc/results/useInheritanceResultDerived";
import { buildBuppyo1Data } from "@/lib/calc/besshi-buppyo-1-data";
import type { Buppyo1Data } from "@/lib/calc/besshi-buppyo-1-data";
import { BP1_GA_COLS } from "@/components/calc/inheritance/besshi-buppyo-1/besshi-buppyo-1-table";
import { InheritanceBuppyo1PdfDocument } from "@/lib/pdf/InheritanceBuppyo1PdfDocument";
import { InheritanceSelectedBesshiPages } from "@/lib/pdf/inheritance-besshi-pages";
import { calcInheritanceTax } from "@/lib/tax-engine/inheritance-tax";
import type { EstateItem } from "@/lib/tax-engine/types/inheritance-gift.types";
import type { Heir } from "@/lib/tax-engine/types/inheritance-gift.types";
import type { InheritanceTaxInput } from "@/lib/tax-engine/types/inheritance-gift.types";
import { registerLocalTestFonts } from "../_helpers/pdf-local-fonts";

afterEach(cleanup);
beforeAll(registerLocalTestFonts);

const DEATH = "2026-06-01";
const HEIRS: Heir[] = [{ id: "c", relation: "child", name: "자녀", birthDate: "1975-01-01", isHeir: true }];
const LEGACY = { funeralExpense: 0, funeralIncludesBongan: false, debts: 0 };

const cash = (i: number, value: number): EstateItem => ({
  id: `e${i}`,
  category: "cash",
  name: `ASSET-${i}`,
  marketValue: value,
  heirAllocations: [{ heirId: "c", amount: value }],
});
const one = [cash(0, 500_000_000)];
/** 90건 — 화면 긴 목록·PDF 여러 쪽 */
const many = Array.from({ length: 90 }, (_, i) => cash(i, 10_000_000 + i));

const calc = (items: EstateItem[], heirs: Heir[] = HEIRS) =>
  calcInheritanceTax({
    decedentType: "resident", deathDate: DEATH, funeralExpense: 0, funeralIncludesBongan: false, debts: 0,
    estateItems: items, preGiftsWithin10Years: [], heirs, deductionInput: { heirs, deathDate: DEATH },
    creditInput: { isFiledOnTime: true },
  } as InheritanceTaxInput);

const params = (items: EstateItem[], heirs: Heir[] = HEIRS) => ({
  result: calc(items, heirs), heirs, estateItems: items, priorGifts: [], legacyFuneralDebt: LEGACY, deathDate: DEATH,
});

const cells = (testId: string) =>
  within(screen.getByTestId(testId)).getAllByRole("cell", { hidden: true }).map((c) => c.textContent?.trim());
const boxAmount = (box: string) => cells(`bp1-b-${box}`).at(-1);

describe("화면", () => {
  it("가. — 서식 10칸 · 빈 줄 포함 5줄 · ⑨ 계", () => {
    render(<BesshiBuppyo1Section {...params(one)} />);
    expect(cells("bp1-row-0")).toEqual(["A11", "01", "[ ]여 [ ]부", "", "ASSET-0", "", "", "", "500,000,000", expect.any(String)]);
    expect(screen.getAllByTestId(/^bp1-row-\d+$/)).toHaveLength(5);
    expect(cells("bp1-row-4")).toEqual(["", "", "[ ]여 [ ]부", "", "", "", "", "", "", ""]);
    // ⑨ 계는 ⑦만 적는다
    expect(cells("bp1-row-total")).toEqual(["⑨ 계", "", "", "", "500,000,000", ""]);
  });

  it("나. — ⑩~㉙ 20칸 · 0은 「—」, ⑫·㉙는 0도 금액", () => {
    const p = params(one);
    render(<BesshiBuppyo1Section {...p} />);
    expect(screen.getAllByTestId(/^bp1-b-\d+$/)).toHaveLength(20);
    expect(boxAmount("10")).toBe("500,000,000");
    expect(boxAmount("12")).toBe("500,000,000");
    expect(boxAmount("11")).toBe("—");
    expect(boxAmount("13")).toBe("—");
    expect(boxAmount("29")).toBe(p.result.taxableEstateValue.toLocaleString("ko-KR"));
    cleanup();
    render(<BesshiBuppyo1Section {...params([cash(0, 0)])} />);
    expect(boxAmount("12")).toBe("0");
    expect(boxAmount("29")).toBe("0");
  });

  it("A4 가로 · 접혀 있어도 인쇄 · 주석은 서식 밖", () => {
    render(<BesshiBuppyo1Section {...params(one)} />);
    const sheet = screen.getByTestId("bp1-sheet");
    const body = sheet.parentElement!;
    expect(body.className).toContain("print-landscape-sheet");
    expect(body.className).toContain("hidden print:block");
    expect(screen.getByTestId("bp1-notes").textContent).toContain("입력받지 않는 칸");
    expect(sheet.textContent).not.toContain("입력받지 않는 칸");
  });

  it("90건 — 표 하나에 모두, 열 머리글은 thead(쪽마다 반복)", () => {
    render(<BesshiBuppyo1Section {...params(many)} />);
    expect(screen.getAllByTestId(/^bp1-row-\d+$/)).toHaveLength(90);
    const table = screen.getByTestId("bp1-row-0").closest("table")!;
    expect(screen.getByTestId("bp1-row-89").closest("table")).toBe(table);
    expect(table.tHead!.textContent).toContain("⑦ 평가가액");
    expect(table.tHead!.className).toContain("print:break-inside-avoid");
    // ⑨ 계는 tfoot이 아니다 — tfoot은 쪽마다 되풀이된다
    expect(table.tFoot).toBeNull();
  });
});

describe("화면 표시 조건 = 인쇄 선택 조건", () => {
  const available = (result: ReturnType<typeof calc>, heirs: Heir[]) =>
    renderHook(() =>
      useInheritanceResultDerived({
        result, heirs, estateItems: [], priorGifts: [], deathDate: DEATH, installmentEnabled: false,
        paymentInKindEnabled: false, paymentInKindIneligibleAmount: "", paymentInKindLaterIneligibleAmount: "", paymentInKindRequestedAmount: "", paymentInKindApplicationDate: "", lateFilingDate: "", isUnfiled: false,
      }),
    ).result.current.availablePrintIds.has("besshi-buppyo-1");

  it.each([
    ["상속인 있음", HEIRS, true],
    ["상속인 없음", [] as Heir[], false],
  ] as const)("%s", (_n, heirs, shown) => {
    const list = [...heirs];
    const p = params(one, list);
    const { container } = render(<BesshiBuppyo1Section {...p} />);
    expect(container.innerHTML !== "").toBe(shown);
    expect(available(p.result, list)).toBe(shown);
  });
});

describe("PDF", () => {
  const data = () => buildBuppyo1Data(params(many))!;

  async function pages(d: Buppyo1Data = data()) {
    const buffer = await renderToBuffer(InheritanceBuppyo1PdfDocument({ data: d }));
    const doc = await getDocument({ data: new Uint8Array(buffer) }).promise;
    return Promise.all(
      Array.from({ length: doc.numPages }, async (_, i) => {
        const page = await doc.getPage(i + 1);
        const { width, height } = page.getViewport({ scale: 1 });
        const { items } = await page.getTextContent();
        const runs = items.flatMap((t) =>
          "str" in t && t.str.trim()
            ? [{ str: t.str.trim(), x: t.transform[4] as number, y: t.transform[5] as number, width: t.width }]
            : [],
        );
        const texts = runs.map((r) => r.str);
        return { landscape: width > height, runs, texts, joined: texts.join("").replace(/\s/g, "") };
      }),
    );
  }

  const cashData = (n: number) => buildBuppyo1Data(params(many.slice(0, n)))!;

  /** 공동주택 + 현금 n건 + 채무 — 주석이 여러 줄이 된다 */
  const manyNotesData = (n: number) => {
    const apt: EstateItem = { id: "a", category: "real_estate_apartment", name: "APT", marketValue: 900_000_000 };
    const items = [apt, ...many.slice(0, n)];
    return buildBuppyo1Data({ ...params(items), legacyFuneralDebt: { ...LEGACY, debts: 50_000_000 } })!;
  };

  // 테스트 글꼴의 쪽 나눔 — 9·11건은 주석이, 37건은 ⑨ 계가 쪽 경계에 걸리는 건수다
  it.each([9, 11])("재산 1+%i건 — 「신고서 항목 주석」은 쪽 경계에서 갈라지지 않는다", async (n) => {
    const d = manyNotesData(n);
    expect(d.notes.length).toBeGreaterThan(2);
    const p = await pages(d);
    // 서식 마지막 줄(210mm×297mm) 아래의 글자 = 주석. 그 쪽에 전부 있거나 하나도 없어야 한다
    const footerPage = p.findIndex((x) => x.texts.some((t) => t.includes("210mm")));
    const footerY = p[footerPage].runs.find((r) => r.str.includes("210mm"))!.y;
    const after = p[footerPage].runs.filter((r) => r.y < footerY - 1).length;
    const later = p.slice(footerPage + 1).reduce((s, x) => s + x.texts.length, 0);
    expect(Math.min(after, later)).toBe(0);
  }, 60_000);

  it("재산 37건 — ⑨ 계는 마지막 재산 행과 같은 쪽", async () => {
    const d = cashData(37);
    const p = await pages(d);
    const pageOf = (amount: number) => p.findIndex((x) => x.texts.includes(amount.toLocaleString("ko-KR")));
    expect(pageOf(d.rowsTotal)).toBe(pageOf(d.rows.at(-1)!.valuatedAmount));
  }, 60_000);

  it("⑤ — 긴 가상자산 수량은 ⑥ 칸을 넘지 않고 줄을 바꾼다", async () => {
    const crypto: EstateItem = { id: "x", category: "crypto_asset", name: "COIN", cryptoQuantity: 123456789.12345678, cryptoUnitPrice: 1 };
    const [first] = await pages(buildBuppyo1Data(params([crypto]))!);
    // A4 가로 842pt − 쪽 여백 24pt×2
    const edge = (cols: number) => 24 + (794 * BP1_GA_COLS.slice(0, cols).reduce((s, c) => s + c.w, 0)) / 100;
    const inQuantity = first.runs.filter((r) => r.x >= edge(6) && r.x < edge(7) && /^[\d,.]+$/.test(r.str));
    expect(inQuantity.map((r) => r.str).join("")).toBe("123,456,789.12345678");
    for (const r of inQuantity) expect(r.x + r.width).toBeLessThanOrEqual(edge(7));
  }, 60_000);

  it("A4 가로 여러 쪽 · 행이 있는 쪽마다 열 머리글 · 행 누락 없음 · 나.는 한 쪽에", async () => {
    const p = await pages();
    const d = data();
    expect(p.length).toBeGreaterThan(1);
    expect(p.every((x) => x.landscape)).toBe(true);
    const all = p.flatMap((x) => x.texts);
    for (const row of d.rows) expect(all).toContain(row.locationOrName);
    // 테스트 글꼴에는 한글이 없어 문구 대신 「첫 행(A11) 앞에 찍힌 글자」로 본다 — 1쪽은 제목+머리글, 뒤 쪽은 머리글만
    const before = (x: (typeof p)[number]) => x.joined.slice(0, x.joined.indexOf("A11"));
    const rowPages = p.filter((x) => x.joined.includes("A11"));
    expect(rowPages.length).toBeGreaterThan(1);
    for (const page of rowPages.slice(1)) {
      expect(before(page).length).toBeGreaterThan(30);
      expect(before(rowPages[0]).endsWith(before(page))).toBe(true);
    }
    // 나.의 ㉑(장례비 최소 500만원)과 ㉙가 같은 한 쪽에만 있다
    const naPages = p.filter((x) => x.texts.includes("5,000,000"));
    expect(naPages).toHaveLength(1);
    expect(naPages[0].texts).toContain(d.b["29"].toLocaleString("ko-KR"));
  }, 60_000);

  it("통합 PDF는 선택했을 때만 싣는다", () => {
    const resultData = JSON.parse(JSON.stringify(calc(one)));
    const has = (selectedSectionIds: string[]) =>
      JSON.stringify(
        InheritanceSelectedBesshiPages({
          resultData, inputData: { heirs: HEIRS, estateItems: one, deathDate: DEATH }, selectedSectionIds,
        }),
      ).includes("ASSET-0");
    expect(has(["besshi-buppyo-1"])).toBe(true);
    expect(has(["besshi-buppyo-4"])).toBe(false);
  });
});
