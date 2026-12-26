"use client";

/**
 * Buppyo5PdfDownloadButton — 부표 5 PDF 다운로드 (A4 세로). PDFDownloadLink dynamic(ssr:false).
 * 데이터는 화면과 동일 buildBuppyo5Data 결과(Buppyo5Data).
 */

import dynamic from "next/dynamic";
import { useMemo } from "react";
import type { Buppyo5Data } from "@/lib/calc/besshi-buppyo-5-data";
import {
  InheritanceBuppyo5PdfDocument,
  generateBuppyo5PdfFilename,
} from "@/lib/pdf/InheritanceBuppyo5PdfDocument";

const PDFDownloadLink = dynamic(
  () => import("@react-pdf/renderer").then((m) => m.PDFDownloadLink),
  {
    ssr: false,
    loading: () => (
      <button
        type="button"
        disabled
        className="rounded-md border border-slate-300 dark:border-slate-700 bg-slate-50 dark:bg-slate-800/20 px-2.5 py-1 text-xs font-medium text-slate-600 dark:text-slate-400 cursor-not-allowed print:hidden"
        data-testid="bp5-pdf-button-loading"
      >
        로딩 중...
      </button>
    ),
  },
);

export function Buppyo5PdfDownloadButton({
  data,
  deathDate,
}: {
  data: Buppyo5Data;
  deathDate?: string;
}) {
  const document = useMemo(
    () => <InheritanceBuppyo5PdfDocument data={data} />,
    [data],
  );
  const filename = useMemo(
    () => generateBuppyo5PdfFilename(deathDate),
    [deathDate],
  );

  return (
    <PDFDownloadLink
      document={document}
      fileName={filename}
      className="rounded-md border border-slate-300 dark:border-slate-700 bg-white dark:bg-gray-900 px-2.5 py-1 text-xs font-medium text-slate-700 dark:text-slate-300 no-underline transition-colors hover:bg-slate-100 dark:hover:bg-slate-800 print:hidden"
      data-testid="bp5-pdf-btn"
    >
      {({ loading, error, url }) =>
        error ? "⚠ PDF 오류" : loading || !url ? "PDF 생성 중..." : "📄 부표5 PDF"
      }
    </PDFDownloadLink>
  );
}
