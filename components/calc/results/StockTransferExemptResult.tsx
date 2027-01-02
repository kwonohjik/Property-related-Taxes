"use client";

/**
 * StockTransferExemptResult — 주식 양도소득세 비과세 **단건** 결과 화면 (K-OTC · 장내 비대주주)
 *
 * `StockTransferTaxResultView`에서 분리(800줄 정책). 출력 선택 상태는 부모가 갖고 여기서는 그리기만 한다.
 */
import type { ReactNode } from "react";
import type { StockTransferResult } from "@/lib/tax-engine/stock-transfer/types/stock-transfer.types";
import type { StockAggregateMeta } from "@/components/calc/stock-transfer/StockFilingFormTableHelpers";
import type { useStockFilingHeaderMeta } from "@/components/calc/results/useStockFilingHeaderMeta";
import { LawArticleModal } from "@/components/ui/law-article-modal";
import { StockFilingFormTable } from "@/components/calc/stock-transfer/StockFilingFormTable";
import { StockFilingAnnotations } from "@/components/calc/stock-transfer/StockFilingAnnotations";
import { stockFilingAnnotationLines } from "@/components/calc/stock-transfer/stock-filing-annotations";
import { CapitalAdjustmentsTimelineCard } from "@/components/calc/results/CapitalAdjustmentsTimelineCard";
import { PrintSelectionPanel } from "@/components/calc/results/PrintSelectionPanel";
import { PrintSection } from "@/components/calc/results/shared/PrintSection";
import { CalculationWarningsCard } from "@/components/calc/results/shared/CalculationWarningsCard";
import { STOCK_TRANSFER_PRINT_SECTIONS } from "@/lib/print/stock-transfer-print-sections";
import type { StockTransferPrintSectionId } from "@/lib/print/stock-transfer-print-sections";
import { MajorShareholderResultCard } from "@/components/calc/results/StockMajorShareholderResultCard";
import { LotCapitalAdjustmentsCard } from "@/components/calc/results/LotCapitalAdjustmentsCard";
import { PostListingDetailCard } from "@/components/calc/results/PostListingDetailCard";
import { StockRelatedPartyPriceResultCard } from "@/components/calc/results/StockRelatedPartyPriceResultCard";
import { SecuritiesTransactionTaxCard } from "@/components/calc/stock-transfer/SecuritiesTransactionTaxCard";
import { deductedAcquisitionPrice } from "@/lib/calc/stock-swap-display";
import { swapExcludedAcquisitionPrice } from "@/lib/calc/stock-swap-display";
import { fmt } from "@/components/calc/results/StockTransferTaxResultViewHelpers";
import { ResultRow } from "@/components/calc/results/StockTransferTaxResultViewHelpers";
import { RuleBadges } from "@/components/calc/results/StockTransferTaxResultViewHelpers";
import { TransferPriceFormulaCard } from "@/components/calc/results/StockTransferTaxResultViewHelpers";
import { Warnings } from "@/components/calc/results/StockTransferTaxResultViewHelpers";

interface StockTransferExemptResultProps {
  result: StockTransferResult;
  aggregate?: StockAggregateMeta;
  headerCard: ReactNode;
  filingHeaderProps: ReturnType<typeof useStockFilingHeaderMeta>;
  categoryLabel: string;
  categoryLegalBasis: string;
  shareCount: number;
  transferActualInputMode: "per_share" | "total";
  perShareTransferPrice: number;
  /** 증권거래세 카드 게이트·과세 기준 양도가액(가격 조정 전 거래대가) */
  hasStx: boolean;
  stxBasePrice: number;
  selectedPrintIds: Set<string>;
  availablePrintIds: Set<StockTransferPrintSectionId>;
  onChangeSelected: (ids: Set<string>) => void;
}

export function StockTransferExemptResult({
  result,
  aggregate,
  headerCard,
  filingHeaderProps,
  categoryLabel,
  categoryLegalBasis,
  shareCount,
  transferActualInputMode,
  perShareTransferPrice,
  hasStx,
  stxBasePrice,
  selectedPrintIds,
  availablePrintIds,
  onChangeSelected,
}: StockTransferExemptResultProps) {
  const stx = result.securitiesTransactionTax;
  const exemptReasonLabel =
    result.exemptReason === "kotc_sme_mid"
      ? "K-OTC 중소·중견 소액주주 비과세 (§94①3 나목 단서)"
      : result.exemptReason === "kotc_venture"
        ? "K-OTC 벤처기업 소액주주 비과세 (조특법 §14①7호)"
        : result.exemptReason === "non_major_in_market"
          ? "상장주식 장내거래 비대주주 비과세 (§94①3 가목 2) 반대해석)"
          : result.exemptReason === "share_exchange"
            ? "주식의 포괄적 교환·이전 과세 제외 (§94①3 가목 2) 단서)"
            : "비과세";

  return (
    <div className="space-y-6">
      {/*
        화면 순서는 ① 의뢰인 카드 → ② 출력 항목 선택 → ③ 신고서 양식 → ④ 나머지 명세서다(제보).
        ⚠️ 카드는 종전에 `calculation` **안**에 있었다 — 그대로 두면 계산 내역 전체가 패널보다
           앞으로 나오므로 떼어내 자기 leaf(`taxpayer-header`)를 줬다.
      */}
      <PrintSection id="taxpayer-header" selectedIds={selectedPrintIds}>
        {headerCard}
      </PrintSection>

      {/* ② 출력 항목 선택 패널 (선택 항목만 인쇄 — 브라우저 PDF 저장) */}
      <PrintSelectionPanel
        allGroups={STOCK_TRANSFER_PRINT_SECTIONS}
        selectedIds={selectedPrintIds}
        availableIds={availablePrintIds}
        onChange={onChangeSelected}
      />

      {/* ③ 신고서 양식 표 (32행 고정 — 비과세 시에도 렌더) */}
      <PrintSection id="filing-form" selectedIds={selectedPrintIds}>
      <StockFilingFormTable result={result} aggregate={aggregate} {...filingHeaderProps} />
      </PrintSection>

      {/* ④ ── 핵심 결과 (분류·산식·비과세 안내·정보용표) ── */}
      <PrintSection id="calculation" selectedIds={selectedPrintIds} className="space-y-6">
      {/* 분류 배지 */}
      <div className="flex flex-wrap gap-2">
        {categoryLegalBasis ? (
          <LawArticleModal
            legalBasis={categoryLegalBasis}
            label={categoryLabel}
            className="px-3 py-1 rounded-full border text-sm bg-emerald-100 dark:bg-emerald-950/30 text-emerald-700 dark:text-emerald-300 border-emerald-200 dark:border-emerald-800 font-medium"
          />
        ) : (
          <span className="px-3 py-1 rounded-full border text-sm bg-emerald-100 dark:bg-emerald-950/30 text-emerald-700 dark:text-emerald-300 border-emerald-200 dark:border-emerald-800 font-medium">
            {categoryLabel}
          </span>
        )}
      </div>

      {/* 양도가액 산식 (per_share / total 분기) */}
      <TransferPriceFormulaCard
        result={result}
        shareCount={shareCount}
        transferActualInputMode={transferActualInputMode}
        perShareTransferPrice={perShareTransferPrice}
      />

      {/* 특수관계인 등과의 거래가액 조정 (소득세법 §96③ · 시행령 §163⑩) — 적용·확인 필요가 있을 때만 */}
      <StockRelatedPartyPriceResultCard result={result} />

      {/* 비과세 안내 카드 */}
      <div className="rounded-xl border-2 border-emerald-300 bg-emerald-50 px-6 py-5 dark:bg-emerald-950/40">
        <p className="text-lg font-semibold text-emerald-800 dark:text-emerald-200">비과세 (양도소득세 없음)</p>
        <p className="text-sm text-emerald-700 mt-2 dark:text-emerald-300">{exemptReasonLabel}</p>
        <div className="mt-4 grid grid-cols-2 gap-3 text-sm">
          <div>
            <span className="text-emerald-700 dark:text-emerald-400">양도가액</span>
            <p className="font-semibold text-emerald-900 dark:text-emerald-200">{fmt(result.transferPrice)}</p>
          </div>
          <div>
            <span className="text-emerald-700 dark:text-emerald-400">최종 납부세액</span>
            <p className="font-semibold text-emerald-900 dark:text-emerald-200">0</p>
          </div>
        </div>
      </div>

      {/* 정보용 전체 계산 결과 표 — 사용자가 입력한 데이터로 산출세액까지 모두 산정 */}
      <div className="rounded-xl border border-emerald-200 overflow-hidden">
        <div className="bg-emerald-50 dark:bg-emerald-950/30 px-4 py-2 text-sm font-semibold text-emerald-700 dark:text-emerald-300">
          정보용 계산 결과 (비과세 적용 전 산식) — 입력 데이터 기반
        </div>
        <div className="divide-y divide-emerald-100">
          <ResultRow label="양도가액" value={result.transferPrice} />
          <ResultRow label="취득가액" value={deductedAcquisitionPrice(result)} />
          {result.swapApplied && (
            <ResultRow label="　└ 환산취득가액 (§97②2호 단서 — 차감 제외)" value={swapExcludedAcquisitionPrice(result)} />
          )}
          <ResultRow label="필요경비" value={result.expenses} />
          <ResultRow label="양도소득금액" value={result.transferIncome} highlight />
          <ResultRow label="기본공제" value={result.basicDeduction} />
          <ResultRow label="과세표준" value={result.taxBase} highlight />
          <ResultRow label="산출세액 (가상)" value={result.calculatedTax} highlight />
          {/* 지방소득세는 비과세 결과에서 0으로 확정돼 가상값이 없다 — 「비과세 미적용」이라 적으면 0이 거짓 값이 된다 */}
          <ResultRow label="지방소득세 — 비과세로 부과되지 않음" value={result.localIncomeTax} />
        </div>
        {/* 고지 근거는 비과세 사유별이다 — 위 배지(exemptReasonLabel)와 같은 축 */}
        <div className="bg-emerald-100 dark:bg-emerald-950/30 px-4 py-3 text-xs text-emerald-800 dark:text-emerald-200">
          {result.exemptReason === "non_major_in_market" ? (
            <>
              ※ §94①3 가목 2) 반대해석(비대주주의 장내 양도는 과세대상 아님)에 따라 위 산출세액은 면제 — 최종 납부세액 <strong>0</strong>.
              {result.calculatedTax > 0 && (
                <> 증권시장 밖에서 양도한 비대주주라면 산출세액 <strong>{fmt(result.calculatedTax)}</strong>이 부과됩니다.</>
              )}
            </>
          ) : result.exemptReason === "share_exchange" ? (
            <>※ {exemptReasonLabel} — 과세대상이 아니어서 부과되지 않습니다. 최종 납부세액 <strong>0</strong>.</>
          ) : (
            <>※ {exemptReasonLabel}에 따라 위 산출세액은 부과되지 않습니다 — 최종 납부세액 <strong>0</strong>.</>
          )}
        </div>
      </div>
      <StockFilingAnnotations lines={stockFilingAnnotationLines(result, aggregate)} />
      </PrintSection>

      {/* ── 상세 분해·판정 (대주주·취득후상장) ── */}
      <PrintSection id="detail-cards" selectedIds={selectedPrintIds} className="space-y-6">
      {/* 대주주 판정 카드 (상장 3시장만 — 비상장·기타자산 자동 미렌더) */}
      <MajorShareholderResultCard result={result} />

      {/* 취득 후 상장 환산 산식 카드 (정보용 — postListingDetail 있을 때) */}
      <PostListingDetailCard result={result} />

      {/* 자본조정 — 비과세여도 정보용 취득가액·주식수에 반영된다 */}
      {result.capitalAdjustmentsDetail && <CapitalAdjustmentsTimelineCard detail={result.capitalAdjustmentsDetail} />}
      {result.lotCapitalAdjustmentsDetail && <LotCapitalAdjustmentsCard detail={result.lotCapitalAdjustmentsDetail} />}
      </PrintSection>

      {/* ── 증권거래세 (정보용) — 양도소득세와 별도 납부 ── */}
      {hasStx && stx && (
        <PrintSection id="securities-transaction-tax" selectedIds={selectedPrintIds}>
          <SecuritiesTransactionTaxCard
            variant="result"
            stx={stx}
            transferPrice={stxBasePrice}
          />
        </PrintSection>
      )}

      {/* appliedRules 배지 (항상 인쇄) */}
      <RuleBadges appliedRules={result.appliedRules} />

      {/* 경고·개정 미반영 고지 (항상 인쇄) */}
      <CalculationWarningsCard lawChangeNotices={result.lawChangeNotices} />
      <Warnings warnings={result.warnings} />
    </div>
  );
}
