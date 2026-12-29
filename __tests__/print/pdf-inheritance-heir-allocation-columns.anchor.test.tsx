/**
 * 상속세 PDF 「상속인별 상속세부담액 집계」 — 상속인이 많으면 표를 나눠 금액이 칸 안에 있다.
 *
 * 결함(2026-12-29 실측): 한 표에 모든 상속인을 두어 6명부터 금액이 지면 밖으로 나가고 8명부터 옆 칸과 겹쳤다.
 * 100억 이상 금액은 상속인 수와 관계없이 합계 칸(11%)보다 넓었다.
 */
import { it, expect, beforeAll, describe } from "vitest";
import { Document, Page, View, renderToBuffer } from "@react-pdf/renderer";
import { getDocument } from "pdfjs-dist/legacy/build/pdf.mjs";
import {
  InheritanceHeirAllocationSection,
  heirColumnLayout,
} from "@/lib/pdf/sections/inheritance-heir-allocation-section";
import { buildSummaryTable, fmt } from "@/lib/calc/heir-allocation-summary";
import { calcInheritanceTax } from "@/lib/tax-engine/inheritance-tax";
import type { Heir, InheritanceTaxInput } from "@/lib/tax-engine/types/inheritance-gift.types";
import { registerLocalTestFonts } from "../_helpers/pdf-local-fonts";

beforeAll(registerLocalTestFonts);

describe("열 배치", () => {
  it.each([
    [1, 13, 13, { perTable: 1, labelPct: 32, totalPct: 11, heirPct: 57 }],
    [5, 13, 13, { perTable: 5, labelPct: 32, totalPct: 11, heirPct: 11.4 }], // 5명까지는 종전 배치 그대로
    [6, 13, 13, { perTable: 3, labelPct: 32, totalPct: 11, heirPct: 19 }],
    [9, 13, 13, { perTable: 5, labelPct: 32, totalPct: 11, heirPct: 11.4 }],
    [11, 13, 13, { perTable: 4, labelPct: 32, totalPct: 11, heirPct: 14.25 }],
    [5, 13, 14, { perTable: 5, labelPct: 31, totalPct: 13, heirPct: 11.2 }], // 합계만 100억 이상 — 나누지 않는다
    [4, 14, 14, { perTable: 4, labelPct: 31, totalPct: 13, heirPct: 14 }],
    [5, 14, 14, { perTable: 3, labelPct: 31, totalPct: 13, heirPct: 56 / 3 }], // 상속인 칸이 100억 이상 — 4명까지
  ])("상속인 %i명 · 상속인 칸 %i자 · 합계 %i자", (heirs, heirChars, totalChars, expected) => {
    expect(heirColumnLayout(heirs, heirChars, totalChars)).toEqual(expected);
  });
});

async function render(count: number, each: number, offset = 0) {
  const heirs = Array.from({ length: count }, (_, i) => ({
    id: `h${i}`, relation: "child", name: `H${i}`, birthDate: "1980-01-01",
  })) as unknown as Heir[];
  const estate = [{
    id: "c", category: "cash", name: "c", marketValue: each * count,
    heirAllocations: heirs.map((h) => ({ heirId: h.id, amount: each })),
  }];
  const result = calcInheritanceTax({
    decedentType: "resident", deathDate: "2026-08-01", estateItems: estate, funeralExpense: 0, funeralIncludesBongan: false,
    debts: 0, preGiftsWithin10Years: [], heirs, deductionInput: { heirs }, creditInput: { priorGifts: [], isFiledOnTime: true },
  } as unknown as InheritanceTaxInput);
  const data = buildSummaryTable(result, heirs);
  const buf = await renderToBuffer(
    <Document>
      <Page size="A4" style={{ paddingTop: 40, paddingBottom: 48, paddingHorizontal: 42 }}>
        <View style={{ height: offset }} />
        <InheritanceHeirAllocationSection result={result} heirs={heirs} />
      </Page>
    </Document>,
  );
  const doc = await getDocument({ data: new Uint8Array(buf) }).promise;
  const items: { page: number; str: string; x: number; y: number; w: number }[] = [];
  for (let p = 1; p <= doc.numPages; p++) {
    for (const i of (await (await doc.getPage(p)).getTextContent()).items) {
      if ("str" in i && i.str.trim()) items.push({ page: p, str: i.str.trim(), x: i.transform[4], y: i.transform[5], w: i.width });
    }
  }
  return { data, items };
}

it.each([
  [5, 1_500_000_000],
  [6, 1_500_000_000],
  [10, 1_500_000_000],
  [8, 90_000_000_000],
])("상속인 %i명 · 1인 %i원 — 금액이 지면 안에 있고 겹치지 않으며 빠짐없다", async (count, each) => {
  const { data, items } = await render(count, each);
  const amounts = items.filter((i) => /^-?[\d,]{5,}$/.test(i.str));
  // 마지막 열의 오른쪽 안여백(595.28 − 42 − 4) 안에 있다. 테스트 글꼴은 실제보다 좁아 여백 침범부터 본다
  expect(amounts.filter((i) => i.x + i.w > 549.5)).toEqual([]);
  // 같은 줄의 금액끼리 겹치지 않는다
  const overlaps = amounts.filter((a) =>
    amounts.some((b) => a !== b && a.page === b.page && Math.abs(a.y - b.y) < 1 && a.x < b.x && a.x + a.w > b.x),
  );
  expect(overlaps).toEqual([]);
  // 모든 상속인 열과 금액이 나온다
  const drawn = items.map((i) => i.str);
  for (const id of data.heirOrder) expect(drawn).toContain(`H${id.slice(1)}`);
  const values = data.rows.flatMap((r) => data.heirOrder.map((id) => r.perHeir[id]));
  for (const v of values.filter((v): v is number => (v ?? 0) > 1000)) expect(drawn).toContain(fmt(v));
}, 30_000);

/** 표가 여러 개여도 쪽 중간에서 시작할 때 행이 빠지지 않는다 — 710~720은 첫 표의 열 머리 행이 쪽 맨 아래에 걸리는 위치 */
it.each([0, 300, 495, 600, 710, 715, 720])("상속인 8명 · %ipt 내려간 곳에서 시작해도 두 표의 금액이 모두 나온다", async (offset) => {
  const { data, items } = await render(8, 1_500_000_000, offset);
  const drawn = items.map((i) => i.str);
  const values = data.rows.flatMap((r) => [r.total, ...data.heirOrder.map((id) => r.perHeir[id])]);
  const wanted = values.filter((v): v is number => (v ?? 0) > 1000).map((v) => fmt(v));
  // 둘째 표에도 합계 열을 다시 쓰므로 «적어도» 그 개수만큼 나와야 한다
  const count = (list: string[], v: string) => list.filter((x) => x === v).length;
  expect([...new Set(wanted)].filter((v) => count(drawn, v) < count(wanted, v))).toEqual([]);
  expect(drawn.join("")).toContain("(2/2)");
  // 금액이 아래 여백(48pt)에 그려지지 않는다
  expect(items.filter((i) => /^-?[\d,]{5,}$/.test(i.str) && i.y < 40)).toEqual([]);
}, 30_000);

it.each([0, 100, 200, 300, 400])("상속인 8명 · %ipt 내려간 곳에서 시작해도 둘째 표는 쪽 경계에서 나뉘지 않는다", async (offset) => {
  const { items } = await render(8, 1_500_000_000, offset);
  const from = items.findIndex((i) => i.str.includes("(2/2)"));
  const second = items.slice(from).filter((i) => i.str.startsWith("H") || /^-?[\d,]{5,}$/.test(i.str));
  expect(second.length).toBeGreaterThan(20);
  expect([...new Set(second.map((i) => i.page))]).toEqual([items[from].page]);
}, 30_000);

it.each([
  [5, 1_500_000_000, false], // 합계 75억
  [5, 3_000_000_000, false], // 합계 150억 — 합계 칸만 넓힌다
  [5, 12_000_000_000, true], // 상속인 칸이 100억 이상
])("상속인 %i명 · 1인 %i원 — 표 분할 %s", async (count, each, split) => {
  const { items } = await render(count, each);
  expect(items.some((i) => i.str.includes("(2/2)"))).toBe(split);
}, 30_000);
