/**
 * 비상장주식 평가서 PDF 제2쪽 부속 명세 — 행이 많으면 눌려 겹치지 않고 다음 쪽으로 넘어간다 (실제 렌더 후 좌표 측정).
 * docs/00-pm/unlisted-net-asset-adjustments.plan.md §5.2 · V-4
 */
import { describe, expect, it } from "vitest";
import { renderToBuffer } from "@react-pdf/renderer";
import { getDocument } from "pdfjs-dist/legacy/build/pdf.mjs";
import { UnlistedStockBesshiPdfDocument } from "@/lib/pdf/UnlistedStockBesshiPdfDocument";
import type { UnlistedNetAssetCalculation } from "@/lib/tax-engine/types/unlisted-stock-valuation.types";
import { registerLocalTestFonts } from "../_helpers/pdf-local-fonts";
import { caseK } from "../tax-engine/_helpers/unlisted-case-k.fixture";

/** 명세 행(이름이 prefix+숫자)의 쪽·세로 위치 */
async function rowPositions(prefix: string, patch: Partial<UnlistedNetAssetCalculation>) {
  registerLocalTestFonts();
  const input = caseK();
  input.netAssetValueRaw = { ...input.netAssetValueRaw, ...patch };
  const buffer = await renderToBuffer(UnlistedStockBesshiPdfDocument({ input }));
  const doc = await getDocument({ data: new Uint8Array(buffer) }).promise;
  const pages: number[][] = [];
  const names: string[] = [];
  for (let p = 1; p <= doc.numPages; p++) {
    const { items } = await (await doc.getPage(p)).getTextContent();
    const ys: number[] = [];
    for (const i of items) {
      if (!("str" in i) || !new RegExp(`^${prefix}\\d{3}$`).test(i.str)) continue;
      names.push(i.str);
      ys.push(i.transform[5]);
    }
    if (ys.length > 0) pages.push(ys.sort((a, b) => b - a));
  }
  return { names, pages, minGap: Math.min(...pages.flatMap((ys) => ys.slice(1).map((y, i) => ys[i] - y))) };
}
const names = (prefix: string, n: number) => Array.from({ length: n }, (_, i) => `${prefix}${String(i + 1).padStart(3, "0")}`);
/** 정상 줄 간격은 약 15.7pt — 표 전체를 한 쪽에 묶으면 50행에서 8.9pt로 눌려 글자가 겹쳤다 */
const MIN_ROW_GAP = 15;

describe("PDF 제2쪽 부속 명세 — 행이 눌리거나 잘리지 않는다", () => {
  it("③ 유보금액 행 50개", async () => {
    const list = names("RSV", 50);
    const r = await rowPositions("RSV", {
      corpTaxReservedAmount: 0,
      corpTaxReservedRows: list.map((accountName) => ({ rowId: accountName, accountName, endingBalance: 1_000, treatment: "included" })),
    });
    expect(r.names).toEqual(list);
    expect(r.minGap).toBeGreaterThan(MIN_ROW_GAP);
    expect(r.pages.flat().every((y) => y > 0)).toBe(true);
  }, 30_000);

  it("가감 항목 행 100개", async () => {
    const list = names("ADJ", 100);
    const r = await rowPositions("ADJ", {
      adjustmentRows: list.map((accountName) => ({ rowId: accountName, cell: "allowanceExcluded", accountName, amount: 1_000 })),
    });
    expect(r.names).toEqual(list);
    expect(r.minGap).toBeGreaterThan(MIN_ROW_GAP);
    expect(r.pages.flat().every((y) => y > 0)).toBe(true);
  }, 30_000);
});
