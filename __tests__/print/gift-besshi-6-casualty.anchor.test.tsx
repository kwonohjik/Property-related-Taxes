/**
 * 증여세 별지 제6호서식 재해손실 공제신고서 (§54) — 어댑터·화면·PDF·선택 출력.
 *
 * 공통 사실: 증여 2025-03-10 · 부 → 성년 자녀(§53 5천만) · 재난 2025-04-20(신고기한 2025-06-30 안).
 */
import { afterEach, beforeAll, describe, expect, it, vi } from "vitest";
import { cleanup, render, screen } from "@testing-library/react";
import { isValidElement, type ReactElement } from "react";
import { GiftCasualtyBesshiSections } from "@/components/calc/results/GiftCasualtyBesshiSections";
import { buildGiftAvailablePrintIds } from "@/components/calc/results/gift-available-print-ids";
import { b6Blocks } from "@/components/calc/inheritance/besshi-6-casualty/besshi-6-table";
import { buildGiftBesshi6Data } from "@/lib/calc/besshi-6-casualty-data";
import { buildGiftBesshi6Sheets } from "@/lib/calc/besshi-6-casualty-data";
import { GIFT_PRINT_SECTIONS } from "@/lib/print/gift-print-sections";
import { pdfEligibleIds } from "@/lib/print/gift-print-sections";
import { buildGiftPdfInputData } from "@/lib/pdf/inheritance-gift-pdf-input";
import { GiftSelectedBesshiPages } from "@/lib/pdf/gift-besshi-pages";
import { Besshi6CasualtyDocument } from "@/lib/pdf/Besshi6CasualtyLossPdfDocument";
import { generateBesshi6CasualtyPdfFilename } from "@/lib/pdf/Besshi6CasualtyLossPdfDocument";
import { calcGiftTax } from "@/lib/tax-engine/gift-tax";
import type { EstateItem, GiftTaxInput, GiftTaxResult } from "@/lib/tax-engine/types/inheritance-gift.types";
import { registerLocalTestFonts } from "../_helpers/pdf-local-fonts";

// 다운로드 버튼은 브라우저 전용(PDFDownloadLink)
vi.mock("@/components/calc/inheritance/besshi-6-casualty/Besshi6PdfDownloadButton", () => ({ Besshi6PdfDownloadButton: () => null }));

afterEach(cleanup);
beforeAll(registerLocalTestFonts);

const GIFT_DATE = "2025-03-10";

const APT: EstateItem = {
  id: "apt", category: "real_estate_apartment", name: "아파트", marketValue: 500_000_000,
  estateAddress: { road: "서울특별시 중구 세종대로 1", dong: "101동", ho: "202호" },
  giftDisasterLoss: { lossValue: 200_000_000, compensatedValue: 50_000_000, disasterType: "fire", disasterDate: "2025-04-20" },
};
const CASH: EstateItem = {
  id: "cash", category: "cash", name: "현금", marketValue: 30_000_000,
  giftDisasterLoss: { lossValue: 40_000_000, disasterType: "other", disasterDate: "2025-05-02" },
};

const gift = (items: EstateItem[]): GiftTaxResult =>
  calcGiftTax({
    giftDate: GIFT_DATE, donorRelation: "lineal_descendant", donor: "father",
    giftItems: items, priorGiftsWithin10Years: [], isGenerationSkip: false, isMinorDonee: false,
    deductionInput: { donorRelation: "lineal_descendant" }, creditInput: { isFiledOnTime: true },
  } as unknown as GiftTaxInput);

const rowsOf = (d: NonNullable<ReturnType<typeof buildGiftBesshi6Data>>) => b6Blocks(d).flatMap((b) => b.rows);
const cellsOf = (d: NonNullable<ReturnType<typeof buildGiftBesshi6Data>>, key: string) =>
  rowsOf(d).find((r) => r.key === key)!.cells.map((c) => c.text);

/** react-pdf 요소 트리의 글자 — 테스트 글꼴에 한글 글리프가 없어 PDF 문구는 트리로 본다 */
function textOf(node: unknown): string {
  if (typeof node === "string" || typeof node === "number") return String(node);
  if (Array.isArray(node)) return node.map(textOf).join("\n");
  if (!isValidElement(node)) return "";
  const { type, props } = node as ReactElement<{ children?: unknown }>;
  if (typeof type === "function") return textOf((type as (p: unknown) => unknown)(props));
  return textOf(props.children);
}

describe("증여 별지 6호 어댑터", () => {
  it("G6-1 ①②③은 엔진 재산별 echo · ④는 ③ 합계 · 증여자·수증자 성명·주민번호는 빈칸", () => {
    const result = gift([APT]);
    const d = buildGiftBesshi6Data({ result, estateItems: [APT] })!;
    expect(d.rows).toEqual([
      { kind: "주택", location: "서울특별시 중구 세종대로 1 101동 202호", loss: 200_000_000, compensated: 50_000_000, net: 150_000_000 },
    ]);
    expect(d.total).toBe(150_000_000);
    expect(d.total).toBe(result.disasterLossDeduction);
    expect(d).toMatchObject({
      taxKind: "gift", transferorName: "", transferorResidentNumber: "",
      filerName: "", filerResidentNumber: "", disasterTypes: ["fire"], disasterDate: "2025-04-20",
    });
    expect(cellsOf(d, "total")[4]).toBe("150,000,000");
  });

  it("G6-2 재난이 둘이면 칸에 모두 √ · 발생일 나열 · ①은 평가액 한도", () => {
    const d = buildGiftBesshi6Data({ result: gift([APT, CASH]), estateItems: [APT, CASH] })!;
    expect(d.rows[1]).toMatchObject({ loss: 30_000_000, net: 30_000_000 });
    expect(d.total).toBe(180_000_000);
    expect(cellsOf(d, "disaster")[1]).toBe("[√]화재 [ ]붕괴 [ ]폭발 [ ]환경오염사고 [√]자연재해 등");
    expect(cellsOf(d, "disaster")[3]).toBe("2025-04-20, 2025-05-02");
    const notes = d.notes.join("\n");
    expect(notes).toContain("「기타」로 입력한 재난");
    expect(notes).toContain("둘 이상");
    expect(notes).toContain("인수 채무를 뺀 금액까지만");
  });

  it("G6-3 뺀 공제액이 없으면 서식이 없다 — 미입력·기한 밖·전액 보전", () => {
    const none = (loss: EstateItem["giftDisasterLoss"]) =>
      buildGiftBesshi6Data({ result: gift([{ ...APT, giftDisasterLoss: loss }]) });
    expect(none(undefined)).toBeNull();
    expect(none({ lossValue: 100_000_000, disasterDate: "2025-12-01" })).toBeNull();
    expect(none({ lossValue: 100_000_000, compensatedValue: 100_000_000, disasterDate: "2025-04-20" })).toBeNull();
  });

  it("G6-4 과세표준 잔액 한도에 걸리면 ④는 한도 전 금액이고 주석에 실제 뺀 금액", () => {
    const small: EstateItem = { ...APT, marketValue: 100_000_000, giftDisasterLoss: { lossValue: 80_000_000, disasterDate: "2025-04-20" } };
    const result = gift([small]);
    expect(result.disasterLossDeduction).toBe(50_000_000);
    const d = buildGiftBesshi6Data({ result, estateItems: [small] })!;
    expect(d.total).toBe(80_000_000);
    expect(d.notes.join()).toContain("실제로 뺀 금액: 일반분(별지 제10호서식 ㉛) 50,000,000원.");
    expect(d.notes.join()).not.toContain("특례분");
    expect(d.notes.join()).toContain("재난 종류를 고르지 않은");
  });

  it("G6-5 특례분과 일반분이 함께면 신고서별 금액 — 잘려서 0원인 쪽도 적는다", () => {
    const base = gift([APT]);
    const ordinary = { ...base.disasterLossDetail![0], stream: "ordinary" as const };
    const special = { ...ordinary, id: "s", stream: "special" as const };
    const two = (specialApplied?: number) =>
      buildGiftBesshi6Data({
        result: { ...base, disasterLossDeduction: 150_000_000, specialStreamDisasterLoss: specialApplied, disasterLossDetail: [ordinary, special] },
      })!.notes.join();
    expect(two(20_000_000)).toContain("일반분(별지 제10호서식 ㉛) 150,000,000원, 특례분(별지 제10호의2서식 ㉓) 20,000,000원.");
    expect(two(undefined)).toContain("특례분(별지 제10호의2서식 ㉓) 0원.");
    expect(two(20_000_000)).toContain("신고서별로 나눠 낼지는 확인하세요");
    expect(buildGiftBesshi6Data({ result: base })!.notes.join()).not.toContain("실제로 뺀 금액");
  });

  it("G6-6 동시증여는 공제가 있는 건마다 한 장 — 재산은 그 건의 것", () => {
    const other: EstateItem = { ...APT, id: "b2", estateAddress: { road: "부산광역시 해운대구 센텀로 2" } };
    const sheets = buildGiftBesshi6Sheets({
      result: gift([{ ...APT, giftDisasterLoss: undefined }]),
      estateItems: [APT],
      simultaneousResults: [gift([other])],
      simultaneousItems: [[other]],
      simultaneousLabels: ["모로부터"],
    });
    expect(sheets).toHaveLength(1);
    expect(sheets[0].caseLabel).toBe("동시증여 건 1 — 모로부터");
    expect(sheets[0].data.rows[0].location).toBe("부산광역시 해운대구 센텀로 2");
    expect(buildGiftBesshi6Sheets({ result: gift([APT]) })[0].caseLabel).toBeUndefined();
  });
});

describe("증여 별지 6호 화면·선택 출력·PDF", () => {
  it("G6-7 화면 — 증여세 칸에 √, 접혀 있어도 인쇄, 공제가 없으면 섹션 없음", () => {
    const view = render(
      <GiftCasualtyBesshiSections result={gift([APT])} estateItems={[APT]} selectedPrintIds={new Set()} />,
    );
    const sheet = screen.getByTestId("gift-b6c-case-0-sheet");
    expect(sheet.textContent).toContain("([ ] 상속세, [√] 증여세)");
    expect(sheet.parentElement!.className).toContain("hidden print:block");
    view.unmount();
    const empty = render(<GiftCasualtyBesshiSections result={gift([])} estateItems={[]} selectedPrintIds={new Set()} />);
    expect(empty.container.innerHTML).toBe("");
  });

  it("G6-8 선택 출력 항목 — 공제가 있는 결과(추가 건 포함)에만", () => {
    const ids = (result: GiftTaxResult, simultaneousResults?: GiftTaxResult[]) =>
      buildGiftAvailablePrintIds({
        result, simultaneousResults, estateItems: [], priorGifts: [], transferTaxResults: [], stockTransferTaxResults: [],
      });
    const without = gift([{ ...APT, giftDisasterLoss: undefined }]);
    expect(ids(gift([APT])).has("besshi-6-casualty")).toBe(true);
    expect(ids(without).has("besshi-6-casualty")).toBe(false);
    expect(ids(without, [gift([APT])]).has("besshi-6-casualty")).toBe(true);
    expect(pdfEligibleIds(GIFT_PRINT_SECTIONS)).toContain("besshi-6-casualty");
  });

  it("G6-9 선택 항목 PDF — 결과뷰가 싣는 inputData만으로 건별 쪽이 실린다", () => {
    const inputData = buildGiftPdfInputData({
      estateItems: [APT], priorGifts: [], giftDate: GIFT_DATE, mainDonor: "father",
      simultaneousEstateItems: [[{ ...APT, id: "b2" }]],
    });
    const resultData = {
      ...gift([APT]),
      simultaneousResults: [gift([{ ...APT, id: "b2" }])],
      simultaneousResultLabels: ["모로부터"],
    } as unknown as Record<string, unknown>;
    const text = textOf(GiftSelectedBesshiPages({ resultData, inputData, selectedSectionIds: ["besshi-6-casualty"] }));
    expect(text).toContain("([ ] 상속세, [√] 증여세)");
    expect(text).toContain("동시증여 건 0");
    expect(text).toContain("동시증여 건 1 — 모로부터");
    expect(text.split("서울특별시 중구 세종대로 1 101동 202호")).toHaveLength(3);
    expect(textOf(GiftSelectedBesshiPages({ resultData, inputData, selectedSectionIds: ["valuation-form"] }))).not.toContain("재해손실 공제신고서");
  });

  it("G6-10 카드의 개별 PDF에도 건 표시 — 파일명은 건마다 다르다", () => {
    const data = buildGiftBesshi6Data({ result: gift([APT]), estateItems: [APT] })!;
    expect(textOf(<Besshi6CasualtyDocument data={data} caseLabel="동시증여 건 1 — 모로부터" />)).toContain("동시증여 건 1 — 모로부터");
    expect(generateBesshi6CasualtyPdfFilename(GIFT_DATE, "동시증여 건 1 — 모로부터")).toBe("재해손실공제신고서_별지6호_2025-03-10_동시증여건1.pdf");
    expect(generateBesshi6CasualtyPdfFilename(GIFT_DATE, "동시증여 건 0")).toBe("재해손실공제신고서_별지6호_2025-03-10_동시증여건0.pdf");
    expect(generateBesshi6CasualtyPdfFilename(GIFT_DATE)).toBe("재해손실공제신고서_별지6호_2025-03-10.pdf");
  });
});
