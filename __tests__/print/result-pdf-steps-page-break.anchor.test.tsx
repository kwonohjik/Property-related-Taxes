/**
 * 결과 PDF 「계산 단계」 — 행이 쪽 경계에서 갈라지지 않고, 마지막 쪽에 면책 고지만 남지 않는다.
 *
 * 종전: 행 View에 `wrap={false}`가 없어 제목·금액과 근거 조문이 두 쪽으로 갈렸고, 표 끝선과 면책 고지만 있는 쪽이 생겼다.
 */
import { it, expect, beforeAll } from "vitest";
import { renderToBuffer } from "@react-pdf/renderer";
import { getDocument } from "pdfjs-dist/legacy/build/pdf.mjs";
import { ResultPdfDocument } from "@/lib/pdf/ResultPdfDocument";
import { registerLocalTestFonts } from "../_helpers/pdf-local-fonts";

beforeAll(registerLocalTestFonts);

/** [행 수, 첫 행 산식 줄 수] — 수정 전에 행이 갈라지거나 고지만 남던 조합 + 1행 */
it.each([[1, 1], [13, 3], [15, 1], [33, 1], [34, 3]])("%i행(첫 행 %i줄)", async (n, k) => {
  const steps = Array.from({ length: n }, (_, i) => ({
    label: `L${i}`, formula: i === 0 ? "f\n".repeat(k - 1) + `F${i}` : `F${i}`, legalBasis: `B${i}`, amount: 1000 + i,
  }));
  const buf = await renderToBuffer(
    <ResultPdfDocument taxType="x" taxTypeLabel="t" createdAt="2026-12-30" resultData={{ steps }} />,
  );
  const doc = await getDocument({ data: new Uint8Array(buf) }).promise;
  const pages: string[][] = [];
  for (let p = 1; p <= doc.numPages; p++) {
    const { items } = await (await doc.getPage(p)).getTextContent();
    pages.push(items.flatMap((it) => ("str" in it ? [it.str.trim()] : [])));
  }
  const pageOf = (t: string) => pages.findIndex((page) => page.includes(t)) + 1;
  for (let i = 0; i < n; i++) {
    const cells = [`L${i}`, `F${i}`, `B${i}`, (1000 + i).toLocaleString("ko-KR")].map(pageOf);
    expect(cells[0], `row ${i}`).toBeGreaterThan(0);
    expect(new Set(cells).size, `row ${i} pages ${cells}`).toBe(1);
  }
  expect(pageOf(`L${n - 1}`)).toBe(pages.length);
}, 30_000);
