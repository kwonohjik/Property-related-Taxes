"use client";

/**
 * CollateralPdfDownloadButton — 납세담보제공서 PDF 다운로드 (A4 세로). PDFDownloadLink dynamic(ssr:false).
 * 데이터는 화면과 동일 buildCollateralFormData 결과.
 */

import dynamic from "next/dynamic";
import { useMemo } from "react";
import type { CollateralFormData } from "@/lib/calc/collateral-form-data";
import {
  InheritanceCollateralPdfDocument,
  generateCollateralPdfFilename,
} from "@/lib/pdf/InheritanceCollateralPdfDocument";

const PDFDownloadLink = dynamic(
  () => import("@react-pdf/renderer").then((m) => m.PDFDownloadLink),
  {
    ssr: false,
    loading: () => (
      <button
        type="button"
        disabled
        className="rounded-md border border-slate-300 dark:border-slate-700 bg-slate-50 dark:bg-slate-800/20 px-2.5 py-1 text-xs font-medium text-slate-600 dark:text-slate-400 cursor-not-allowed print:hidden"
        data-testid="cf-pdf-button-loading"
      >
        로딩 중...
      </button>
    ),
  },
);

export function CollateralPdfDownloadButton({
  data,
  deathDate,
}: {
  data: CollateralFormData;
  deathDate?: string;
}) {
  const document = useMemo(
    () => <InheritanceCollateralPdfDocument data={data} />,
    [data],
  );
  const filename = useMemo(
    () => generateCollateralPdfFilename(deathDate),
    [deathDate],
  );

  return (
    <PDFDownloadLink
      document={document}
      fileName={filename}
      className="rounded-md border border-slate-300 dark:border-slate-700 bg-white dark:bg-gray-900 px-2.5 py-1 text-xs font-medium text-slate-700 dark:text-slate-300 no-underline transition-colors hover:bg-slate-100 dark:hover:bg-slate-800 print:hidden"
      data-testid="cf-pdf-btn"
    >
      {({ loading, error, url }) =>
        error ? "⚠ PDF 오류" : loading || !url ? "PDF 생성 중..." : "📄 담보제공서 PDF"
      }
    </PDFDownloadLink>
  );
}
