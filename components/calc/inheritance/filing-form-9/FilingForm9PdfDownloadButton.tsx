"use client";

/**
 * FilingForm9PdfDownloadButton — 별지 제9호서식(앞쪽) PDF 다운로드.
 *
 * 기존 결과 화면 상단 `window.print()`(전체 인쇄)와 별개 — 양식 1장만 react-pdf로 출력.
 * `PDFDownloadLink` dynamic import(ssr:false). 데이터는 화면과 동일 `buildFilingForm9Data`.
 *
 * Design: docs/02-design/features/inheritance-filing-form-9-replica.ui.design.md §6
 */

import dynamic from "next/dynamic";
import { useMemo } from "react";
import type {
  Heir,
  InheritanceTaxResult,
} from "@/lib/tax-engine/types/inheritance-gift.types";
import { buildFilingForm9Data } from "@/lib/calc/filing-form-9-data";
import type { AddressValue } from "@/components/ui/address-search";
import {
  InheritanceFilingForm9PdfDocument,
  generateFilingForm9PdfFilename,
} from "@/lib/pdf/InheritanceFilingForm9PdfDocument";

const PDFDownloadLink = dynamic(
  () => import("@react-pdf/renderer").then((m) => m.PDFDownloadLink),
  {
    ssr: false,
    loading: () => (
      <button
        type="button"
        disabled
        className="rounded-md border border-slate-300 dark:border-slate-700 bg-slate-50 dark:bg-slate-800/20 px-2.5 py-1 text-xs font-medium text-slate-600 dark:text-slate-400 cursor-not-allowed print:hidden"
        data-testid="ff9-pdf-button-loading"
      >
        로딩 중...
      </button>
    ),
  },
);

interface Props {
  result: InheritanceTaxResult;
  heirs: Heir[];
  deathDate?: string;
  decedentName?: string;
  decedentResidentNumber?: string;
  /**
   * ㊹ 분납액 · ㊸ 물납액 (IG-052).
   *
   * 종전에는 Props에 이 둘이 «아예 없어» 부모가 값을 넘겨줄 수도 없었고(명시 prop 매핑 strip),
   * 같은 어댑터를 5인자로만 불러 화면 별지9호에는 금액이 찍히는데 PDF에는 대시로 비어 나갔다.
   * 제출용 서식 두 벌이 서로 다른 납부방법을 말하게 된다 — 「단일 어댑터로 dual-truth를
   * 막는다」는 이 모듈의 전제가 깨진 지점이다.
   */
  splitPaymentAmount?: number;
  /** ㊹ 신고서 항목 주석 */
  splitPaymentNote?: string;
  paymentInKindAmount?: number;
  /** ㊸ 신고서 항목 주석 (비상장주식 한도) */
  paymentInKindNote?: string;
  /** ㊷ 연부연납 신청세액 */
  installmentFilingAmount?: number;
  /** ⑪ 피상속인 주소 — PDF도 화면과 같은 식별정보 전체를 싣는다(RO2612 pdf-besshi-inheritance-10) */
  decedentAddress?: AddressValue;
}

export function FilingForm9PdfDownloadButton({
  result,
  heirs,
  deathDate,
  decedentName,
  decedentResidentNumber,
  splitPaymentAmount,
  splitPaymentNote,
  paymentInKindAmount,
  paymentInKindNote,
  decedentAddress,
  installmentFilingAmount,
}: Props) {
  const data = useMemo(
    () =>
      buildFilingForm9Data(
        result,
        heirs,
        deathDate,
        decedentName,
        decedentResidentNumber,
        splitPaymentAmount,
        paymentInKindAmount,
        decedentAddress,
        paymentInKindNote,
        installmentFilingAmount,
        splitPaymentNote,
      ),
    [
      result,
      heirs,
      deathDate,
      decedentName,
      decedentResidentNumber,
      splitPaymentAmount,
      paymentInKindAmount,
      decedentAddress,
      paymentInKindNote,
      installmentFilingAmount,
      splitPaymentNote,
    ],
  );
  const document = useMemo(
    () => <InheritanceFilingForm9PdfDocument data={data} />,
    [data],
  );
  const filename = useMemo(
    () => generateFilingForm9PdfFilename(deathDate),
    [deathDate],
  );

  return (
    <PDFDownloadLink
      document={document}
      fileName={filename}
      className="rounded-md border border-slate-300 bg-white px-2.5 py-1 text-xs font-medium text-slate-700 no-underline transition-colors hover:bg-slate-100 dark:border-slate-700 dark:bg-gray-900 dark:text-slate-300 dark:hover:bg-slate-800 print:hidden"
      data-testid="ff9-pdf-button"
    >
      {({ loading, error, url }) =>
        error ? "⚠ PDF 오류" : loading || !url ? "PDF 생성 중..." : "📄 별지9호 PDF"
      }
    </PDFDownloadLink>
  );
}
