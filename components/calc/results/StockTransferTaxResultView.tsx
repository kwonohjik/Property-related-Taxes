"use client";

/**
 * StockTransferTaxResultView — 주식 양도소득세 결과 화면 (Step 4 / ⑦ 동기화 지점)
 *
 * 결과 산식 한국어 풀어쓰기 (feedback_result_view_korean_formula):
 *   - 변수 약어·floor() 금지
 *   - 법정 용어 우선 (산출세액·과세표준·양도소득금액)
 *   - 숫자 끝 "원" 단위 표기 금지 (feedback_no_won_suffix)
 *
 * appliedRules 배지 12종 tone 매핑 (디자인 §결과):
 *   rose: §94②우선, 단기30%
 *   fuchsia: 80%하한
 *   amber: 거래정지우회, 의제취득일적용
 *   emerald: KOTC비과세 2종
 *   sky: 기타자산우선§55누진, 기본공제부동산그룹합산
 */

import type { StockTransferResult } from "@/lib/tax-engine/stock-transfer/types/stock-transfer.types";
import { LawArticleModal } from "@/components/ui/law-article-modal";
import { StockFilingFormTable } from "@/components/calc/stock-transfer/StockFilingFormTable";
import { StockFilingAnnotations } from "@/components/calc/stock-transfer/StockFilingAnnotations";
import { stockFilingAnnotationLines } from "@/components/calc/stock-transfer/stock-filing-annotations";
import type { StockAggregateMeta } from "@/components/calc/stock-transfer/StockFilingFormTableHelpers";
import { taxCategoryLabel } from "@/components/calc/stock-transfer/StockFilingFormLabels";
import { StockTaxpayerHeaderCard } from "@/components/calc/stock-transfer/StockTaxpayerHeaderCard";
import { KiwoomFetchSourceBadge } from "@/components/calc/KiwoomFetchSourceBadge";
import { useState, useMemo } from "react";
import type { ReactNode } from "react";
import { useStockFilingHeaderMeta } from "@/components/calc/results/useStockFilingHeaderMeta";
import { StockTransferPenaltySection } from "@/components/calc/results/StockTransferPenaltySection";
import { MarketSampleDetailCard } from "@/components/calc/results/MarketSampleDetailCard";
import { CapitalAdjustmentsTimelineCard } from "@/components/calc/results/CapitalAdjustmentsTimelineCard";
import { PrintSelectionPanel } from "@/components/calc/results/PrintSelectionPanel";
import { PrintSection } from "@/components/calc/results/shared/PrintSection";
import { CalculationWarningsCard } from "@/components/calc/results/shared/CalculationWarningsCard";
import {
  STOCK_TRANSFER_PRINT_SECTIONS,
  type StockTransferPrintSectionId,
} from "@/lib/print/stock-transfer-print-sections";
import { LotMatchingDetailCard } from "@/components/calc/results/LotMatchingDetailCard";
import { StockCarryoverComparisonCard } from "@/components/calc/results/StockCarryoverComparisonCard";
import { FamilyBusinessImputedComparisonCard } from "@/components/calc/results/transfer/FamilyBusinessImputedComparisonCard";
import { MajorShareholderResultCard } from "@/components/calc/results/StockMajorShareholderResultCard";
import { PreDeemedAcquisitionResultCard } from "@/components/calc/results/PreDeemedAcquisitionResultCard";
import { PreDeemedLotsResultCard } from "@/components/calc/results/PreDeemedLotsResultCard";
import { LotCapitalAdjustmentsCard } from "@/components/calc/results/LotCapitalAdjustmentsCard";
import { PostListingDetailCard } from "@/components/calc/results/PostListingDetailCard";
import { StockRelatedPartyPriceResultCard } from "@/components/calc/results/StockRelatedPartyPriceResultCard";
import { StockDeemedProfit453ResultCard } from "@/components/calc/results/StockDeemedProfit453ResultCard";
import { StockTaxedGiftResultCard } from "@/components/calc/results/StockTaxedGiftResultCard";
import { StockSplitAcquisitionResultCard } from "@/components/calc/results/StockSplitAcquisitionResultCard";
import { CaseFortyNineFormulaCard } from "@/components/calc/stock-transfer/CaseFortyNineFormulaCard";
import { SecuritiesTransactionTaxCard } from "@/components/calc/stock-transfer/SecuritiesTransactionTaxCard";
import { CrossEngine1045Notice } from "@/components/calc/shared/CrossEngine1045Notice";
import {
  deductedAcquisitionPrice,
  deductedOwnAcquisitionPrice,
  swapExcludedAcquisitionPrice,
} from "@/lib/calc/stock-swap-display";
import { Cross1045AdjustmentCard } from "@/components/calc/stock-transfer/Cross1045AdjustmentCard";
import { ToneCard } from "@/components/calc/shared/ToneCard";
import { stockValuationBasisLines } from "@/components/calc/results/shared/stock-valuation-basis-lines";
import {
  fmt,
  ResultRow,
  EstimatedValuationBreakdown,
  ProgressiveTaxBreakdown,
  RuleBadges,
  Warnings,
  UnsupportedItemsCard,
  TransferPriceFormulaCard,
  DeterminedTaxRows,
  StockAggregateResultTable,
} from "@/components/calc/results/StockTransferTaxResultViewHelpers";

interface StockTransferTaxResultViewProps {
  result: StockTransferResult;
  /**
   * 다종목 합산 요약 블록(Calculator가 만든다) — 결과뷰 **끝**의 `aggregate-summary` PrintSection 안에 그린다.
   * 종전에는 PrintSection 밖이라 출력 항목 선택과 무관하게 항상 인쇄됐다(RO2612 view-stock-22).
   */
  aggregateSummary?: ReactNode;
  shareCount: number;
  /** 신고 위반 여부 (가산세 게이트 — none이면 가산세 0) */
  filingViolation?: "none" | "under_report" | "non_report";
  /** 부정행위 여부 (가산세 라벨용 — result에 없어서 form에서 별도 전달) */
  isFraudulent?: boolean;
  /** 국제거래 여부 (부정행위와 결합 시 60% 분기) */
  isInternationalTransaction?: boolean;
  /** 양도가액 실가 입력 방식 (산식 카드용, default "per_share") */
  transferActualInputMode?: "per_share" | "total";
  /** 1주당 양도가액 (per_share 모드 산식 표시용, 원) */
  perShareTransferPrice?: number;
  /** 종목명 (TaxpayerHeaderCard + 신고서 헤더 표시용) */
  securityName?: string;
  /** 종목코드 (TaxpayerHeaderCard 표시용) */
  securityCode?: string;
  /** 증권사 (TaxpayerHeaderCard 표시용) */
  brokerage?: string;
  /** 대표 양도일 (TaxpayerHeaderCard 표시용) */
  transferDate?: string;
  /** 계좌번호 마스킹 (신고서 헤더 표시용, 디자인 §4.2) */
  accountNumberMasked?: string;
  /** F-12 키움 자동조회 출처 라벨 (마지막 자동조회 시각 ISO 8601) */
  kiwoomLastFetchedAt?: string;
  /** [GAP-2] 비상장 §165④ 평가 모드 — full 시 결과 헤더에 행-수준 계산 배지 표시 */
  unlistedValuationMode?: "simple" | "full";
  /** [사례 49] 취득시 장부분실 액면가 활성 시 결과 헤더에 배지 표시 */
  acqFaceValueOnly?: boolean;
  /**
   * 다종목 합산 결과 — 별지 제84호서식에 **종목별 열 + 합계 열**을 만든다.
   *
   * 없으면 서식이 단건(합계 열 1개)으로 렌더된다. 종목이 2건 이상인데 이걸 넘기지 않으면
   * 서식이 마지막 종목만 보여주어 **신고서가 실제 신고 내용과 달라진다**.
   */
  aggregate?: StockAggregateMeta;
}

// 분류 배지 라벨
const TAX_CATEGORY_LABEL: Record<StockTransferResult["taxCategory"], string> = {
  listed_major: "§94①3 가목 — 상장 대주주",
  listed_non_major_in_market: "§94①3 가목 2) 반대해석 — 장내 비과세",
  // legacy — 2026-08-27 통합 이후 새로 만들지 않는다(저장된 이력 표시용)
  listed_otc_non_major: "§94①3 가목2) — 상장 비대주주 증권시장 밖 양도 (구 분류)",
  listed_off_market_non_major: "§94①3 가목2) — 상장 비대주주 증권시장 밖 양도",
  unlisted_major: "§94①3 나목 — 비상장 대주주",
  unlisted_non_major: "§94①3 나목 — 비상장 소액",
  kotc_sme_mid_exempt: "§94①3 나목 단서 — K-OTC 중소·중견 비과세",
  kotc_venture_exempt: "조특법 §14①7호 — K-OTC 벤처 비과세",
  other_asset_facility_right: "§94①4 나목 — 시설물이용권(회원권)",
  other_asset_block_shareholder: "§94①4 다목 — 과점주주",
  other_asset_heavy_re: "§94①4 라목 — 부동산과다보유",
  other_asset_block_shareholder_nbl: "§94①4 다목 — 과점주주 (§104①9호 비사업용토지 과다소유법인)",
  other_asset_heavy_re_nbl: "§94①4 라목 — 부동산과다보유 (§104①9호 비사업용토지 과다소유법인)",
  out_of_scope_foreign: "§94①3 다목 — 해외주식 (별도 도메인)",
  foreign_stock: "§94①3 다목 — 해외주식 (§118② 준용 · 세율 §104①12호나목)",
  exit_tax: "국외전출세 (§118의9~§118의16)",
};

// 분류 배지 → legalBasis 매핑 (TAX_CATEGORY_LABEL은 법령명 없는 §라 별도 매핑). 13종 전수(Record 강제).
const CATEGORY_LAW_MAP: Record<StockTransferResult["taxCategory"], string> = {
  listed_major: "소득세법 §94①3 가목",
  listed_non_major_in_market: "소득세법 §94①3 가목",
  listed_otc_non_major: "소득세법 §94①3 가목",
  listed_off_market_non_major: "소득세법 §94①3 가목",
  unlisted_major: "소득세법 §94①3 나목",
  unlisted_non_major: "소득세법 §94①3 나목",
  kotc_sme_mid_exempt: "소득세법 §94①3 나목 단서",
  kotc_venture_exempt: "조세특례제한법 §14①7호",
  other_asset_facility_right: "소득세법 §94①4 나목",
  other_asset_block_shareholder: "소득세법 §94①4 다목",
  other_asset_heavy_re: "소득세법 §94①4 라목",
  // 세율 근거가 §104①9호로 갈리므로 법령근거도 그쪽을 가리킨다(분류 자체는 다목·라목 그대로).
  other_asset_block_shareholder_nbl: "소득세법 §104①9호",
  other_asset_heavy_re_nbl: "소득세법 §104①9호",
  out_of_scope_foreign: "소득세법 §94①3 다목",
  foreign_stock: "소득세법 §94①3 다목",
  exit_tax: "소득세법 §118의9",
};

export function StockTransferTaxResultView({
  result,
  shareCount,
  filingViolation,
  isFraudulent,
  isInternationalTransaction,
  transferActualInputMode = "per_share",
  perShareTransferPrice = 0,
  securityName = "",
  securityCode = "",
  brokerage = "",
  transferDate = "",
  accountNumberMasked = "",
  kiwoomLastFetchedAt,
  unlistedValuationMode = "simple",
  acqFaceValueOnly = false,
  aggregate,
  aggregateSummary,
}: StockTransferTaxResultViewProps) {
  // 증권거래세는 조정 전 거래대가 기준이다(가격 조정이 적용되면 `result.transferPrice`는 조정 «후» 값) — 카드의 «양도가액 × 세율»이 엔진 값과 맞게
  const rpSaleApplied = result.relatedPartyPriceAdjustment?.sale?.applied === true;
  const stxBasePrice = rpSaleApplied ? result.relatedPartyPriceAdjustment!.sale!.contractPrice : result.transferPrice;
  const categoryLabel = TAX_CATEGORY_LABEL[result.taxCategory] ?? result.taxCategory;
  const categoryLegalBasis = CATEGORY_LAW_MAP[result.taxCategory] ?? "";

  // §97의2① 비교 카드 대상 — 다건이면 이월과세 종목 전부, 단건이면 대표 결과 하나
  const isMultiItem = aggregate !== undefined && aggregate.items.length > 1;
  const carryoverCardItems = (isMultiItem ? aggregate.items : [result])
    .map((item, index) => ({ item, index }))
    .filter(({ item }) => item.carryoverDetail !== undefined);
  // §97의2④ 가업상속 비교 카드 대상 — 이월과세와 같은 규약(다건이면 가업 종목마다, 대표 `result`는 마지막 종목뿐이다)
  const familyBusinessCardItems = (isMultiItem ? aggregate.items : [result])
    .map((item, index) => ({ item, index }))
    .filter(({ item }) => item.familyBusinessDetail !== undefined);

  const lastItemNotice = isMultiItem ? (
    <ToneCard tone="amber">
      <p className="text-xs">
      분류 배지·산식·상세 카드는 {aggregate.items.length}번째(마지막으로 입력한) 종목({taxCategoryLabel(result.taxCategory)}) 하나의
      것입니다. 「계산 결과」 표와 신고서 합계 열은 {aggregate.items.length}종목 합산이고, 다른 종목의 금액은 신고서 종목 열에 있습니다.
      </p>
    </ToneCard>
  ) : null;

  // 신고서 양식 헤더용 양도인·과세연도 메타 (디자인 §4.2)
  // — 국외주식 결과 화면과 **같은 훅**을 쓴다. 양도인 분기(전문가 모드 의뢰인 ↔ 내 프로필)를
  //   화면마다 따로 구현하면 신고서의 양도인이 화면마다 달라진다.
  //
  // 🔑 다종목이면 종목·증권사·계좌·양도일을 싣지 않는다 — 폼 값은 마지막(편집 중) 종목 하나뿐이라
  //   합산 신고서가 그 종목의 신고서처럼 인쇄된다. 종목별 내역은 신고서 종목 열이 보인다.
  //   과세연도는 합산 신고 전체가 같은 과세기간이라 마지막 종목 양도일에서 읽어도 같다.
  const headerSecurityName = isMultiItem ? `${aggregate.items.length}종목 합산 신고 (종목별 내역은 신고서 종목 열)` : securityName;
  const filingHeaderProps = useStockFilingHeaderMeta({
    securityName: headerSecurityName,
    securityCode: isMultiItem ? "" : securityCode,
    brokerage: isMultiItem ? "" : brokerage,
    accountNumberMasked: isMultiItem ? "" : accountNumberMasked,
    transferDate,
  });
  const headerCard = (
    <StockTaxpayerHeaderCard
      securityName={headerSecurityName}
      securityCode={isMultiItem ? "" : securityCode}
      brokerage={isMultiItem ? "" : brokerage}
      transferDate={isMultiItem ? "" : transferDate}
    />
  );

  // 출력 항목 선택 (PR-F3) — 기존 printScoped("full"/"form-table") → PrintSelectionPanel 통일.
  // ⚠️ pdf 채널 0(ResultPdfDocument에 stock 섹션 부재) → onPrintPdf 미전달.
  //    "선택 항목 인쇄"(window.print → 브라우저 PDF 저장)만 노출. 설계 §2.7.
  const [selectedPrintIds, setSelectedPrintIds] = useState<Set<string>>(() => new Set());
  // 현재 결과뷰에 실제 렌더되는 leaf id
  // 증권거래세 섹션은 stx 존재 시 가용 (totalTax > 0 || warning 게이트는 렌더 조건)
  const hasAggregateSummary = aggregateSummary != null;
  const stx = result.securitiesTransactionTax;
  const hasStx = stx !== undefined && (stx.totalTax > 0 || Boolean(stx.warning));
  // §104⑤ 조정액 카드 — 렌더 게이트와 가용 목록이 **같은 술어**를 본다(비과세 단건 화면엔 카드가 없다)
  const showCross1045 = Boolean(result.cross1045Adjustment) && !(result.isExempt && !isMultiItem);
  const availablePrintIds = useMemo<Set<StockTransferPrintSectionId>>(
    () => {
      const ids: StockTransferPrintSectionId[] = [
        "taxpayer-header",
        "calculation",
        "detail-cards",
        "filing-form",
      ];
      if (hasStx) ids.push("securities-transaction-tax");
      if (showCross1045) ids.push("cross-104-5-adjustment");
      if (hasAggregateSummary) ids.push("aggregate-summary");
      return new Set(ids);
    },
    [hasStx, showCross1045, hasAggregateSummary],
  );

  // 비과세 화면 — **단건만**. 다종목에서 대표 `result`(마지막 종목)가 비과세라고 이 화면으로 가면
  // 다른 종목의 세액이 있는데도 「비과세 · 최종 납부세액 0」이 인쇄된다. 합산 신고는 아래 과세 분기가 합계를 그린다.
  if (result.isExempt && !isMultiItem) {
    const exemptReasonLabel =
      result.exemptReason === "kotc_sme_mid"
        ? "K-OTC 중소·중견 소액주주 비과세 (§94①3 나목 단서)"
        : result.exemptReason === "kotc_venture"
          ? "K-OTC 벤처기업 소액주주 비과세 (조특법 §14①7호)"
          : result.exemptReason === "non_major_in_market"
            ? "상장주식 장내거래 비대주주 비과세 (§94①3 가목 2) 반대해석)"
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
          onChange={setSelectedPrintIds}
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
                {" "}장외 거래·대주주 양도분이라면 산출세액 <strong>{fmt(result.calculatedTax)}</strong>이 그대로 부과됩니다.
              </>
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

  return (
    <div className="space-y-6">
      {/* ① 의뢰인·종목 헤더 카드 — 위 비과세 분기와 **같은 순서**다(제보). */}
      <PrintSection id="taxpayer-header" selectedIds={selectedPrintIds}>
        {headerCard}
      </PrintSection>

      {/* ② 출력 항목 선택 패널 (선택 항목만 인쇄 — 브라우저 PDF 저장) */}
      <PrintSelectionPanel
        allGroups={STOCK_TRANSFER_PRINT_SECTIONS}
        selectedIds={selectedPrintIds}
        availableIds={availablePrintIds}
        onChange={setSelectedPrintIds}
      />

      {/* ③ ── 신고서 양식 표 (32행 고정) ── */}
      <PrintSection id="filing-form" selectedIds={selectedPrintIds}>
      <StockFilingFormTable result={result} aggregate={aggregate} {...filingHeaderProps} />
      </PrintSection>

      {/* ④ ── 핵심 결과 (키움배지·분류·결과표·양도가액 산식) ── */}
      <PrintSection id="calculation" selectedIds={selectedPrintIds} className="space-y-6">
      {/* 다종목 — 분류·산식·상세 카드는 대표 종목(마지막 입력 종목) 하나의 것이다. 그 사실을 화면·인쇄물에 남긴다. */}
      {isMultiItem && lastItemNotice}
      {/* F-12 키움 자동조회 출처 라벨 */}
      <KiwoomFetchSourceBadge fetchedAt={kiwoomLastFetchedAt} />

      {/* 분류 배지 */}
      <div className="flex flex-wrap gap-2">
        {categoryLegalBasis ? (
          <LawArticleModal
            legalBasis={categoryLegalBasis}
            label={categoryLabel}
            className="px-3 py-1 rounded-full border text-sm bg-sky-100 dark:bg-sky-950/30 text-sky-700 dark:text-sky-300 border-sky-200 dark:border-sky-800 font-medium"
          />
        ) : (
          <span className="px-3 py-1 rounded-full border text-sm bg-sky-100 dark:bg-sky-950/30 text-sky-700 dark:text-sky-300 border-sky-200 dark:border-sky-800 font-medium">
            {categoryLabel}
          </span>
        )}
        <span className="px-3 py-1 rounded-full border text-sm bg-slate-100 dark:bg-slate-800 text-slate-600 dark:text-slate-400 border-slate-200 dark:border-slate-700">
          적용 조문: {result.appliedSection94}
        </span>
        {/* [GAP-2] 비상장 §165④ full 모드 — 행-수준 계산 적용 배지 */}
        {unlistedValuationMode === "full" && (
          <span className="px-3 py-1 rounded-full border text-sm bg-fuchsia-50 dark:bg-fuchsia-950/30 text-fuchsia-700 dark:text-fuchsia-300 border-fuchsia-200 dark:border-fuchsia-800">
            행-수준 계산 적용 (소득세법 시행령 §165④1호)
          </span>
        )}
        {/* [사례 49] 취득시 장부분실 액면가 배지 */}
        {acqFaceValueOnly && (
          <span
            data-testid="acq-face-value-badge"
            className="px-3 py-1 rounded-full border text-sm bg-amber-50 dark:bg-amber-950/30 text-amber-700 dark:text-amber-300 border-amber-200 dark:border-amber-800"
          >
            취득 액면가 적용 (§99①4 후단)
          </span>
        )}
      </div>

      {/*
        8항목 결과 표 — 다종목이면 **엔진 합계**로 그린다. 대표 `result`는 마지막 종목이라 그 값을 쓰면
        「총 납부세액」이 신고서 31행 합계와 다르게 인쇄된다.
      */}
      {isMultiItem ? (
        <StockAggregateResultTable aggregate={aggregate.aggregated} />
      ) : (
      <div className="rounded-xl border border-slate-200 overflow-hidden">
        <div className="bg-slate-50 dark:bg-slate-800/20 px-4 py-2 text-sm font-semibold text-slate-600 dark:text-slate-400">계산 결과</div>
        <div className="divide-y divide-slate-100">
          <ResultRow label="양도가액" value={result.transferPrice} />
          {/*
            영 §158② 기신고분 합산 내역 — 합산이 있을 때만 렌더한다(0원 행 방지).
            값은 **엔진 echo** 를 그대로 읽는다 — 총액에서 빼서 만들지 않는다
            ([[feedback_aggregate_display_rederives_engine_value]]).
          */}
          {result.priorAggregation && (
            <>
              <ResultRow
                label="　└ 기신고분 합산 (영 §158②)"
                value={result.priorAggregation.transferPrice}
              />
              <ResultRow label="　└ 당회차분" value={result.ownTransferPrice} />
            </>
          )}
          {/*
            §97②2호 단서(단건 환산) — 취득가액 행은 양도차익 계산에서 **실제로 뺀 값**만 싣는다(leaf `stock-swap-display`).
            차감하지 않은 당회차 환산취득가액은 보조 행으로 따로 적는다 — 종전에는 「환산 — 차감 제외」 라벨에
            기신고분(차감되는 값)까지 섞인 합계가 실렸다.
          */}
          <ResultRow label="취득가액" value={deductedAcquisitionPrice(result)} />
          {result.priorAggregation && (
            <>
              <ResultRow
                label="　└ 기신고분 합산 (영 §158②)"
                value={result.priorAggregation.acquisitionPrice}
              />
              <ResultRow label="　└ 당회차분" value={deductedOwnAcquisitionPrice(result)} />
            </>
          )}
          {result.swapApplied && (
            <ResultRow label="　└ 환산취득가액 (§97②2호 단서 — 차감 제외)" value={swapExcludedAcquisitionPrice(result)} />
          )}
          <ResultRow label="필요경비" value={result.expenses} />
          {result.priorAggregation && (
            <>
              <ResultRow
                label="　└ 기신고분 합산 (영 §158②)"
                value={result.priorAggregation.expenses}
              />
              <ResultRow label="　└ 당회차분" value={result.ownExpenses} />
            </>
          )}
          <ResultRow label="양도소득금액" value={result.transferIncome} highlight />
          <ResultRow label="기본공제" value={result.basicDeduction} />
          <ResultRow label="과세표준" value={result.taxBase} highlight />
          {result.clause168_2Credit ? (
            <>
              <ResultRow
                label="산출세액 (차감 전)"
                value={result.clause168_2Credit.grossCalculatedTax}
              />
              <ResultRow
                label="△ 대주주로서 납부한 세액 (영 §168②)"
                value={-result.clause168_2Credit.deducted}
              />
            </>
          ) : null}
          <ResultRow label="산출세액" value={result.calculatedTax} highlight />
          <DeterminedTaxRows
            foreignCredit={0}
            electronicFilingCredit={result.electronicFilingCredit}
            penalty={result.underReportPenalty + result.latePaymentPenalty}
            finalTax={result.finalTax}
          />
          <ResultRow label={result.localBasis ? "지방소득세 (지방세법 §103의3 세율 직접 적용)" : "지방소득세 (10%)"} value={result.localIncomeTax} />
          {result.clause168_2Credit && !result.localBasis ? (
            <p className="px-4 pb-2 text-caption text-slate-600 dark:text-slate-400">
              지방소득세는 차감 후 산출세액 기준입니다 — 개인지방소득세 신고서
              「기신고·결정·경정세액」 {fmt(result.clause168_2Credit.localDeducted)} 정산과 같은
              금액입니다(「지방세법」 §92① 표가 소득세법 §55①의 1/10).
            </p>
          ) : null}
        </div>
        <div className="bg-sky-50 px-4 py-3 border-t border-sky-200 dark:bg-sky-950/40">
          <div className="flex justify-between items-center">
            <span className="text-sm font-semibold text-sky-800 dark:text-sky-200">총 납부세액 (양도세 + 지방세)</span>
            <span className="text-base font-bold text-sky-900 dark:text-sky-200">
              {fmt(result.finalTax + result.localIncomeTax)}
            </span>
          </div>
        </div>
      </div>
      )}


      {/* 양도가액 산식 (per_share / total 분기) */}
      <TransferPriceFormulaCard
        result={result}
        shareCount={shareCount}
        transferActualInputMode={transferActualInputMode}
        perShareTransferPrice={perShareTransferPrice}
      />

      {/* 특수관계인 등과의 거래가액 조정 (소득세법 §96③ · 시행령 §163⑩) — 적용·확인 필요가 있을 때만 */}
      <StockRelatedPartyPriceResultCard result={result} />
      {/* 증여의제이익 가산 · 과세받은 증여재산가액 가산·차감 (시행령 §163⑩1호) — 입력했을 때만 */}
      <StockDeemedProfit453ResultCard result={result} />
      <StockTaxedGiftResultCard result={result} />
      {/* 분할로 취득한 주식의 1주당 취득가액 (영 §163①5호) — 입력했을 때만 */}
      <StockSplitAcquisitionResultCard result={result} />
      {/* 신고서 양식에서 뺀 항목명 괄호·안내(2026-12-18 — 신고서 양식은 항목명·금액만) */}
      <StockFilingAnnotations lines={stockFilingAnnotationLines(result, aggregate)} />
      </PrintSection>

      {/* ── 상세 분해·판정 (환산·누진·매매·자본·가산세·보유기간·로트·취득후상장·사례49·대주주) ── */}
      <PrintSection id="detail-cards" selectedIds={selectedPrintIds} className="space-y-6">
      {/* 같은 고지가 「calculation」에 있다 — 화면에는 한 번만, 인쇄는 그 항목을 고르지 않았을 때만 여기서 낸다 */}
      {isMultiItem && !selectedPrintIds.has("calculation") && <div className="hidden print:block">{lastItemNotice}</div>}
      {/* 환산 취득가 분해 (사례 48) */}
      {result.usedEstimatedAcquisition && result.valuationDetail && (
        <EstimatedValuationBreakdown result={result} />
      )}

      {/* 누진세율 분해 */}
      {result.progressiveDeduction !== undefined && result.progressiveDeduction > 0 && (
        <ProgressiveTaxBreakdown result={result} />
      )}

      {/* R-1' 매매사례가액 detail */}
      {result.marketSampleDetail && (
        <MarketSampleDetailCard
          detail={result.marketSampleDetail}
          shareCount={shareCount}
          basisLines={stockValuationBasisLines(result, { includeFloor: true })}
        />
      )}

      {/* R-2 자본조정 시계열 */}
      {result.capitalAdjustmentsDetail && (
        <CapitalAdjustmentsTimelineCard detail={result.capitalAdjustmentsDetail} />
      )}

      {/* 가산세·공제 상세 + 분기 안내 */}
      <StockTransferPenaltySection
        result={result}
        filingViolation={filingViolation}
        isFraudulent={isFraudulent}
        isInternationalTransaction={isInternationalTransaction}
      />

      {/* appliedRules 배지 */}
      <RuleBadges appliedRules={result.appliedRules} />

      {/* 보유기간 */}
      <div className="rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50/60 dark:bg-slate-800/20 px-4 py-3 text-sm text-slate-600 dark:text-slate-400">
        <span>보유기간: </span>
        <strong>
          {Math.floor(result.holdingPeriodMonths / 12)}년{" "}
          {result.holdingPeriodMonths % 12}개월 ({result.holdingPeriodDays}일)
        </strong>
        {result.isShortTermHolding && (
          <span className="ml-2 px-1.5 py-0.5 rounded bg-rose-100 text-rose-700 text-xs">단기보유</span>
        )}
        {result.lotMatchingDetail && (
          <p className="text-xs text-slate-600 dark:text-slate-400 mt-1">
            ※ 분할 매수 시 매수분별 보유기간 상세는 아래 로트별 매칭 카드 참조
          </p>
        )}
      </div>

      {/*
        §97의2① 이월과세 적용/미적용 비교 (carryover_gift 종목 또는 이월과세 lot 보유 시).
        🔑 다건이면 **이월과세 종목마다 모두** 그린다(계획서 Q-8) — 대표 `result`는 마지막 종목이라
        그 종목만 카드를 그리면 이월과세 종목이 마지막이 아닐 때 카드가 통째로 사라진다.
        국외 종목은 variant="foreign"(「세율 보유기간」 문장 없음 · 원화 환산 취득가액 행).
      */}
      {carryoverCardItems.map(({ item, index }) => (
        <StockCarryoverComparisonCard
          key={index}
          detail={item.carryoverDetail!}
          comparisonPerformed={item.carryoverDetail!.comparisonPerformed}
          variant={item.taxCategory === "foreign_stock" ? "foreign" : "domestic"}
          foreignCarryover={item.foreignDetail?.carryover}
          itemLabel={isMultiItem ? `종목 ${index + 1} (${taxCategoryLabel(item.taxCategory)})` : undefined}
        />
      ))}

      {/* §97의2④ 가업상속공제 주식 — 의제 취득가액 · §18의2⑩ 비교(이 양도세에서 빼지 않는다) */}
      {familyBusinessCardItems.map(({ item, index }, cardIndex) => (
        <FamilyBusinessImputedComparisonCard
          key={index}
          detail={item.familyBusinessDetail!}
          itemLabel={isMultiItem ? `종목 ${index + 1} (${taxCategoryLabel(item.taxCategory)})` : undefined}
          filingItemCount={isMultiItem ? aggregate.items.length : undefined}
          showPostMgmtLink={cardIndex === 0}
        />
      ))}

      {/* 의제취득일 전 매수 — 영 §176의2④ 「많은 것」 비교 (Z-1) */}
      {result.preDeemedAcquisitionDetail && (
        <PreDeemedAcquisitionResultCard detail={result.preDeemedAcquisitionDetail} />
      )}

      {/* 분할·다건 lot — 의제취득일 전 매수 건별 ②·① 비교 (영 §176의2④) */}
      {result.preDeemedLotsDetail && (
        <PreDeemedLotsResultCard
          detail={result.preDeemedLotsDetail}
          matched={result.lotMatchingDetail?.matched}
        />
      )}

      {/* 분할 매수·분할 양도 매칭 상세 (split 모드만) */}
      {result.lotMatchingDetail && (
        <LotMatchingDetailCard
          detail={result.lotMatchingDetail}
          swapRemovedAcquisition={result.preDeemedLotsDetail?.clause1?.settlement?.swapRemovedAcquisition}
        />
      )}

      {/* [A-2] lot별 자본조정 희석 상세 (split/다건 + capitalAdjustments) */}
      {result.lotCapitalAdjustmentsDetail && (
        <LotCapitalAdjustmentsCard detail={result.lotCapitalAdjustmentsDetail} />
      )}

      {/* 취득 후 상장 환산 상세 — Phase H ⑦ + P2 G-03 분리 */}
      <PostListingDetailCard result={result} />

      {/* [사례 49] 산식 풀어쓰기 카드 — valuationDetail.method === "acq_face_value_only" 시 노출
       *  [GAP-D] valuationDetail에 부가 필드 직접 노출되어 역산 불필요 */}
      {acqFaceValueOnly && result.valuationDetail?.method === "acq_face_value_only" && (
        <CaseFortyNineFormulaCard
          transferPrice={result.ownTransferPrice ?? result.transferPrice}
          acqFaceValuePerShare={result.valuationDetail.acqFaceValuePerShare ?? 0}
          shareCount={shareCount}
          niPerShare={result.valuationDetail.niPerShare ?? 0}
          naPerShare={result.valuationDetail.naPerShare ?? 0}
          isHeavyRE={result.valuationDetail.isHeavyRE === true}
          isMaxModel={result.valuationDetail.section165_4Model === "max"}
          isNetAssetOnly={Boolean(result.valuationDetail.netAssetOnlyReason)}
          netAssetOnlyReason={result.valuationDetail.netAssetOnlyReason}
          weighted={result.valuationDetail.weightedAvgPerShare ?? 0}
          transferStdPriceAfterFloor={result.valuationDetail.finalPerShareValue}
          floor80Applied={result.valuationDetail.netAssetFloorApplied}
          acquisitionStdPriceTotal={result.valuationDetail.acquisitionStdPriceTotal ?? 0}
          acquisitionPrice={result.ownAcquisitionPrice ?? result.acquisitionPrice}
          estimatedDeduction={result.estimatedDeduction ?? 0}
          swapApplied={result.swapApplied === true}
          directExpenses={result.expenses}
        />
      )}

      {/* 대주주 판정 카드 (상장 3시장만 — 비상장·기타자산 자동 미렌더) */}
      <MajorShareholderResultCard result={result} />

      {/* 현재 미지원 항목 고지 — 상세 분해 leaf 안에 둔다(밖이면 출력 항목 선택과 무관하게 항상 인쇄된다) */}
      <UnsupportedItemsCard />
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

      {/* §104⑤ 8호·9호 의제 조정액 — 부동산 8호 과세표준이 입력된 9호 종목에서만 (C-2 / 2-3′).
          「산출세액에 포함되지 않은 차이」 고지라 출력 항목으로 고를 수 있게 자기 leaf로 감싼다(RO2612 view-stock-24). */}
      {showCross1045 && result.cross1045Adjustment && (
        <PrintSection id="cross-104-5-adjustment" selectedIds={selectedPrintIds}>
          <Cross1045AdjustmentCard detail={result.cross1045Adjustment} />
        </PrintSection>
      )}

      {/* §104⑤ 크로스 엔진 고지 — 기타자산(§94①4호)일 때만 (계획서 C-1).
          조정액 카드가 뜨면 그쪽이 더 구체적이므로 일반 고지는 접는다. */}
      {result.basicDeductionGroup === "real_estate_and_other_asset" &&
        !result.cross1045Adjustment && <CrossEngine1045Notice from="other_asset" />}

      {/* 경고·개정 미반영 고지 (항상 인쇄) — 다종목이면 합산 결과의 것(대표 `result`는 마지막 종목뿐이다) */}
      <CalculationWarningsCard lawChangeNotices={isMultiItem ? aggregate.aggregated.lawChangeNotices : result.lawChangeNotices} />
      <Warnings warnings={result.warnings} />

      {/* 다종목 합산 요약 — 결과뷰 뒤(신고서가 먼저, SO-1). 출력 항목 선택을 따른다(view-stock-22). */}
      {hasAggregateSummary && (
        <PrintSection id="aggregate-summary" selectedIds={selectedPrintIds} className="mt-8">
          {aggregateSummary}
        </PrintSection>
      )}
    </div>
  );
}

// 서브 컴포넌트는 StockTransferTaxResultViewHelpers.tsx 로 분리됨 (800줄 정책)
