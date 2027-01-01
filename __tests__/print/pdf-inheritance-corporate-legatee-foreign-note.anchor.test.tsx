/**
 * 상속세 PDF — 화면과 같은 값을 싣는가(2027-01-01 사용자 결정).
 *  - 집계표 「과세표준 배부대상·할증과세 대상 과세가액」의 유증받은 영리법인 칸
 *  - 「주의 사항」의 외국납부세액공제 안내 한 줄(공제를 적용했을 때만)
 */
import { beforeAll, expect, it } from "vitest";
import { isValidElement } from "react";
import type { ReactNode } from "react";
import { Document, Page, renderToBuffer } from "@react-pdf/renderer";
import { getDocument } from "pdfjs-dist/legacy/build/pdf.mjs";
import { InheritanceHeirAllocationSection } from "@/lib/pdf/sections/inheritance-heir-allocation-section";
import { InheritanceWarningPdfNotes } from "@/lib/pdf/sections/inheritance-warning-notes";
import { calcInheritanceTax } from "@/lib/tax-engine/inheritance-tax";
import type { Heir, InheritanceTaxInput } from "@/lib/tax-engine/types/inheritance-gift.types";
import { registerLocalTestFonts } from "../_helpers/pdf-local-fonts";

beforeAll(registerLocalTestFonts);

/** PDF 글자를 같은 높이(줄)끼리 이어 붙인다 */
async function linesOf(node: ReactNode) {
  const buf = await renderToBuffer(
    <Document>
      <Page size="A4" style={{ padding: 40 }}>{node}</Page>
    </Document>,
  );
  const doc = await getDocument({ data: new Uint8Array(buf) }).promise;
  const lines = new Map<string, { x: number; s: string }[]>();
  for (let p = 1; p <= doc.numPages; p++) {
    for (const i of (await (await doc.getPage(p)).getTextContent()).items) {
      if (!("str" in i) || !i.str.trim()) continue;
      const key = `${p}:${Math.round(i.transform[5])}`;
      lines.set(key, [...(lines.get(key) ?? []), { x: i.transform[4], s: i.str.trim() }]);
    }
  }
  return [...lines.values()].map((l) => l.sort((a, b) => a.x - b.x).map((t) => t.s).join(" "));
}

const run = (heirs: Heir[], estateItems: unknown[], credit: Record<string, unknown> = {}) =>
  calcInheritanceTax({
    decedentType: "resident", deathDate: "2026-05-01", estateItems, heirs, funeralExpense: 0, funeralIncludesBongan: false, debts: 0,
    preGiftsWithin10Years: [], deductionInput: { heirs }, creditInput: { isFiledOnTime: true, ...credit },
  } as unknown as InheritanceTaxInput);
const cash = (to: string, v: number) => ({ id: to, category: "cash", name: to, marketValue: v, heirAllocations: [{ heirId: to, amount: v }] });

it("유증받은 영리법인 칸 — *1·*2 두 줄 모두 1,995,000,000 · 1,000,000,000 · 합계 2,995,000,000", async () => {
  const heirs = [
    { id: "gap", relation: "child", name: "A", birthDate: "1970-01-01" },
    { id: "z", relation: "corporate", name: "Z", isHeir: false, isForProfit: true },
  ] as unknown as Heir[];
  const result = run(heirs, [cash("gap", 20e8), cash("z", 10e8)]);
  const lines = await linesOf(<InheritanceHeirAllocationSection result={result} heirs={heirs} />);
  const rows = lines.filter((l) => l.includes("2,995,000,000") && l.includes("1,995,000,000") && l.includes("1,000,000,000"));
  expect(rows.filter((l) => l.startsWith("*1"))).toHaveLength(1);
  expect(rows.filter((l) => l.startsWith("*2"))).toHaveLength(1);
});

/** 테스트 글꼴에는 한글 글리프가 없어 문구는 react-pdf 요소 트리에서 읽는다 */
const treeText = (node: unknown): string => {
  if (typeof node === "string" || typeof node === "number") return String(node);
  if (Array.isArray(node)) return node.map(treeText).join("");
  return isValidElement<{ children?: unknown }>(node) ? treeText(node.props.children) : "";
};

it("외국납부세액공제 안내 — 적용했을 때만 「주의 사항」에 싣는다", () => {
  const heirs = [{ id: "gap", relation: "child", name: "A", birthDate: "1970-01-01" }] as unknown as Heir[];
  const notes = (credit: Record<string, unknown>) =>
    treeText(InheritanceWarningPdfNotes({ result: run(heirs, [cash("gap", 30e8)], credit) }));
  expect(notes({ foreignTaxPaid: 1e8, foreignInheritanceTaxBase: 5e8 })).toContain(
    "외국납부세액공제는 입력한 국외 과세표준과 외국세액으로 계산했습니다. 상속재산 중 국외 재산이 있는지는 대조하지 않았습니다.",
  );
  expect(notes({})).not.toContain("외국납부세액공제");
});
