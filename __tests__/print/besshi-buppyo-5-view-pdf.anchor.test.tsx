/**
 * 별지 제9호서식 부표 5 — 화면 서식·인쇄 선택 조건·PDF
 * 설계: docs/02-design/features/inheritance-buppyo-1-5.ui.design.md §3
 */
import { describe, it, expect, afterEach, beforeAll } from "vitest";
import { cleanup, render, renderHook, screen, within } from "@testing-library/react";
import { renderToBuffer } from "@react-pdf/renderer";
import { getDocument } from "pdfjs-dist/legacy/build/pdf.mjs";
import { BesshiBuppyo5Section } from "@/components/calc/inheritance/besshi-buppyo-5";
import { InheritanceFilingFormTable } from "@/components/calc/results/InheritanceFilingFormTable";
import { useInheritanceResultDerived } from "@/components/calc/results/useInheritanceResultDerived";
import { buildBuppyo5Data } from "@/lib/calc/besshi-buppyo-5-data";
import { InheritanceBuppyo5PdfDocument } from "@/lib/pdf/InheritanceBuppyo5PdfDocument";
import { InheritanceSelectedBesshiPages } from "@/lib/pdf/inheritance-besshi-pages";
import { calcInheritanceTax } from "@/lib/tax-engine/inheritance-tax";
import type { EstateItem } from "@/lib/tax-engine/types/inheritance-gift.types";
import type { Heir } from "@/lib/tax-engine/types/inheritance-gift.types";
import type { InheritanceTaxInput } from "@/lib/tax-engine/types/inheritance-gift.types";
import type { PriorGift } from "@/lib/tax-engine/types/inheritance-gift.types";
import type { ShareholderInfo } from "@/lib/tax-engine/types/inheritance-gift.types";
import { registerLocalTestFonts } from "../_helpers/pdf-local-fonts";

afterEach(cleanup);
beforeAll(registerLocalTestFonts);

const DEATH = "2026-06-01";
const GAP: Heir = { id: "gap", relation: "child", name: "갑", birthDate: "1970-01-01", isHeir: true };
const SH: ShareholderInfo[] = [
  { id: "gap", relation: "heir", heirRef: "gap", name: "갑", shareRatio: 0.4 },
  { id: "eul", relation: "lineal_descendant_of_heir", name: "을", shareRatio: 0.3 },
];
const corp = (id: string, name: string, shareholders: ShareholderInfo[] = SH): Heir => ({
  id, relation: "corporate", name, isHeir: false, isForProfit: true, shareholders,
  businessRegistrationNumber: "123-45-67890", businessAddress: "서울특별시 강남구",
});
const land = (id: string, value: number, heirId: string): EstateItem => ({
  id, category: "real_estate_land", name: `토지${id}`, marketValue: value, heirAllocations: [{ heirId, amount: value }],
});

const ONE = [GAP, corp("daehan", "(주)대한")];
const TWO = [GAP, corp("a", "(주)가나"), corp("b", "(주)다라", [])];

const calc = (heirs: Heir[], items: EstateItem[], gifts: PriorGift[] = []) =>
  calcInheritanceTax({
    decedentType: "resident", deathDate: DEATH, funeralExpense: 0, funeralIncludesBongan: false, debts: 0,
    estateItems: items, preGiftsWithin10Years: gifts, heirs, deductionInput: { heirs, deathDate: DEATH },
    creditInput: { isFiledOnTime: true },
  } as InheritanceTaxInput);
const one = () => calc(ONE, [land("e1", 500_000_000, "daehan")]);
const two = () => calc(TWO, [land("e1", 1_000_000_000, "a"), land("e2", 500_000_000, "b")]);

const cells = (scope: HTMLElement, testId: string) =>
  within(within(scope).getByTestId(testId)).getAllByRole("cell", { hidden: true }).map((c) => c.textContent?.trim());

describe("화면", () => {
  it("서식 칸 — 가. 2단 · 나. 5줄과 계", () => {
    render(<BesshiBuppyo5Section result={one()} heirs={ONE} />);
    const sheet = screen.getByTestId("bp5-sheet-0");
    expect(cells(sheet, "bp5-ga-1")).toEqual(["(주)대한", "123-45-67890", "서울특별시 강남구"]);
    expect(cells(sheet, "bp5-ga-2")).toEqual(["500,000,000", "89,000,000", "50,000,000"]);
    expect(cells(sheet, "bp5-na-0")).toEqual(["상속인", "갑", "", "40%", "15,600,000"]);
    expect(cells(sheet, "bp5-na-1")).toEqual(["상속인의 직계비속", "을", "", "30%", "11,700,000"]);
    expect(within(sheet).getAllByTestId(/^bp5-na-\d+$/)).toHaveLength(5);
    expect(cells(sheet, "bp5-na-total")).toEqual(["계", "", "70%", "27,300,000"]);
    expect(sheet.textContent).toContain("⑪ 면제분 납부세액");
    expect(sheet.textContent).toContain("[(⑤-⑥)×⑩]");
    // 원천 없는 칸에 「—」를 넣지 않는다
    expect(sheet.textContent).not.toContain("—");
  });

  it("주주 6명 이상이면 줄이 늘어난다", () => {
    const many = Array.from({ length: 7 }, (_, i): ShareholderInfo => ({ id: `s${i}`, relation: "heir", name: `주주${i}`, shareRatio: 0.1 }));
    const heirs = [GAP, corp("daehan", "(주)대한", many)];
    render(<BesshiBuppyo5Section result={calc(heirs, [land("e1", 500_000_000, "daehan")])} heirs={heirs} />);
    expect(screen.getAllByTestId(/^bp5-na-\d+$/)).toHaveLength(7);
  });

  it("영리법인 2곳 = 2장 · 접혀 있어도 법인마다 새 쪽에 인쇄 · 주석은 서식 밖", () => {
    render(<BesshiBuppyo5Section result={two()} heirs={TWO} />);
    const sheets = screen.getAllByTestId(/^bp5-sheet-\d+$/);
    expect(sheets).toHaveLength(2);
    for (const s of sheets) expect(s.parentElement!.className).toContain("hidden print:block");
    // 첫 장은 앞에 인쇄하는 항목이 있을 때만 새 쪽(globals.css) — 무조건 나누면 화면 제목만 찍히는 1쪽이 생긴다
    expect(sheets[0].className).not.toContain("print:break-before-page");
    expect(sheets[0].className).toContain("print-new-page-after-selection");
    expect(sheets[1].className).toContain("print:break-before-page");
    expect(screen.queryByText(/합계/)).toBeNull();
    expect(screen.getByTestId("bp5-notes").textContent).toContain("(주)다라");
    expect(sheets[1].textContent).not.toContain("입력하지 않아");
  });

  it("N-66 — 사전증여 명세 머리글에 「영리법인은 부표 5」 문구가 없다", () => {
    const gift = { id: "g", giftDate: "2024-01-01", isHeir: true, giftAmount: 100_000_000, giftTaxPaid: 0 } as PriorGift;
    const { container } = render(<InheritanceFilingFormTable priorGifts={[gift]} heirs={[GAP]} priorGiftAggregated={100_000_000} deathDate={DEATH} />);
    expect(container.textContent).toContain("사전증여재산 명세");
    expect(container.textContent).not.toContain("부표 5");
  });
});

describe("화면 표시 조건 = 인쇄 선택 조건", () => {
  const available = (result: ReturnType<typeof calc>, heirs: Heir[]) =>
    renderHook(() =>
      useInheritanceResultDerived({
        result, heirs, estateItems: [], priorGifts: [], deathDate: DEATH, installmentEnabled: false,
        paymentInKindEnabled: false, paymentInKindIneligibleAmount: "", paymentInKindLaterIneligibleAmount: "", paymentInKindRequestedAmount: "", paymentInKindApplicationDate: "", lateFilingDate: "", isUnfiled: false,
      }),
    ).result.current.availablePrintIds.has("besshi-buppyo-5");

  const giftOnly = () =>
    calc(ONE, [land("e1", 3_000_000_000, "gap")], [{
      id: "g", giftDate: "2024-01-10", isHeir: false, giftAmount: 700_000_000, giftTaxPaid: 0, doneeId: "daehan",
      beneficiaryType: "corporate", corporateGiftComputedTax: 150_000_000,
    } as PriorGift]);

  it.each([
    ["유증 영리법인", one, true],
    ["사전증여만 있는 영리법인", giftOnly, false],
  ] as const)("%s", (_n, make, shown) => {
    const result = make();
    const { container } = render(<BesshiBuppyo5Section result={result} heirs={ONE} />);
    expect(container.innerHTML !== "").toBe(shown);
    expect(available(result, ONE)).toBe(shown);
  });
});

describe("PDF", () => {
  // 테스트 글꼴에는 한글 글리프가 없다 — 법인 식별은 로마자 이름으로 한다
  const NAMED = [GAP, corp("a", "CORP-A"), corp("b", "CORP-B", [])];
  const named = () => buildBuppyo5Data(calc(NAMED, [land("e1", 1_000_000_000, "a"), land("e2", 500_000_000, "b")]), NAMED)!;

  async function pages() {
    const data = named();
    const buffer = await renderToBuffer(InheritanceBuppyo5PdfDocument({ data }));
    const doc = await getDocument({ data: new Uint8Array(buffer) }).promise;
    return Promise.all(
      Array.from({ length: doc.numPages }, async (_, i) => {
        const page = await doc.getPage(i + 1);
        const { width, height } = page.getViewport({ scale: 1 });
        const { items } = await page.getTextContent();
        return { portrait: height > width, texts: items.flatMap((t) => ("str" in t ? [t.str.trim()] : [])) };
      }),
    );
  }

  it("법인마다 A4 세로 1쪽 · 화면과 같은 금액", async () => {
    const p = await pages();
    const data = named();
    expect(p.map((x) => x.portrait)).toEqual([true, true]);
    data.sheets.forEach((s, i) => {
      expect(p[i].texts).toContain(s.name);
      expect(p[i].texts).toContain(s.exempted.toLocaleString("ko-KR"));
      expect(p[i].texts).toContain(s.paymentTotal.toLocaleString("ko-KR"));
    });
    expect(p[0].texts).not.toContain("CORP-B");
  }, 30_000);

  it("띄어쓰기 없는 긴 법인명은 ① 칸 안에서 줄을 바꾼다(하이픈 없음)", async () => {
    const LONG = "ABCDEFGHIJ".repeat(4);
    const heirs = [GAP, corp("a", LONG)];
    const data = buildBuppyo5Data(calc(heirs, [land("e1", 1_000_000_000, "a")]), heirs)!;
    const buffer = await renderToBuffer(InheritanceBuppyo5PdfDocument({ data }));
    const page = await (await getDocument({ data: new Uint8Array(buffer) }).promise).getPage(1);
    const { items } = await page.getTextContent();
    // ① 칸의 오른쪽 경계 = 쪽 여백 28 + 표 폭의 22%
    const cellRight = 28 + (page.getViewport({ scale: 1 }).width - 56) * 0.22;
    // 두 글자 이상만 — 테스트 글꼴에 없는 한글이 낱글자로 추출되는 것을 거른다
    const parts = items.flatMap((t) => ("str" in t && /^[A-J]{2,}-?$/.test(t.str) ? [t] : []));
    expect(parts.map((t) => t.str).join("")).toBe(LONG);
    for (const t of parts) expect(t.transform[4] + t.width).toBeLessThanOrEqual(cellRight);
  }, 30_000);

  it("통합 PDF는 선택했을 때만 싣는다", () => {
    const resultData = JSON.parse(JSON.stringify(one()));
    const has = (selectedSectionIds: string[]) =>
      JSON.stringify(InheritanceSelectedBesshiPages({ resultData, inputData: { heirs: ONE }, selectedSectionIds })).includes("(주)대한");
    expect(has(["besshi-buppyo-5"])).toBe(true);
    expect(has(["besshi-buppyo-4"])).toBe(false);
  });
});
