/**
 * PDF 검사·쪽 분할 (서버 전용) — `%PDF-` 확인 · 쪽 수 · 쪽별 텍스트 층(pdfjs) · 쪽 잘라내기(pdf-lib · D-17).
 * pdfjs는 `lib/korean-law/annex-pdf-parser.ts`와 같은 방식(legacy build dynamic import + worker 선등록)으로 부른다.
 */
import { PDFDocument } from "pdf-lib";
import { hasAmountTextLayer } from "./evidence";

export type InspectedPage = { page: number; text: string; hasTextLayer: boolean };
export type InspectedPdf = { pageCount: number; pages: InspectedPage[] };

/** 시작 바이트가 `%PDF-`인가 */
export function isPdfBytes(bytes: Uint8Array): boolean {
  return bytes.length >= 5 && String.fromCharCode(...bytes.subarray(0, 5)) === "%PDF-";
}

type PdfjsDoc = {
  numPages: number;
  getPage(n: number): Promise<{ getTextContent(): Promise<{ items: { str?: string }[] }> }>;
  destroy?: () => Promise<void>;
};

export async function inspectPdf(bytes: Uint8Array): Promise<InspectedPdf> {
  const pdfjs = (await import("pdfjs-dist/legacy/build/pdf.mjs")) as {
    getDocument: (arg: { data: Uint8Array }) => { promise: Promise<PdfjsDoc> };
  };
  await import("pdfjs-dist/legacy/build/pdf.worker.mjs");
  // pdfjs는 넘긴 버퍼를 worker로 옮겨(detach) 쓸 수 있다 — 복사본을 넘긴다(호출부가 같은 바이트로 쪽을 자른다)
  const doc = await pdfjs.getDocument({ data: new Uint8Array(bytes) }).promise;
  try {
    const pages: InspectedPage[] = [];
    for (let i = 1; i <= doc.numPages; i++) {
      const content = await (await doc.getPage(i)).getTextContent();
      const text = content.items.map((it) => it.str ?? "").join(" ");
      pages.push({ page: i, text, hasTextLayer: hasAmountTextLayer(text) });
    }
    return { pageCount: doc.numPages, pages };
  } finally {
    await doc.destroy?.();
  }
}

/** 쪽 번호(1부터) 목록만 담은 새 PDF — 문서별 추출 호출에 보낸다 */
export async function extractPdfPages(bytes: Uint8Array, pages: readonly number[]): Promise<Uint8Array> {
  const src = await PDFDocument.load(bytes);
  const count = src.getPageCount();
  for (const p of pages) {
    if (!Number.isInteger(p) || p < 1 || p > count) throw new RangeError(`쪽 번호 ${p}가 범위(1~${count}) 밖입니다`);
  }
  const out = await PDFDocument.create();
  const copied = await out.copyPages(src, pages.map((p) => p - 1));
  for (const page of copied) out.addPage(page);
  return out.save();
}
