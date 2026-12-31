"use client";

/**
 * DeductionBesshiPdfButtons — 부표3·별지5호·1호·2호·6호의2 통합 PDF 다운로드 (1 문서, 서식이 있는 것만 Page).
 * PDFDownloadLink dynamic(ssr:false). 화면과 동일 어댑터 결과 소비.
 */

import dynamic from "next/dynamic";
import { useMemo } from "react";
import {
  InheritanceDeductionBesshiPdf,
  generateDeductionBesshiPdfFilename,
} from "@/lib/pdf/InheritanceDeductionBesshiPdf";
import type { DeductionBesshiData } from "@/lib/pdf/InheritanceDeductionBesshiPdf";

const PDFDownloadLink = dynamic(
  () => import("@react-pdf/renderer").then((m) => m.PDFDownloadLink),
  {
    ssr: false,
    loading: () => (
      <button
        type="button"
        disabled
        className="cursor-not-allowed rounded-md border border-slate-300 dark:border-slate-700 bg-slate-50 dark:bg-slate-800/20 px-2.5 py-1 text-xs font-medium text-slate-600 dark:text-slate-400 print:hidden"
        data-testid="deduction-besshi-pdf-loading"
      >
        로딩 중...
      </button>
    ),
  },
);

type Props = DeductionBesshiData & { deathDate?: string };

export function DeductionBesshiPdfButtons({ bp3, b5, b1, b2, b6_2, deathDate }: Props) {
  const document = useMemo(
    () => <InheritanceDeductionBesshiPdf bp3={bp3} b5={b5} b1={b1} b2={b2} b6_2={b6_2} />,
    [bp3, b5, b1, b2, b6_2],
  );
  const label = `📄 별지(부표3·5호·1호${b2 ? "·2호" : ""}${b6_2 ? "·6호의2" : ""}) PDF`;
  const filename = useMemo(() => generateDeductionBesshiPdfFilename(deathDate), [deathDate]);

  return (
    <PDFDownloadLink
      document={document}
      fileName={filename}
      className="rounded-md border border-slate-300 bg-white px-2.5 py-1 text-xs font-medium text-slate-700 no-underline transition-colors hover:bg-slate-100 dark:border-slate-700 dark:bg-gray-900 dark:text-slate-300 dark:hover:bg-slate-800 print:hidden"
      data-testid="deduction-besshi-pdf-button"
    >
      {({ loading, error, url }) =>
        error ? "⚠ PDF 오류" : loading || !url ? "PDF 생성 중..." : label
      }
    </PDFDownloadLink>
  );
}
