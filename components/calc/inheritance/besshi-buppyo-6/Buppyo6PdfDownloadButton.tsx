"use client";

/**
 * Buppyo6PdfDownloadButton — 부표 6 PDF 다운로드 (A4 세로). PDFDownloadLink dynamic(ssr:false).
 * 데이터는 화면과 동일 어댑터 결과(Besshi6Data[]).
 */

import dynamic from "next/dynamic";
import { useMemo } from "react";
import type { Besshi6Data } from "@/lib/calc/besshi-buppyo-6-data";
import {
  InheritanceBuppyo6PdfDocument,
  generateBuppyo6PdfFilename,
} from "@/lib/pdf/InheritanceBuppyo6PdfDocument";

const PDFDownloadLink = dynamic(
  () => import("@react-pdf/renderer").then((m) => m.PDFDownloadLink),
  {
    ssr: false,
    loading: () => (
      <button
        type="button"
        disabled
        className="rounded-md border border-slate-300 dark:border-slate-700 bg-slate-50 dark:bg-slate-800/20 px-2.5 py-1 text-xs font-medium text-slate-600 dark:text-slate-400 cursor-not-allowed print:hidden"
        data-testid="bp6-pdf-button-loading"
      >
        로딩 중...
      </button>
    ),
  },
);

export function Buppyo6PdfDownloadButton({ forms }: { forms: Besshi6Data[] }) {
  const document = useMemo(() => <InheritanceBuppyo6PdfDocument forms={forms} />, [forms]);
  const filename = generateBuppyo6PdfFilename(forms[0]?.violationDate);

  return (
    <PDFDownloadLink
      document={document}
      fileName={filename}
      className="rounded-md border border-slate-300 dark:border-slate-700 bg-white dark:bg-gray-900 px-2.5 py-1 text-xs font-medium text-slate-700 dark:text-slate-300 no-underline transition-colors hover:bg-slate-100 dark:hover:bg-slate-800 print:hidden"
      data-testid="bp6-pdf-btn"
    >
      {({ loading, error, url }) =>
        error ? "⚠ PDF 오류" : loading || !url ? "PDF 생성 중..." : "📄 부표6 PDF"
      }
    </PDFDownloadLink>
  );
}
