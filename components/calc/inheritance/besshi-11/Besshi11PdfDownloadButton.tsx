"use client";

/**
 * Besshi11PdfDownloadButton — 별지 11호 PDF 다운로드 (A4 세로). PDFDownloadLink dynamic(ssr:false).
 * 데이터는 화면과 동일 buildBesshi11Data 결과(Besshi11Data).
 */

import dynamic from "next/dynamic";
import { useMemo } from "react";
import type { Besshi11Data } from "@/lib/calc/besshi-11-installment-data";
import {
  InheritanceBesshi11PdfDocument,
  generateBesshi11PdfFilename,
} from "@/lib/pdf/InheritanceBesshi11PdfDocument";

const PDFDownloadLink = dynamic(
  () => import("@react-pdf/renderer").then((m) => m.PDFDownloadLink),
  {
    ssr: false,
    loading: () => (
      <button
        type="button"
        disabled
        className="rounded-md border border-slate-300 dark:border-slate-700 bg-slate-50 dark:bg-slate-800/20 px-2.5 py-1 text-xs font-medium text-slate-600 dark:text-slate-400 cursor-not-allowed print:hidden"
        data-testid="b11-pdf-button-loading"
      >
        로딩 중...
      </button>
    ),
  },
);

export function Besshi11PdfDownloadButton({
  data,
  deathDate,
}: {
  data: Besshi11Data;
  deathDate?: string;
}) {
  const document = useMemo(
    () => <InheritanceBesshi11PdfDocument data={data} />,
    [data],
  );
  const filename = useMemo(
    () => generateBesshi11PdfFilename(deathDate),
    [deathDate],
  );

  return (
    <PDFDownloadLink
      document={document}
      fileName={filename}
      className="rounded-md border border-slate-300 dark:border-slate-700 bg-white dark:bg-gray-900 px-2.5 py-1 text-xs font-medium text-slate-700 dark:text-slate-300 no-underline transition-colors hover:bg-slate-100 dark:hover:bg-slate-800 print:hidden"
      data-testid="b11-pdf-btn"
    >
      {({ loading, error, url }) =>
        error ? "⚠ PDF 오류" : loading || !url ? "PDF 생성 중..." : "📄 별지11호 PDF"
      }
    </PDFDownloadLink>
  );
}
