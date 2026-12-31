/**
 * PDFDownloadLink 버튼 가드 — 「준비됨」 문구는 PDF 주소(`url`)가 생긴 뒤에만 보인다.
 *
 * 실측(2026-12-12, react-pdf 4.5.1 브라우저 빌드): `PDFDownloadLink`의 children 상태 순서는
 * `{loading:false,url:null}` → `{loading:true}` → `{loading:false,url:세팅}`이다. `loading`만 보면 첫 렌더에 「📄」 문구가 먼저 나오는데
 * 그때는 링크 주소가 없어 눌러도 내려받아지지 않는다(정산 PDF 버튼이 CI E2E에서 download 이벤트 타임아웃 2회로 드러났다).
 * 소스 스캔 — 새 PDF 버튼도 같은 규칙을 지켜야 한다(`utc-date.anchor.test.ts`의 date-fns 직접 import 금지와 같은 방식).
 */
import { describe, it, expect } from "vitest";
import { readdirSync, readFileSync, statSync } from "node:fs";
import path from "node:path";

const ROOT = path.resolve(__dirname, "../../components");
const walk = (dir: string): string[] =>
  readdirSync(dir).flatMap((n) => {
    const p = path.join(dir, n);
    return statSync(p).isDirectory() ? walk(p) : p.endsWith(".tsx") ? [p] : [];
  });

const buttons = walk(ROOT)
  .map((f) => ({ f, src: readFileSync(f, "utf-8") }))
  .filter(({ src }) => /<PDFDownloadLink[\s>]/.test(src));

describe("PDFDownloadLink 버튼 — 준비 문구는 url 이후", () => {
  it("G-1 버튼 19개(별지6호·별지9호·별지11호·부표6·부표7·부표8·공제 별지·상장·비상장·부표1·부표2·부표3의2·가업 부표1·가업 부표2·납세담보·부표4·부표5·정산 §45의4·§45의3 별지 제10호의3)를 모두 찾는다(스캔이 비어 통과하는 것을 막는다)", () => {
    expect(buttons.map(({ f }) => path.basename(f)).sort()).toEqual([
      "Besshi11PdfDownloadButton.tsx",
      "Besshi6PdfDownloadButton.tsx",
      "BoSettlementPdfButton.tsx",
      "Buppyo1PdfDownloadButton.tsx",
      "Buppyo2PdfDownloadButton.tsx",
      "Buppyo32PdfDownloadButton.tsx",
      "Buppyo4PdfDownloadButton.tsx",
      "Buppyo5PdfDownloadButton.tsx",
      "Buppyo6PdfDownloadButton.tsx",
      "Buppyo7PdfDownloadButton.tsx",
      "Buppyo8PdfDownloadButton.tsx",
      "CollateralPdfDownloadButton.tsx",
      "DeductionBesshiPdfButtons.tsx",
      "Fb1Buppyo1PdfDownloadButton.tsx",
      "Fb1Buppyo2PdfDownloadButton.tsx",
      "FilingForm9PdfDownloadButton.tsx",
      "ListedStockBesshiPdfDownloadButton.tsx",
      "RcBesshiPdfButton.tsx",
      "UnlistedStockBesshiPdfDownloadButton.tsx",
    ]);
  });
  it.each(buttons.map(({ f, src }) => [path.basename(f), src] as const))("G-2 %s — children이 url을 받아 !url일 때 「생성 중」", (_n, src) => {
    expect(src).toMatch(/\(\{\s*loading,\s*error,\s*url\s*\}\)\s*=>/);
    expect(src).toMatch(/loading\s*\|\|\s*!url/);
  });
});
