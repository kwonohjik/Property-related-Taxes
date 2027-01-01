/**
 * 상속세 PDF 「상속인별 상속세부담액 집계」 — 상속인이 많으면 표를 나눠 금액이 칸 안에 있다.
 *
 * 결함(2026-12-29 실측): 한 표에 모든 상속인을 두어 6명부터 금액이 지면 밖으로 나가고 8명부터 옆 칸과 겹쳤다.
 * 100억 이상 금액은 상속인 수와 관계없이 합계 칸(11%)보다 넓었다.
 * 표가 다음 쪽으로 이어질 때는 열 머리가 없었다.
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
    [4, 15, 15, { perTable: 4, labelPct: 31, totalPct: 13, heirPct: 14 }],
    [4, 17, 17, { perTable: 2, labelPct: 31, totalPct: 15, heirPct: 27 }], // 1조 이상 — 표당 3명까지
    [4, 14, 18, { perTable: 4, labelPct: 31, totalPct: 15, heirPct: 13.5 }], // 합계만 10조 이상 — 합계 칸만
    [6, 21, 21, { perTable: 3, labelPct: 31, totalPct: 17, heirPct: 52 / 3 }],
  ])("상속인 %i명 · 상속인 칸 %i자 · 합계 %i자", (heirs, heirChars, totalChars, expected) => {
    expect(heirColumnLayout(heirs, heirChars, totalChars)).toEqual(expected);
  });
});

async function render(count: number, each: number, offset = 0, names: Record<number, string> = {}) {
  const heirs = Array.from({ length: count }, (_, i) => ({
    id: `h${i}`, relation: "child", name: names[i] ?? `H${i}`, birthDate: "1980-01-01",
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

/** 둘째 표도 쪽 경계에서 나뉜다 — 통째로 두면 표가 다음 쪽으로 밀려 앞쪽이 거의 비었다 */
it.each([0, 100, 200, 300, 400, 500, 600])("상속인 8명 · %ipt — 둘째 표의 금액이 있는 쪽마다 그 표의 열 머리가 있다", async (offset) => {
  const { items } = await render(8, 1_500_000_000, offset, { 5: "abcd ".repeat(11) + "abcd" });
  const from = items.findIndex((i) => i.str.includes("(2/2)"));
  const second = items.slice(from);
  for (const page of [...new Set(second.map((i) => i.page))]) {
    const onPage = second.filter((i) => i.page === page);
    const heads = onPage.filter((i) => i.str === "H6");
    const amounts = onPage.filter((i) => /^-?[\d,]{5,}$/.test(i.str));
    expect(amounts.filter((a) => !heads.some((h) => h.y > a.y))).toEqual([]);
    expect(heads.filter((h) => !amounts.some((a) => a.y < h.y))).toEqual([]);
  }
  // 제목·열 머리·첫 행은 같은 쪽
  expect(second.find((i) => /^-?[\d,]{5,}$/.test(i.str))!.page).toBe(items[from].page);
}, 30_000);

it("상속인 8명 — 둘째 표는 첫 표 마지막 행이 있는 쪽에서 시작한다", async () => {
  const { items } = await render(8, 1_500_000_000);
  const from = items.findIndex((i) => i.str.includes("(2/2)"));
  // 바로 앞 글자 조각은 같은 제목의 한글 부분이라, 첫 표의 마지막 «금액»과 비교한다
  const lastOfFirst = items.slice(0, from).filter((i) => /^-?[\d,]{5,}$/.test(i.str)).at(-1)!;
  expect(items[from].page).toBe(lastOfFirst.page);
}, 30_000);

it.each([
  [5, 1_500_000_000, false], // 합계 75억
  [5, 3_000_000_000, false], // 합계 150억 — 합계 칸만 넓힌다
  [5, 12_000_000_000, true], // 상속인 칸이 100억 이상
])("상속인 %i명 · 1인 %i원 — 표 분할 %s", async (count, each, split) => {
  const { items } = await render(count, each);
  expect(items.some((i) => i.str.includes("(2/2)"))).toBe(split);
}, 30_000);

/** 표가 다음 쪽으로 이어지면 열 머리를 다시 그리고, 열 머리만 남는 쪽은 없다(694~721pt가 첫 행이 안 들어가는 위치) */
it.each([0, 300, 500, 660, 694, 700, 710, 715, 721, 730])("상속인 2명 · %ipt 내려간 곳 — 금액이 있는 쪽마다 열 머리가 있다", async (offset) => {
  const { items } = await render(2, 1_500_000_000, offset);
  const pages = [...new Set(items.map((i) => i.page))].map((p) => items.filter((i) => i.page === p));
  for (const page of pages) {
    // 열 머리는 상속인 이름으로 찾는다 — 테스트 글꼴은 한글을 텍스트로 뽑지 못한다
    const heads = page.filter((i) => i.str === "H0");
    const amounts = page.filter((i) => /^-?[\d,]{5,}$/.test(i.str));
    expect(amounts.filter((a) => !heads.some((h) => h.y > a.y))).toEqual([]);
    expect(heads.filter((h) => !amounts.some((a) => a.y < h.y))).toEqual([]);
  }
}, 30_000);

/** 전역 설정은 낱말을 나누지 않아, 공백 없는 긴 상호는 열 머리에서 옆 칸을 덮었다 */
it("공백 없는 긴 이름은 열 머리 칸 안에서 여러 줄로 나뉜다", async () => {
  const name = "ABCDEFGHIJKLMNOPQRSTUVWXYZ".repeat(2);
  const { items } = await render(5, 1_500_000_000, 0, { 0: name });
  const parts = items.filter((i) => /^[A-Z]{3,}$/.test(i.str));
  expect(parts.map((i) => i.str).join("")).toBe(name);
  expect(parts.length).toBeGreaterThan(1);
  // 첫 상속인 열의 오른쪽 끝(42 + 511.28 × 54.4% ≒ 320) 안, 합계 열(≒ 262) 오른쪽
  expect(parts.filter((i) => i.x < 261 || i.x + i.w > 320.5)).toEqual([]);
}, 30_000);

it("영문 이름은 낱말 사이에서 나뉜다", async () => {
  const { items } = await render(5, 1_500_000_000, 0, { 0: "Christopher Montgomery" });
  expect(items.map((i) => i.str)).toEqual(expect.arrayContaining(["Christopher", "Montgomery"]));
}, 30_000);

/** 열 머리가 여러 줄이면 그만큼 자리를 더 본다 — 모자라면 머리만 쪽 바닥에 남거나 여백까지 내려갔다 */
it.each([630, 640, 650, 660, 668])("긴 이름(59자) · %ipt 내려간 곳 — 열 머리만 남거나 아래 여백에 그려지지 않는다", async (offset) => {
  const { items } = await render(5, 1_500_000_000, offset, { 0: "abcd ".repeat(11) + "abcd" });
  const pages = [...new Set(items.map((i) => i.page))].map((p) => items.filter((i) => i.page === p));
  for (const page of pages) {
    const heads = page.filter((i) => i.str === "H1");
    const amounts = page.filter((i) => /^-?[\d,]{5,}$/.test(i.str));
    expect(heads.filter((h) => !amounts.some((a) => a.y < h.y))).toEqual([]);
  }
  expect(items.filter((i) => i.str.startsWith("abcd") && i.y < 48)).toEqual([]);
}, 30_000);

/** 열 머리에는 상한(60자)이 있다 — 없으면 둘째 표가 한 쪽을 넘어 행이 사라지고, 더 길면 PDF 생성이 끝나지 않는다 */
it.each([
  ["첫 표", 0],
  ["둘째 표", 7],
])("%s의 이름이 300자여도 금액이 모두 지면 안에 나온다", async (_label, index) => {
  const { data, items } = await render(10, 1_500_000_000, 0, { [index]: "A".repeat(300) });
  const drawn = items.map((i) => i.str);
  const values = data.rows.flatMap((r) => [r.total, ...data.heirOrder.map((id) => r.perHeir[id])]);
  const wanted = values.filter((v): v is number => (v ?? 0) > 1000).map((v) => fmt(v));
  const count = (list: string[], v: string) => list.filter((x) => x === v).length;
  expect([...new Set(wanted)].filter((v) => count(drawn, v) < count(wanted, v))).toEqual([]);
  expect(items.filter((i) => i.y < 40)).toEqual([]);
  const headerChars = items.filter((i) => /^A{3,}/.test(i.str)).map((i) => i.str).join("");
  // 첫 표의 이름은 이어지는 쪽에도 다시 나온다 — 60자 단위로 반복된다
  expect(headerChars.replace(/[^A]/g, "").length % 60).toBe(0);
  expect(headerChars.length).toBeLessThanOrEqual(122);
}, 30_000);

it("이름의 줄바꿈 문자는 공백 한 칸으로 그린다", async () => {
  const { items } = await render(5, 1_500_000_000, 0, { 0: "ab\n\ncd" });
  expect(items.map((i) => i.str)).toContain("ab cd");
}, 30_000);
