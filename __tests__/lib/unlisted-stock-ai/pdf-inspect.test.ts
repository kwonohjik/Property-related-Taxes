/** PR-2a — PDF 검사(pdfjs)·쪽 분할(pdf-lib · D-17). 합성 PDF로 확인한다(교재 PDF는 저장소에 두지 않는다). */
import { describe, it, expect } from "vitest";
import { PDFDocument, StandardFonts } from "pdf-lib";
import { extractPdfPages, inspectPdf, isPdfBytes } from "@/lib/unlisted-stock-ai/pdf-inspect";

async function synthetic(): Promise<Uint8Array> {
  const doc = await PDFDocument.create();
  const font = await doc.embedFont(StandardFonts.Helvetica);
  const p1 = doc.addPage([400, 300]);
  p1.drawText("Total 1,234,567  2,000,000  3,000,000", { x: 20, y: 200, size: 12, font });
  doc.addPage([400, 300]); // 빈 쪽(스캔처럼 텍스트 층 없음)
  const p3 = doc.addPage([400, 300]);
  p3.drawText("Page 3 only 9,999", { x: 20, y: 200, size: 12, font });
  return doc.save();
}

describe("PDF-1 inspectPdf", () => {
  it("쪽 수 · 쪽별 텍스트 · 금액 텍스트 층(콤마 숫자 3개 이상)", async () => {
    const r = await inspectPdf(await synthetic());
    expect(r.pageCount).toBe(3);
    expect(r.pages.map((p) => p.hasTextLayer)).toEqual([true, false, false]);
    expect(r.pages[0].text).toContain("1,234,567");
  });
  it("%PDF- 시작 바이트", async () => {
    expect(isPdfBytes(await synthetic())).toBe(true);
    expect(isPdfBytes(new TextEncoder().encode("hello"))).toBe(false);
    expect(isPdfBytes(new Uint8Array([0x25, 0x50]))).toBe(false);
  });
});

describe("PDF-2 extractPdfPages — 문서 쪽만 잘라 새 PDF", () => {
  it("[3, 1] → 2쪽 PDF · 순서 유지 · 원본 바이트는 그대로 다시 쓸 수 있다", async () => {
    const src = await synthetic();
    const out = await extractPdfPages(src, [3, 1]);
    const r = await inspectPdf(out);
    expect(r.pageCount).toBe(2);
    expect(r.pages[0].text).toContain("Page 3 only");
    expect(r.pages[1].text).toContain("1,234,567");
    expect((await inspectPdf(src)).pageCount).toBe(3);
  });
  it("범위 밖 쪽 → RangeError", async () => {
    await expect(extractPdfPages(await synthetic(), [4])).rejects.toThrow(RangeError);
    await expect(extractPdfPages(await synthetic(), [0])).rejects.toThrow(RangeError);
  });
});
