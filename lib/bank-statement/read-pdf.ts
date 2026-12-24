/** 글자가 들어 있는 PDF → 문자 격자. 브라우저 안에서 읽는다(서버로 보내지 않음). */
import { pdfGrid, type PdfTextFragment } from "./pdf-grid";
import type { StatementTable } from "./types";

interface PdfTextItem {
  str?: string;
  transform?: number[];
  width?: number;
  height?: number;
}

/** 글꼴을 넣지 않은 한글 PDF의 문자 코드표 (`public/pdfjs-cmaps` — pdfjs-dist 배포본의 한국어 파일) */
const CMAP_URL = "/pdfjs-cmaps/";

export async function readPdf(bytes: Uint8Array, source: string): Promise<Omit<StatementTable, "key">[]> {
  const pdfjs = await import("pdfjs-dist/legacy/build/pdf.mjs");
  await import("pdfjs-dist/legacy/build/pdf.worker.mjs");
  const task = pdfjs.getDocument({ data: new Uint8Array(bytes), cMapUrl: CMAP_URL, cMapPacked: true });
  let doc;
  try {
    doc = await task.promise;
  } catch (e) {
    if ((e as { name?: string })?.name === "PasswordException") {
      throw new Error("비밀번호가 걸린 PDF입니다. 비밀번호를 푼 파일을 올려 주세요.");
    }
    throw new Error("PDF 파일을 열지 못했습니다. 파일이 손상되지 않았는지 확인해 주세요.");
  }
  try {
    const pages: PdfTextFragment[][] = [];
    for (let i = 1; i <= doc.numPages; i++) {
      const { items } = await (await doc.getPage(i)).getTextContent();
      pages.push(
        (items as PdfTextItem[]).flatMap((it) =>
          it.str && it.transform
            ? [{ text: it.str, x: it.transform[4], y: it.transform[5], width: it.width ?? 0, height: it.height || Math.abs(it.transform[3]) || 10 }]
            : [],
        ),
      );
    }
    if (pages.every((p) => p.every((f) => !/\d/.test(f.text)))) {
      throw new Error("글자 정보가 없는 스캔 PDF라 읽을 수 없습니다. 은행 인터넷뱅킹에서 엑셀이나 글자가 있는 PDF로 받아 올려 주세요.");
    }
    return [{ source, rows: pdfGrid(pages) }];
  } finally {
    await task.destroy();
  }
}
