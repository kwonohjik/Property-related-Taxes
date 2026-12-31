"use client";

/**
 * Besshi6PdfDownloadButton — 별지 제6호서식 PDF 다운로드 (A4 세로). PDFDownloadLink dynamic(ssr:false).
 * 데이터는 화면과 동일 buildInheritanceBesshi6Data 결과.
 */

import dynamic from "next/dynamic";
import { useMemo } from "react";
import type { Besshi6CasualtyData } from "@/lib/calc/besshi-6-casualty-data";
import {
  Besshi6CasualtyDocument,
  generateBesshi6CasualtyPdfFilename,
} from "@/lib/pdf/Besshi6CasualtyLossPdfDocument";

const PDFDownloadLink = dynamic(
  () => import("@react-pdf/renderer").then((m) => m.PDFDownloadLink),
  {
    ssr: false,
    loading: () => (
      <button
        type="button"
        disabled
        className="rounded-md border border-slate-300 dark:border-slate-700 bg-slate-50 dark:bg-slate-800/20 px-2.5 py-1 text-xs font-medium text-slate-600 dark:text-slate-400 cursor-not-allowed print:hidden"
        data-testid="b6c-pdf-button-loading"
      >
        로딩 중...
      </button>
    ),
  },
);

interface Props {
  data: Besshi6CasualtyData;
  baseDate?: string;
  /** 동시증여 건 표시 — PDF 지면과 파일명에 싣는다 */
  caseLabel?: string;
  testId?: string;
}

export function Besshi6PdfDownloadButton({ data, baseDate, caseLabel, testId = "b6c-pdf-btn" }: Props) {
  const document = useMemo(() => <Besshi6CasualtyDocument data={data} caseLabel={caseLabel} />, [data, caseLabel]);
  const filename = useMemo(() => generateBesshi6CasualtyPdfFilename(baseDate, caseLabel), [baseDate, caseLabel]);

  return (
    <PDFDownloadLink
      document={document}
      fileName={filename}
      className="rounded-md border border-slate-300 dark:border-slate-700 bg-white dark:bg-gray-900 px-2.5 py-1 text-xs font-medium text-slate-700 dark:text-slate-300 no-underline transition-colors hover:bg-slate-100 dark:hover:bg-slate-800 print:hidden"
      data-testid={testId}
    >
      {({ loading, error, url }) =>
        error ? "⚠ PDF 오류" : loading || !url ? "PDF 생성 중..." : "📄 별지6호 PDF"
      }
    </PDFDownloadLink>
  );
}
