/**
 * 상속세 PDF — 「상속인별 상속세부담액 집계」 표가 쪽을 넘어도 모든 행의 금액이 나오는지.
 *
 * 결함(2026-12-28 실측): 최소 높이가 있는 행이 쪽 경계에서 쪼개지면 react-pdf가 앞쪽 행들을 그리지 않았다. 표의 시작 위치를 9pt씩 옮긴
 * 81곳 중 23곳에서 금액 50개 중 최대 18개가 빠졌고, 전체 선택 출력에서도 ① 총상속재산 ~ ⑤ 상속공제 행이 없었다.
 */
import { it, expect, beforeAll } from "vitest";
import { Document, Page, View, renderToBuffer } from "@react-pdf/renderer";
import { getDocument } from "pdfjs-dist/legacy/build/pdf.mjs";
import { InheritanceHeirAllocationSection } from "@/lib/pdf/sections/inheritance-heir-allocation-section";
import { buildSummaryTable, fmt } from "@/lib/calc/heir-allocation-summary";
import { calcInheritanceTax } from "@/lib/tax-engine/inheritance-tax";
import type { Heir, InheritanceTaxInput } from "@/lib/tax-engine/types/inheritance-gift.types";
import { registerLocalTestFonts } from "../_helpers/pdf-local-fonts";

beforeAll(registerLocalTestFonts);

const heirs = [
  { id: "a", relation: "child", name: "A", birthDate: "1970-01-01" },
  { id: "z", relation: "corporate", name: "Z", isHeir: false, isForProfit: true },
] as unknown as Heir[];
const land = (to: string, v: number) => ({ id: `e-${to}`, category: "real_estate_land", name: to, marketValue: v, heirAllocations: [{ heirId: to, amount: v }] });
const gift = { giftDate: "2024-02-01", giftAmount: 3e8, giftTaxBase: 3e8, giftTaxPaid: 0, isHeir: false, doneeId: "z", beneficiaryType: "corporate", corporateGiftComputedTax: 5e7 };
const result = calcInheritanceTax({
  decedentType: "resident", deathDate: "2026-08-01", estateItems: [land("a", 15e8), land("z", 5e8)], funeralExpense: 0, funeralIncludesBongan: false,
  debts: 0, preGiftsWithin10Years: [gift], heirs, deductionInput: { heirs }, creditInput: { priorGifts: [gift], isFiledOnTime: true },
} as unknown as InheritanceTaxInput);
/** 표에 있어야 할 금액(테스트 글꼴에 한글이 없어 숫자로 확인) */
const amounts = buildSummaryTable(result, heirs)
  .rows.flatMap((r) => [r.total, ...Object.values(r.perHeir)])
  .filter((v): v is number => (v ?? 0) > 1000)
  .map(fmt);

async function missingAmounts(offset: number) {
  const buf = await renderToBuffer(
    <Document>
      <Page size="A4" style={{ padding: 40 }}>
        <View style={{ height: offset }} />
        <InheritanceHeirAllocationSection result={result} heirs={heirs} />
      </Page>
    </Document>,
  );
  const doc = await getDocument({ data: new Uint8Array(buf) }).promise;
  const drawn: string[] = [];
  for (let p = 1; p <= doc.numPages; p++) {
    const { items } = await (await doc.getPage(p)).getTextContent();
    for (const it of items) if ("str" in it) drawn.push(it.str.trim());
  }
  const missing = amounts.filter((a) => {
    const i = drawn.indexOf(a);
    if (i >= 0) drawn.splice(i, 1);
    return i < 0;
  });
  return { missing, pages: doc.numPages };
}

// 715·720 = 열 머리 행이 쪽 맨 아래에 걸리는 위치 — 표를 View로 한 번 더 감싸면 행이 사라졌다(2026-12-29 실측)
it.each([0, 477, 495, 513, 540, 600, 660, 715, 720])("표가 위에서 %ipt 내려간 곳에서 시작해도 금액이 모두 나온다", async (offset) => {
  expect(amounts.length).toBeGreaterThan(40);
  const { missing, pages } = await missingAmounts(offset);
  expect(missing).toEqual([]);
  if (offset > 0) expect(pages).toBeGreaterThan(1); // 쪽을 넘는 경우를 실제로 지나는지
}, 20_000);
