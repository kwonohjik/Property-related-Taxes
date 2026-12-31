"use client";

/**
 * Buppyo4PdfDownloadButton — 부표 4 PDF 다운로드 (A4 가로). PDFDownloadLink dynamic(ssr:false).
 * 데이터는 화면과 동일 buildBuppyo4Data 결과(Buppyo4Data).
 */

import dynamic from "next/dynamic";
import { useMemo } from "react";
import type { Buppyo4Data } from "@/lib/calc/besshi-buppyo-4-data";
import {
  InheritanceBuppyo4PdfDocument,
  generateBuppyo4PdfFilename,
} from "@/lib/pdf/InheritanceBuppyo4PdfDocument";

const PDFDownloadLink = dynamic(
  () => import("@react-pdf/renderer").then((m) => m.PDFDownloadLink),
  {
    ssr: false,
    loading: () => (
      <button
        type="button"
        disabled
        className="rounded-md border border-slate-300 dark:border-slate-700 bg-slate-50 dark:bg-slate-800/20 px-2.5 py-1 text-xs font-medium text-slate-600 dark:text-slate-400 cursor-not-allowed print:hidden"
        data-testid="bp4-pdf-button-loading"
      >
        로딩 중...
      </button>
    ),
  },
);

export function Buppyo4PdfDownloadButton({
  data,
  deathDate,
}: {
  data: Buppyo4Data;
  deathDate?: string;
}) {
  const document = useMemo(
    () => <InheritanceBuppyo4PdfDocument data={data} />,
    [data],
  );
  const filename = useMemo(
    () => generateBuppyo4PdfFilename(deathDate),
    [deathDate],
  );

  return (
    <PDFDownloadLink
      document={document}
      fileName={filename}
      className="rounded-md border border-slate-300 dark:border-slate-700 bg-white dark:bg-gray-900 px-2.5 py-1 text-xs font-medium text-slate-700 dark:text-slate-300 no-underline transition-colors hover:bg-slate-100 dark:hover:bg-slate-800 print:hidden"
      data-testid="bp4-pdf-btn"
    >
      {({ loading, error, url }) =>
        error ? "⚠ PDF 오류" : loading || !url ? "PDF 생성 중..." : "📄 부표4 PDF"
      }
    </PDFDownloadLink>
  );
}
