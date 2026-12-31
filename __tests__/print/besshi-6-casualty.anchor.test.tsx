/**
 * 별지 제6호서식 재해손실 공제신고서 — 어댑터·화면·PDF
 * 서식: 상증칙 별지 제6호서식 <개정 2016.3.21.> (법 §23, 영 §20)
 */
import { describe, it, expect, afterEach, beforeAll, vi } from "vitest";
import { cleanup, render, screen } from "@testing-library/react";
import { isValidElement, type ReactElement } from "react";
import { renderToBuffer } from "@react-pdf/renderer";
import { getDocument } from "pdfjs-dist/legacy/build/pdf.mjs";
import { BesshiCasualtyLossSection } from "@/components/calc/inheritance/besshi-6-casualty";
import { b6Blocks } from "@/components/calc/inheritance/besshi-6-casualty/besshi-6-table";
import { buildInheritanceBesshi6Data } from "@/lib/calc/besshi-6-casualty-data";
import { Besshi6CasualtyDocument } from "@/lib/pdf/Besshi6CasualtyLossPdfDocument";
import { Besshi6CasualtyPages } from "@/lib/pdf/Besshi6CasualtyLossPdfDocument";
import { generateBesshi6CasualtyPdfFilename } from "@/lib/pdf/Besshi6CasualtyLossPdfDocument";
import { calcInheritanceTax } from "@/lib/tax-engine/inheritance-tax";
import { CASUALTY_LOSS_COMPENSATED_NOTICE } from "@/lib/tax-engine/deductions/casualty-loss-notices";
import { CASUALTY_LOSS_PARTIAL_DAMAGE_NOTICE } from "@/lib/tax-engine/deductions/casualty-loss-notices";
import type { CasualtyLossInput, EstateItem, Heir, InheritanceTaxInput } from "@/lib/tax-engine/types/inheritance-gift.types";
import { registerLocalTestFonts } from "../_helpers/pdf-local-fonts";

// 다운로드 버튼은 브라우저 전용(PDFDownloadLink)
vi.mock("@/components/calc/inheritance/besshi-6-casualty/Besshi6PdfDownloadButton", () => ({ Besshi6PdfDownloadButton: () => null }));

afterEach(cleanup);
beforeAll(registerLocalTestFonts);

const DEATH = "2026-02-10";
const HEIRS: Heir[] = [{ id: "c1", relation: "child", name: "일", residentNumber: "730101-1234567", birthDate: "1973-01-01", isHeir: true }];
const APT: EstateItem = {
  id: "apt", category: "real_estate_apartment", name: "아파트", marketValue: 1_500_000_000,
  estateAddress: { road: "서울특별시 중구 세종대로 1", dong: "101동", ho: "202호" },
};
const DEPOSIT: EstateItem = { id: "dep", category: "financial", name: "정기예금", marketValue: 500_000_000 };
const LOSS: CasualtyLossInput = {
  items: [
    { estateItemId: "apt", lossValue: 400_000_000, compensatedValue: 100_000_000 },
    { estateItemId: "dep", lossValue: 50_000_000 },
  ],
  disasterType: "fire",
  disasterDate: "2026-03-01",
};

function calc(casualtyLoss: CasualtyLossInput | undefined, over: Partial<InheritanceTaxInput> = {}, items = [APT, DEPOSIT]) {
  return calcInheritanceTax({
    decedentType: "resident", deathDate: DEATH, funeralExpense: 0, funeralIncludesBongan: false, debts: 0,
    estateItems: items, preGiftsWithin10Years: [], heirs: HEIRS,
    deductionInput: { heirs: HEIRS, deathDate: DEATH, casualtyLoss },
    creditInput: { isFiledOnTime: true },
    ...over,
  } as InheritanceTaxInput);
}

const build = (result = calc(LOSS), over: Partial<Parameters<typeof buildInheritanceBesshi6Data>[0]> = {}) =>
  buildInheritanceBesshi6Data({
    result, estateItems: [APT, DEPOSIT], heirs: HEIRS, decedentName: "망인", decedentResidentNumber: "450101-1234567", deathDate: DEATH, ...over,
  });

const rowsOf = (d: NonNullable<ReturnType<typeof build>>) => b6Blocks(d).flatMap((b) => b.rows);
const cellsOf = (d: NonNullable<ReturnType<typeof build>>, key: string) => rowsOf(d).find((r) => r.key === key)!.cells.map((c) => c.text);

/** react-pdf 요소 트리의 글자 — 테스트 글꼴에 한글 글리프가 없어 PDF 문구는 트리로 본다 */
function textOf(node: unknown): string {
  if (typeof node === "string" || typeof node === "number") return String(node);
  if (Array.isArray(node)) return node.map(textOf).join("\n");
  if (!isValidElement(node)) return "";
  const { type, props } = node as ReactElement<{ children?: unknown }>;
  if (typeof type === "function") return textOf((type as (p: unknown) => unknown)(props));
  return textOf(props.children);
}

describe("별지 6호 어댑터", () => {
  it("B6-1 재산별 ①②③과 ④ = 엔진 공제액, 소재지는 주소를 입력한 부동산만", () => {
    const result = calc(LOSS);
    const d = build(result)!;
    expect(d.rows).toEqual([
      { kind: "주택", location: "서울특별시 중구 세종대로 1 101동 202호", loss: 400_000_000, compensated: 100_000_000, net: 300_000_000 },
      { kind: "예금·펀드·채권·공제금", location: "", loss: 50_000_000, compensated: 0, net: 50_000_000 },
    ]);
    expect(d.total).toBe(350_000_000);
    expect(d.total).toBe(result.deductionDetail.casualtyLossDeduction);
    expect(d).toMatchObject({
      taxKind: "inheritance", transferorName: "망인", transferorResidentNumber: "450101-1234567",
      filerName: "일", filerResidentNumber: "730101-1234567", disasterTypes: ["fire"], disasterDate: "2026-03-01",
    });
  });

  it("B6-2 공제가 0이면 서식이 없다 — 미입력·기한 밖·비거주자·전액 보전", () => {
    expect(build(calc(undefined))).toBeNull();
    expect(build(calc({ ...LOSS, disasterDate: "2026-09-30" }))).toBeNull();
    const nonResident = calc(LOSS, { decedentType: "non_resident" });
    // 비거주자는 detail 금액이 남아 있고 공제액만 0이다
    expect(nonResident.deductionDetail.casualtyLossDeductionDetail!.netDeduction).toBeGreaterThan(0);
    expect(build(nonResident)).toBeNull();
    expect(build(calc({ ...LOSS, items: [{ estateItemId: "apt", lossValue: 100_000_000, compensatedValue: 100_000_000 }] }))).toBeNull();
  });

  it("B6-3 재난 종류 — 칸 하나에만 √, 「기타」는 「자연재해 등」 칸과 주석", () => {
    const marked = {
      fire: "[√]화재", collapse: "[√]붕괴", explosion: "[√]폭발", environmental: "[√]환경오염사고",
      natural: "[√]자연재해 등", other: "[√]자연재해 등",
    } as const;
    for (const [type, text] of Object.entries(marked)) {
      const d = build(calc({ ...LOSS, disasterType: type as CasualtyLossInput["disasterType"] }))!;
      const box = cellsOf(d, "disaster")[1];
      expect(box).toContain(text);
      expect(box.split("[√]")).toHaveLength(2);
      expect(d.notes.some((n) => n.startsWith("「기타」로 입력한 재난"))).toBe(type === "other");
    }
    const none = build(calc({ ...LOSS, disasterType: undefined, disasterDate: undefined }))!;
    expect(cellsOf(none, "disaster")[1]).toBe("[ ]화재 [ ]붕괴 [ ]폭발 [ ]환경오염사고 [ ]자연재해 등");
    expect(cellsOf(none, "disaster")[3]).toBe("");
  });

  it("B6-4 명세는 10줄 이상 — 넘으면 늘고 ④ 합계 줄은 남는다", () => {
    const d = build()!;
    const keys = (x: typeof d) => rowsOf(x).map((r) => r.key).filter((k) => k.startsWith("row-"));
    expect(keys(d)).toHaveLength(10);
    expect(cellsOf(d, "row-3")).toEqual(["", "", "", "", ""]);
    expect(cellsOf(d, "total")).toEqual(["", "", "", "④ 합계", "350,000,000"]);
    const many = { ...d, rows: Array.from({ length: 11 }, () => d.rows[0]) };
    expect(keys(many)).toHaveLength(11);
    expect(cellsOf(many, "total")[3]).toBe("④ 합계");
  });

  it("B6-5 수집하지 않는 칸·미입력은 빈칸", () => {
    const d = build(calc(LOSS), { decedentName: undefined, decedentResidentNumber: undefined })!;
    expect(cellsOf(d, "transferor")).toEqual(["피상속인(증여자)", "성명", "", "주민등록번호", ""]);
    expect(cellsOf(d, "address")).toEqual(["", "주소", ""]);
    expect(cellsOf(d, "phone")).toEqual(["", "전화번호", ""]);
    const noHeirs = build(calc(LOSS), { heirs: undefined, estateItems: undefined })!;
    expect([noHeirs.filerName, noHeirs.filerResidentNumber]).toEqual(["", ""]);
    expect([noHeirs.rows[0].kind, noHeirs.rows[0].location]).toEqual(["", ""]);
  });

  it("B6-6 §24 한도에 걸려도 ④는 한도 전 금액이고 주석을 단다", () => {
    const small: EstateItem = { ...APT, marketValue: 550_000_000 };
    const result = calc({ ...LOSS, items: [{ estateItemId: "apt", lossValue: 100_000_000 }] }, {}, [small]);
    expect(result.deductionDetail.totalDeduction).toBeLessThan(result.deductionDetail.rawTotalDeduction!);
    const d = build(result, { estateItems: [small] })!;
    expect(d.total).toBe(100_000_000);
    expect(d.notes.join()).toContain("종합한도(§24)");
    expect(build()!.notes.join()).not.toContain("종합한도(§24)");
  });

  it("주석 — 일부 훼손은 항상, 보전액·재산 여러 건은 있을 때만", () => {
    const many = build()!.notes;
    expect(many).toContain(CASUALTY_LOSS_PARTIAL_DAMAGE_NOTICE);
    expect(many).toContain(CASUALTY_LOSS_COMPENSATED_NOTICE);
    expect(many.join()).toContain("서로 다른 재난");
    const single = build(calc({ ...LOSS, items: [{ estateItemId: "apt", lossValue: 100_000_000 }] }))!.notes;
    expect(single).not.toContain(CASUALTY_LOSS_COMPENSATED_NOTICE);
    expect(single.join()).not.toContain("서로 다른 재난");
  });
});

describe("별지 6호 화면·PDF", () => {
  const WORDS = [
    "[별지 제6호서식] (2016. 3. 21. 개정)",
    "재해손실 공제신고서",
    "([√] 상속세, [ ] 증여세)",
    "3. 재난으로 인하여 손실ㆍ훼손된 상속(증여) 재산 명세",
    "「상속세 및 증여세법」 제23조 ㆍ제54조 및 같은 법 시행령 제20조ㆍ제47조에 따라 재해손실 공제신고서를 제출합니다.",
    "세 무 서 장",
    "재해손실의 사실을 입증할 수 있는 서류",
    "2. \"② 보상금 등\"란은 보험금 등의 수령 또는 구상권 등의 행사에 의하여 보전받았거나 보전받을 수 있는 금액의 합계를 적습니다.",
    "210mm×297mm[백상지 80g/㎡(재활용품)]",
  ];

  it("B6-7 화면 — 접혀 있어도 인쇄되고 지면 밖에 주석", () => {
    render(<BesshiCasualtyLossSection data={build()!} />);
    const sheet = screen.getByTestId("b6c-sheet");
    for (const w of WORDS) expect(sheet.textContent).toContain(w);
    expect(screen.getByTestId("b6c-transferor").textContent).toBe("피상속인(증여자)성명망인주민등록번호450101-1234567");
    expect(screen.getByTestId("b6c-filer").textContent).toContain("730101-1234567");
    expect(screen.getByTestId("b6c-row-1").textContent).toContain("400,000,000100,000,000300,000,000");
    expect(screen.getByTestId("b6c-total").textContent).toBe("④ 합계350,000,000");
    expect(sheet.closest("div.hidden")!.className).toContain("print:block");
    expect(sheet.textContent).not.toContain("신고서 항목 주석");
    expect(screen.getByTestId("b6c-notes").textContent).toContain(CASUALTY_LOSS_PARTIAL_DAMAGE_NOTICE);
  });

  it("B6-7 PDF — 같은 문구·A4 1쪽·④ 금액", async () => {
    const data = build()!;
    const tree = textOf(<Besshi6CasualtyPages data={data} />);
    for (const w of [...WORDS, "신고서 항목 주석", CASUALTY_LOSS_PARTIAL_DAMAGE_NOTICE, "신고인  일  (서명 또는 인)"]) expect(tree).toContain(w);
    const buf = await renderToBuffer(<Besshi6CasualtyDocument data={data} />);
    const doc = await getDocument({ data: new Uint8Array(buf) }).promise;
    expect(doc.numPages).toBe(1);
    const page = await doc.getPage(1);
    const text = (await page.getTextContent()).items.map((i) => ("str" in i ? i.str : "")).join("");
    expect(text).toContain("350,000,000");
    expect(generateBesshi6CasualtyPdfFilename(DEATH)).toBe("재해손실공제신고서_별지6호_2026-02-10.pdf");
  }, 60_000);
});
