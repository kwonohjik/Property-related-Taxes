"use client";

/**
 * 정산 신고 별지 제10호의4서식 PDF 다운로드 — 사업기회 결과 화면(정산)의 서식 카드 머리에 둔다.
 * 화면 서식(`BoBesshiDeemedSection`)과 같은 echo·같은 파생을 PDF가 소비한다(`BoBesshiSettlementPdfDocument`) — 다시 계산하지 않는다.
 * `PDFDownloadLink`는 dynamic import(ssr:false) — 별지9호 PDF 버튼(`FilingForm9PdfDownloadButton`)과 같은 방식.
 */

import dynamic from "next/dynamic";
import { useMemo } from "react";
import type { DeemedGiftResult } from "@/lib/tax-engine/gift-deemed/types";
import type { BusinessOpportunityIdentity } from "@/lib/tax-engine/gift-deemed/business-opportunity-identity";
import { BoBesshiSettlementPdfDocument, boSettlementPdfFilename } from "@/lib/pdf/GiftBusinessOpportunityBesshiPdf";

type Detail = NonNullable<DeemedGiftResult["businessOpportunityDetail"]>;

const BTN =
  "rounded-md border border-slate-300 bg-white px-2.5 py-1 text-xs font-medium text-slate-700 no-underline transition-colors hover:bg-slate-100 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-300 dark:hover:bg-slate-800 print:hidden";

const PDFDownloadLink = dynamic(() => import("@react-pdf/renderer").then((m) => m.PDFDownloadLink), {
  ssr: false,
  loading: () => (
    <button type="button" disabled className={`${BTN} cursor-not-allowed opacity-60`} data-testid="bo104-pdf-loading">
      로딩 중...
    </button>
  ),
});

export function BoSettlementPdfButton({ detail, identity }: { detail: Detail; identity?: BusinessOpportunityIdentity }) {
  const document = useMemo(() => <BoBesshiSettlementPdfDocument detail={detail} identity={identity} />, [detail, identity]);
  return (
    <PDFDownloadLink document={document} fileName={boSettlementPdfFilename(detail)} className={BTN} data-testid="bo104-pdf-button">
      {/* react-pdf 첫 렌더는 loading=false·url=null이다 — 주소가 생기기 전에 눌러도 아무 일이 없으니 「생성 중」으로 둔다 */}
      {({ loading, error, url }) => (error ? "⚠ PDF 오류" : loading || !url ? "PDF 생성 중..." : "📄 정산 신고서 PDF")}
    </PDFDownloadLink>
  );
}
