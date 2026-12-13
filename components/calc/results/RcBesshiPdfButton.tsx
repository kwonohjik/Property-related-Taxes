"use client";

/**
 * 별지 제10호의3서식 PDF 다운로드 — 증여의제 결과 화면(일감몰아주기)의 서식 카드 머리에 둔다. 계획: gift-related-corp-45-3-besshi10-3.plan.md PR-5.
 * 화면 서식(`RcBesshiDeemedSection`)과 같은 echo·같은 파생을 PDF가 소비한다(`RcBesshiDeemedPdfDocument`) — 다시 계산하지 않는다.
 * 증여의제 결과 화면의 서식은 세액 칸 ㉓~㉝가 빈칸이다(증여세 결과 화면의 같은 서식에서 채운다) — 라벨에 그 점을 적는다.
 * `PDFDownloadLink`는 dynamic import(ssr:false) — `BoSettlementPdfButton`과 같은 방식(url 준비 전 「PDF 생성 중...」 — `pdf-download-link-ready.anchor.test.ts`).
 */

import dynamic from "next/dynamic";
import { useMemo } from "react";
import type { DeemedGiftResult } from "@/lib/tax-engine/gift-deemed/types";
import type { RelatedCorpIdentity } from "@/lib/tax-engine/gift-deemed/related-corp-identity";
import { RcBesshiDeemedPdfDocument, rcDeemedPdfFilename } from "@/lib/pdf/GiftRelatedCorpBesshiPdf";

const BTN =
  "rounded-md border border-slate-300 bg-white px-2.5 py-1 text-xs font-medium text-slate-700 no-underline transition-colors hover:bg-slate-100 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-300 dark:hover:bg-slate-800 print:hidden ml-auto";

const PDFDownloadLink = dynamic(() => import("@react-pdf/renderer").then((m) => m.PDFDownloadLink), {
  ssr: false,
  loading: () => (
    <button type="button" disabled className={`${BTN} cursor-not-allowed opacity-60`} data-testid="rc-form-pdf-loading">
      로딩 중...
    </button>
  ),
});

export function RcBesshiPdfButton({ result, selectedDoneeIndex, identity }: { result: DeemedGiftResult; selectedDoneeIndex: number; identity?: Partial<RelatedCorpIdentity> | null }) {
  const document = useMemo(() => <RcBesshiDeemedPdfDocument result={result} selectedDoneeIndex={selectedDoneeIndex} identity={identity} />, [result, selectedDoneeIndex, identity]);
  return (
    <PDFDownloadLink document={document} fileName={rcDeemedPdfFilename(result.relatedCorpForm?.shared.fiscalYearEndDate)} className={BTN} data-testid="rc-form-pdf-button">
      {/* react-pdf 첫 렌더는 loading=false·url=null이다 — 주소가 생기기 전에 눌러도 아무 일이 없으니 「생성 중」으로 둔다 */}
      {({ loading, error, url }) => (error ? "⚠ PDF 오류" : loading || !url ? "PDF 생성 중..." : "📄 서식 PDF (세액 ㉓~㉝ 제외)")}
    </PDFDownloadLink>
  );
}
