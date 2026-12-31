"use client";

/**
 * Fb1Buppyo1PdfDownloadButton — 별지 1호 부표 1 PDF 다운로드 (A4 세로). PDFDownloadLink dynamic(ssr:false).
 * 데이터는 화면과 동일 buildBesshi1Buppyo1Data 결과(Besshi1Buppyo1Data).
 */

import dynamic from "next/dynamic";
import { useMemo } from "react";
import type { Besshi1Buppyo1Data } from "@/lib/calc/besshi-1-buppyo-1-data";
import {
  InheritanceFb1Buppyo1PdfDocument,
  generateFb1Buppyo1PdfFilename,
} from "@/lib/pdf/InheritanceFb1Buppyo1PdfDocument";

const PDFDownloadLink = dynamic(
  () => import("@react-pdf/renderer").then((m) => m.PDFDownloadLink),
  {
    ssr: false,
    loading: () => (
      <button
        type="button"
        disabled
        className="rounded-md border border-slate-300 dark:border-slate-700 bg-slate-50 dark:bg-slate-800/20 px-2.5 py-1 text-xs font-medium text-slate-600 dark:text-slate-400 cursor-not-allowed print:hidden"
        data-testid="fbb1-pdf-button-loading"
      >
        로딩 중...
      </button>
    ),
  },
);

export function Fb1Buppyo1PdfDownloadButton({
  data,
  deathDate,
}: {
  data: Besshi1Buppyo1Data;
  deathDate?: string;
}) {
  const document = useMemo(
    () => <InheritanceFb1Buppyo1PdfDocument data={data} />,
    [data],
  );
  const filename = useMemo(
    () => generateFb1Buppyo1PdfFilename(deathDate),
    [deathDate],
  );

  return (
    <PDFDownloadLink
      document={document}
      fileName={filename}
      className="rounded-md border border-slate-300 dark:border-slate-700 bg-white dark:bg-gray-900 px-2.5 py-1 text-xs font-medium text-slate-700 dark:text-slate-300 no-underline transition-colors hover:bg-slate-100 dark:hover:bg-slate-800 print:hidden"
      data-testid="fbb1-pdf-btn"
    >
      {({ loading, error, url }) =>
        error ? "⚠ PDF 오류" : loading || !url ? "PDF 생성 중..." : "📄 가업 부표1 PDF"
      }
    </PDFDownloadLink>
  );
}
