"use client";

/**
 * GiftTaxResultView — 증여세 계산 결과 화면 (#37)
 */

import { useEffect, useMemo, useState } from "react";
import { expandToggleClass, expandToggleLabel } from "@/components/calc/results/shared/ExpandToggleButton";
import { NavButton, CtaButton } from "@/components/calc/shared/WizardNav";
import { RestartFromScratchButton } from "@/components/calc/shared/RestartFromScratchButton";
import { isAnsweredDifferentDonor } from "@/lib/tax-engine/gift-prior-aggregation";
import { needsSameDonorAnswer } from "@/lib/tax-engine/gift-prior-aggregation";
import type { GiftTaxResult, EstateItem, PriorGift } from "@/lib/tax-engine/types/inheritance-gift.types";
import type { GiftDonorRelation } from "@/lib/tax-engine/types/inheritance-gift.types";
import type { TransferTaxResult } from "@/lib/tax-engine/types/transfer.types";
import type { StockTransferResult } from "@/lib/tax-engine/stock-transfer/types/stock-transfer.types";
import { BurdenedTransferTaxResultCard } from "@/components/calc/results/BurdenedTransferTaxResultCard";
import { giftBurdenedNotOneHouseholdNotice } from "@/lib/calc/gift-burdened-household-notice";
import { BurdenedStockTransferTaxResultCard } from "@/components/calc/results/BurdenedStockTransferTaxResultCard";
import { BurdenedGiftComparisonCard } from "@/components/calc/results/BurdenedGiftComparisonCard";
import { GiftSimultaneousResultSections } from "@/components/calc/results/GiftSimultaneousResultSections";
import { GIFT_DONOR_LABELS } from "@/components/calc/prior-gift/meta";
import { formatKRW } from "@/components/calc/inputs/CurrencyInput";
import { DisclaimerBanner } from "@/components/calc/shared/DisclaimerBanner";
import { FilingPenaltyDetailCard } from "@/components/calc/results/shared/FilingPenaltyDetailCard";
import { LatePaymentPenaltyDetailCard } from "@/components/calc/results/shared/LatePaymentPenaltyDetailCard";
import { LoginPromptBanner } from "@/components/calc/shared/LoginPromptBanner";
import { TaxCreditBreakdownCard } from "@/components/calc/TaxCreditBreakdownCard";
import { GenerationSkipSurchargeBreakdownCard } from "@/components/calc/results/GenerationSkipSurchargeBreakdownCard";
import { GiftTaxFilingFormTable } from "@/components/calc/results/GiftTaxFilingFormTable";
import { GiftTaxValuationFormTable } from "@/components/calc/results/GiftTaxValuationFormTable";
import { GiftValuationBasisCard } from "@/components/calc/results/GiftValuationBasisCard";
import { UnlistedStockBesshiResultSection } from "@/components/calc/results/UnlistedStockBesshiResultSection";
import { UnlistedStockSimpleValuationSection } from "@/components/calc/results/UnlistedStockSimpleValuationSection";
import { resolveActiveUnlistedValuation } from "@/lib/calc/unlisted-valuation-mode";
import { ListedStockBesshiResultSection } from "@/components/calc/results/ListedStockBesshiResultSection";
import { HorizontalScrollContainer } from "@/components/calc/shared/HorizontalScrollContainer";
import {
  LawBadge,
  AggregationExcludedCard,
} from "@/components/calc/results/GiftTaxResultViewHelpers";
import { SplitPaymentCard } from "@/components/calc/results/installment/SplitPaymentCard";
import { InstallmentScheduleCard } from "@/components/calc/results/installment/InstallmentScheduleCard";
import { CURRENT_SURCHARGE_RATE } from "@/lib/tax-engine/data/installment-surcharge-rates";
import { ListingSettlementAggregationNotice } from "@/components/calc/results/ListingSettlementAggregationNotice";
import { hasListingGainTransferredItem } from "@/components/calc/results/ListingSettlementAggregationNotice";
import { parseAmount } from "@/components/calc/inputs/CurrencyInput";
import { resolveGiftFilingDueDates } from "@/lib/calc/inheritance-gift-filing-deadline";
import { SaveButton } from "@/components/calc/shared/SaveButton";
import { SaveToast, type SaveToastMessage } from "@/components/calc/shared/SaveToast";
import { formatGiftSaveMessage, useRecordCount } from "@/components/calc/gift-tax-save-handler";
import { PrintSelectionPanel } from "@/components/calc/results/PrintSelectionPanel";
import { PrintSection } from "@/components/calc/results/shared/PrintSection";
import { BuildingStdPriceReportSection } from "@/components/calc/results/BuildingStdPriceReportSection";
import { buildGiftAvailablePrintIds } from "@/components/calc/results/gift-available-print-ids";
import { GiftDonorPaidGrossUpSection } from "@/components/calc/results/GiftDonorPaidGrossUpSection";
import { FarmlandReductionCard } from "@/components/calc/results/FarmlandReductionCard";
import { NomineeAggregationBasisCard } from "@/components/calc/results/NomineeAggregationBasisCard";
import { GiftDeductionTransitionNote } from "@/components/calc/results/GiftDeductionTransitionNote";
import { GiftTwoStreamDetailSection } from "@/components/calc/results/GiftTwoStreamDetailSection";
import { LawArticleModal } from "@/components/ui/law-article-modal";
import { parseLawRefsForModal } from "@/lib/utils/law-url";
import { generateResultPdf } from "@/lib/pdf/generate-result-pdf";
import { buildGiftPdfInputData } from "@/lib/pdf/inheritance-gift-pdf-input";
import { formatIsoStamp } from "@/lib/utils/file-download";
import { GIFT_PRINT_SECTIONS } from "@/lib/print/gift-print-sections";

// ============================================================
// 메인 컴포넌트
// ============================================================

interface Props {
  result: GiftTaxResult;
  onReset: () => void;
  onBack: () => void;
  /** 1단계로 이동 (입력값 보존) */
  onGoToFirst?: () => void;
  /** 수동 저장 — v4: {id, created, isDraft} 반환. 실패 시 throw */
  onSave?: () => Promise<{ id: string; created: boolean; isDraft: boolean }>;
  /** 자동저장 토스트 표시용 (결과 화면 마운트 시 1회) */
  autoSaveToast?: SaveToastMessage | null;
  showLoginPrompt?: boolean;
  /** 증여재산 원본 목록 — 평가내역에서 ID 대신 자산명 표시용 */
  estateItems?: EstateItem[];
  /** 증여일 — 상장주식 평가조서(갑) ④ 평가기준일 표시용 */
  giftDate?: string;
  /**
   * 법정신고기한 `YYYY-MM-DD` — §68① **단서** 건(§45의3·§45의5, §41의3·§41의5 정산)에서만 채워진다.
   * 증여일에서 파생되지 않는 기한이므로 표시도 이 값을 우선한다(SC-K·RC-P).
   */
  statutoryDeadline?: string;
  /** 사전증여 입력 원본 — 출처(📋 이력 기반) 배지 + 부표 1 ②/③ 컬럼 표시 */
  priorGifts?: Array<{
    giftDate: string;
    giftAmount: number;
    sourceCalculationId?: string;
    donor?: GiftDonorRelation;
    /** §47② 합산 판정 3키 (IG-073) — 부표 1 본문 A24 행을 «엔진 판정 집합»으로 좁히는 데 쓴다.
     *  종전에는 이 세 키가 매핑에서 빠져(명시 prop 매핑 strip) 부표가 전건을 찍었고,
     *  계 영역 ⑭·⑮(엔진 값 역산)와 본문 행 합이 어긋난 신고서가 출력됐다. */
    specialTreatmentType?: PriorGift["specialTreatmentType"];
    donorDeceasedDate?: string;
    sameDonorAsCurrent?: boolean;
    // PR 3 (2026-05-22): 부표 1 양식 정합 — 04 개별주택·06 오피스텔·08 부동산 권리 신규
    propertyCategory?:
      | "cash"
      | "real_estate_land"
      | "real_estate_individual_house"
      | "real_estate_apartment"
      | "real_estate_officetel"
      | "real_estate_building"
      | "real_estate_acquisition_right"
      | "listed_stock"
      | "unlisted_stock"
      | "financial"
      | "deposit"
      | "other";
    propertyName?: string;
    propertyLocation?: string;
  }>;
  /** 저장된 계산 id — 서버 PDF 선택 출력(PR-B1)용. 미저장/비로그인 시 undefined */
  savedId?: string;
  /** 분납 입력 (Step3, §70②) — 결정세액 미영향 투영 */
  splitPaymentEnabled?: boolean;
  splitPaymentAmount?: string;
  /** 연부연납 입력 (Step3, §71·§72) — 결정세액 미영향 투영, 결과 화면 일정표만 */
  installment?: {
    enabled: boolean;
    years: string;
    permitDate: string;
    futureRate: string;
    elect2020: boolean;
    optOut2023: boolean;
  };
  /** 부담부증여 양도소득세 결과 목록 — burdenedGiftTransferTax ON 자산 순서대로 */
  transferTaxResults?: TransferTaxResult[];
  /** 부담부증여 양도소득세 계산 실패 시 경고 메시지 (증여세 결과 표시는 계속) */
  transferTaxError?: string;
  /** 주식 부담부증여 양도소득세 결과 목록 — burdenedGiftStockTransferTax ON 자산 순서대로 */
  stockTransferTaxResults?: StockTransferResult[];
  /** 단순증여(채무 0) baseline 증여세 결과 — 부담부 자산 있을 때만 산출, 없으면 undefined */
  simpleGiftResult?: GiftTaxResult;
  /**
   * 동시증여 추가 건 결과 배열 (건 1..)
   * 없으면 단건 모드 (하위 호환)
   */
  simultaneousResults?: GiftTaxResult[];
  /**
   * 추가 건별 증여자 관계 레이블 — 결과 헤더 표시용
   * 예: ["조부모로부터 — 70,000,000원 증여"]
   */
  simultaneousResultLabels?: string[];
  /** 건 0의 donor — 합계 카드 레이블용 */
  mainDonor?: GiftDonorRelation;
}

export function GiftTaxResultView({
  result,
  onReset,
  onBack,
  onGoToFirst,
  onSave,
  autoSaveToast = null,
  savedId,
  showLoginPrompt = false,
  estateItems: formEstateItems = [],
  priorGifts = [],
  giftDate,
  statutoryDeadline,
  splitPaymentEnabled = false,
  splitPaymentAmount = "",
  installment,
  transferTaxResults = [],
  transferTaxError,
  stockTransferTaxResults = [],
  simpleGiftResult,
  simultaneousResults,
  simultaneousResultLabels,
  mainDonor,
}: Props) {
  const [showValuation, setShowValuation] = useState(false);
  const [pdfBusy, setPdfBusy] = useState(false);
  const [selectedPrintIds, setSelectedPrintIds] = useState<Set<string>>(
    () => new Set()
  );
  const [saveMessage, setSaveMessage] = useState<SaveToastMessage | null>(autoSaveToast);
  // 결과 화면·인쇄 선택·PDF는 엔진에 간 활성 모드 자산만 본다 — 간편평가에 남은 V2 별지를 찍지 않는다 (U-05)
  const estateItems = useMemo(() => formEstateItems.map(resolveActiveUnlistedValuation), [formEstateItems]);

  // autoSaveToast가 props로 새로 들어오면 표시 — props↔internal state 동기화 (의도된 패턴)
  useEffect(() => {
     
    if (autoSaveToast) setSaveMessage(autoSaveToast);
  }, [autoSaveToast]);

  // 결과 화면 저장 토스트에도 190건 한도 경고를 붙인다 (IG-163) —
  // 폼 화면만 recordCount를 넘기면 같은 버튼이 화면에 따라 다른 문구를 냈다.
  const recordCount = useRecordCount(savedId);
  const handleSaveClick = async () => {
    if (!onSave) return;
    setSaveMessage(null);
    try {
      const outcome = await onSave();
      setSaveMessage(formatGiftSaveMessage(outcome, recordCount));
    } catch (e) {
      setSaveMessage(
        formatGiftSaveMessage(e instanceof Error ? e : new Error(String(e)), recordCount),
      );
    }
  };

  // 증여 화면 전용 고지(1h-G1-7) — 1세대 토글 OFF가 부담부증여 양도세 결론을 가를 때만. 엔진 경고가 아니다.
  const burdenedItem = estateItems.find((it) => it.burdenedGiftTransferTax);
  const burdenedTransferNotice = burdenedItem ? giftBurdenedNotOneHouseholdNotice(burdenedItem) : null;
  const burdenedTransferNotices = burdenedTransferNotice ? [burdenedTransferNotice] : undefined;

  const taxBeforeCredit = result.computedTax + result.generationSkipSurcharge;
  const hasFilingFormTable =
    result.filingFormRows && result.filingFormRows.length > 0;

  // 선택 항목 PDF 다운로드 — 클라이언트 react-pdf 생성 (로컬 데이터 기반).
  async function handlePrintPdf(pdfSections: string[]) {
    if (pdfSections.length === 0) return;
    setPdfBusy(true);
    try {
      await generateResultPdf({
        taxType: "gift",
        taxTypeLabel: "증여세",
        resultData: result as unknown as Record<string, unknown>,
        inputData: buildGiftPdfInputData({ estateItems, priorGifts, giftDate, mainDonor }),
        selectedSectionIds: pdfSections,
        filename: `증여세_계산결과_${formatIsoStamp()}.pdf`,
      });
    } catch {
      alert("PDF 생성에 실패했습니다. 잠시 후 다시 시도해 주세요.");
    } finally {
      setPdfBusy(false);
    }
  }

  // 신고기한 §68①(증여일 속하는 달의 말일 + 3개월) · 분납기한 §70②(+2개월). giftDate 없으면 undefined.
  // 🔴 SC-K·RC-P: §68①에는 **단서**가 있다 — §45의3·§45의5는 「수혜법인 또는 특정법인의
  //    법인세법 §60①에 따른 과세표준의 신고기한이 속하는 달의 말일부터 3개월」이라
  //    증여일에서 파생되지 않는다(3개월 어긋난다). 의제 계산기가 파생해 실어 보낸 값을
  //    **우선**하고, 분납기한(§70② +2개월)도 그 기한에서 다시 센다.
  const giftDueDates = useMemo(
    () => resolveGiftFilingDueDates(giftDate, statutoryDeadline),
    [giftDate, statutoryDeadline],
  );

  // 현재 결과뷰에 실제 렌더되는 leaf id (각 섹션 렌더 가드와 1:1 — 설계 §2.1)
  const availablePrintIds = useMemo(
    () => buildGiftAvailablePrintIds({ result, estateItems, priorGifts, transferTaxResults, transferTaxError, stockTransferTaxResults, simpleGiftResult, simultaneousResults, filingDeadline: giftDueDates?.filing }),
    [result, estateItems, priorGifts, transferTaxResults, transferTaxError, stockTransferTaxResults, simpleGiftResult, simultaneousResults, giftDueDates],
  );

  return (
    <div className="space-y-5">
      {/* 출력 항목 선택 패널 (선택 항목만 인쇄·PDF) */}
      <PrintSelectionPanel
        allGroups={GIFT_PRINT_SECTIONS}
        selectedIds={selectedPrintIds}
        availableIds={availablePrintIds}
        onChange={setSelectedPrintIds}
        onPrintPdf={handlePrintPdf}
        pdfReady={true}
        pdfBusy={pdfBusy}
      />

      {/* 저장 버튼 */}
      <div className="flex justify-end gap-2 print:hidden">
        {onSave && <SaveButton onSave={handleSaveClick} />}
      </div>

      <SaveToast message={saveMessage} onClose={() => setSaveMessage(null)} />

      {/* 핵심 결과 카드 */}
      <PrintSection id="core-result" selectedIds={selectedPrintIds}>
      <div className="rounded-xl border-2 border-emerald-500 bg-emerald-50 dark:bg-emerald-950/30 p-5">
        {/**
         * 🔴 G-07 B1: 가산세가 있으면 **총 납부세액**을 보여준다.
         * `finalTax`는 결정세액(가산세 전)이라 그대로 두면 큰 숫자가 실제 부담을 밑돈다.
         *
         * 라벨이 값을 따라간다 (IG-068) — 종전에는 값만 총 납부세액으로 바꾸고 라벨은
         * 「증여세 결정세액」으로 남아, 헤드라인 숫자가 결정세액이 아닌데 결정세액으로 읽혔다.
         * 하위 3칸(산출세액·세대생략 할증·세액공제)에는 가산세 항목이 없어 재구성도 안 된다.
         * 형제 상속세 결과뷰는 「결정세액」/「총 납부세액 (결정세액 + 가산세)」 두 행으로 나눈다.
         */}
        <p className="text-sm font-medium text-emerald-700 dark:text-emerald-400 mb-1">
          {result.totalPayableWithPenalty != null
            ? "증여세 총 납부세액 (결정세액 + 가산세)"
            : "증여세 결정세액"}
        </p>
        <p className="text-4xl font-bold tracking-tight">
          {formatKRW(result.totalPayableWithPenalty ?? result.finalTax)}
        </p>
        {result.totalPayableWithPenalty != null && (
          <p className="text-xs text-emerald-700 dark:text-emerald-400/80 mt-1">
            결정세액 {formatKRW(result.finalTax)} + 가산세{" "}
            {formatKRW(result.totalPayableWithPenalty - result.finalTax)}
          </p>
        )}
        <div className="mt-3 grid grid-cols-2 gap-2 text-xs text-muted-foreground">
          <div>
            <span>산출세액</span>
            <p className="font-semibold text-foreground text-base mt-0.5">
              {formatKRW(result.computedTax)}
            </p>
          </div>
          {result.generationSkipSurcharge > 0 && (
            <div>
              <span>세대생략 할증</span>
              <p className="font-semibold text-amber-700 dark:text-amber-400 text-base mt-0.5">
                + {formatKRW(result.generationSkipSurcharge)}
              </p>
            </div>
          )}
          {result.totalTaxCredit > 0 && (
            <div>
              <span>세액공제</span>
              <p className="font-semibold text-blue-700 dark:text-blue-400 text-base mt-0.5">
                - {formatKRW(result.totalTaxCredit)}
              </p>
            </div>
          )}
        </div>
      </div>

      {/* 2004~2018 명의신탁 증여의제(일반 스트림) 근거 — core-result 안이라 인쇄에 함께 나간다 */}
      <NomineeAggregationBasisCard result={result} />

      {/* 법률 제6780호 부칙 §10 — 배우자 한도가 3억원을 넘게 적용된 계산 */}
      <GiftDeductionTransitionNote result={result} />

      {/**
       * 🔴 G-07 B1: 신고불성실가산세 산출근거 — 국세기본법 §47의2·§47의3.
       * 「기준금액 × 세율」을 함께 보인다 — 「결정세액 × 세율」로 오해하지 않도록.
       */}
      {result.filingPenaltyDetail && (
        <FilingPenaltyDetailCard detail={result.filingPenaltyDetail} />
      )}

      {/* 🔴 G-07 B3: 납부지연가산세 산출근거 — 「국세기본법」 §47의4 */}
      {result.latePaymentPenaltyDetail && (
        <LatePaymentPenaltyDetailCard detail={result.latePaymentPenaltyDetail} />
      )}

      {/*
        🔴 G-07 B3 — 「미포함」 배너를 **제거**했다.
        B1(일반율) → B2(부정행위 40·60%) → B3(납부지연 §47의4)로 남은 축이 사라졌다.
        계산해 놓고 안 했다고 말하면 반대 방향의 거짓이 된다.
      */}
      </PrintSection>

      {/* Phase B: 신고서 양식 표 (12행 / 18행) */}
      {hasFilingFormTable && (
        <PrintSection id="filing-form-10" selectedIds={selectedPrintIds}>
          <GiftTaxFilingFormTable
            rows={result.besshi10Rows}
            warnings={result.warnings}
            testIdPrefix="besshi10-0-"
          />
        </PrintSection>
      )}

      {/* 합산배제증여재산(§41의3·§41의5) 별도 스트림 — §47① 개별 건별 과세 (A1.5).
          별지 서식(위)은 일반 증여재산 기준. 합산배제분은 별도 과세표준(§55①3호)이라 분리 카드로 표시. */}
      {result.aggregationExcludedDetail && (
        <PrintSection id="aggregation-excluded" selectedIds={selectedPrintIds}>
          <AggregationExcludedCard detail={result.aggregationExcludedDetail} />
          {hasListingGainTransferredItem(estateItems) && <ListingSettlementAggregationNotice />}
        </PrintSection>
      )}

      <GiftSimultaneousResultSections
        result={result}
        simultaneousResults={simultaneousResults}
        simultaneousResultLabels={simultaneousResultLabels}
        mainDonor={mainDonor}
        selectedPrintIds={selectedPrintIds}
      />

      {/* 사전증여 합산 — 이력 출처 배지 (Phase 2) */}
      {priorGifts.length > 0 && (
        <PrintSection id="prior-gift" selectedIds={selectedPrintIds}>
        <div className="border rounded-xl overflow-hidden">
          <div className="bg-violet-50 dark:bg-violet-900/20 px-4 py-3">
            <h3 className="text-sm font-semibold text-violet-800 dark:text-violet-200">
              사전증여 합산 내역 (§47)
            </h3>
            <div className="flex flex-wrap gap-1 mt-1">
              <LawArticleModal legalBasis="상증법 §47" label="§47 증여세 과세가액" />
            </div>
          </div>
          <ul className="divide-y divide-border">
            {priorGifts.map((pg, i) => (
              <li
                key={`${pg.giftDate}-${i}`}
                className="px-4 py-2 flex items-center justify-between gap-2 text-sm"
              >
                <div className="flex items-center gap-2">
                  <span className="text-gray-600 dark:text-gray-400">
                    {pg.giftDate} {pg.donor && `· ${GIFT_DONOR_LABELS[pg.donor]}`}
                  </span>
                  {mainDonor && needsSameDonorAnswer(pg, mainDonor, giftDate ?? "") && isAnsweredDifferentDonor(pg) && (
                    <span
                      className="inline-flex items-center text-micro border border-violet-300 text-violet-800 dark:border-violet-700 dark:text-violet-300 rounded px-1.5 py-0.5"
                      data-testid={`gift-result-prior-different-donor-${i}`}
                    >
                      다른 사람 · 합산 제외
                    </span>
                  )}
                  {pg.sourceCalculationId && (
                    <span
                      className="inline-flex items-center gap-0.5 text-micro bg-violet-100 text-violet-800 rounded px-1.5 py-0.5"
                      title="저장된 증여세 이력에서 자동 입력된 회차"
                    >
                      📋 이력
                    </span>
                  )}
                </div>
                <span className="font-medium">{formatKRW(pg.giftAmount)}</span>
              </li>
            ))}
          </ul>
        </div>
        </PrintSection>
      )}

      {/* 과세 요약(증여세) 화면 카드 제거 — 신고서 양식 표(filing-form-10)와 중복(사족).
          PDF 채널의 tax-summary 계산표는 ResultPdfDocument가 독립 렌더하므로 유지된다. */}

      {/* 2-스트림 분리과세 상세 (§30의5·§30의6) — 800줄 분할로 GiftTwoStreamDetailSection 추출 */}
      <GiftTwoStreamDetailSection result={result} />

      {/* 부담부증여 양도소득세 (소득세법 §88 · 소령 §159) */}
      {transferTaxError && (
        <div className="border border-amber-300 dark:border-amber-600 bg-amber-50 dark:bg-amber-900/20 rounded-xl px-4 py-3 text-sm text-amber-800 dark:text-amber-200 whitespace-pre-line">
          ⚠ {transferTaxError}
        </div>
      )}
      {transferTaxResults.length > 0 && (
        <PrintSection id="burdened-transfer-tax" selectedIds={selectedPrintIds}>
          <BurdenedTransferTaxResultCard
            transferTaxResults={transferTaxResults}
            transferDate={giftDate}
            notices={burdenedTransferNotices}
          />
        </PrintSection>
      )}

      {/* 주식 부담부증여 양도소득세 (소득세법 §88 · 소령 §159) */}
      {stockTransferTaxResults.length > 0 && (
        <PrintSection id="burdened-stock-transfer-tax" selectedIds={selectedPrintIds}>
          <BurdenedStockTransferTaxResultCard
            stockTransferTaxResults={stockTransferTaxResults}
          />
        </PrintSection>
      )}

      {/* 세부담 비교 — 단순증여 vs 부담부증여 (증여세 + 양도세). 양도세 성공 시에만 */}
      {simpleGiftResult != null &&
        (transferTaxResults.length > 0 || stockTransferTaxResults.length > 0) &&
        !transferTaxError && (
          <PrintSection id="burdened-gift-comparison" selectedIds={selectedPrintIds}>
            <BurdenedGiftComparisonCard
              simpleGiftResult={simpleGiftResult}
              giftResult={result}
              transferTaxResults={transferTaxResults}
              stockTransferTaxResults={stockTransferTaxResults}
              hasUncoveredDebtAsset={
                estateItems.filter((it) => (it.assumedDebtForGift ?? 0) > 0)
                  .length > transferTaxResults.length + stockTransferTaxResults.length
              }
            />
          </PrintSection>
        )}

      {/* §57① 단서 적용 — 세대생략 할증 배제 안내 (donorGroup=B이지만 단서로 할증 0인 경우)
          선택 출력: 할증 산출근거와 같은 gen-skip-surcharge 섹션으로 편입 (availablePrintIds 가드 동기화) */}
      {result.generationSkipProvisoApplied === true && (
        <PrintSection id="gen-skip-surcharge" selectedIds={selectedPrintIds}>
          <div className="border border-rose-200 rounded-xl bg-rose-50/30 px-4 py-3 text-sm text-rose-700 dark:text-rose-300 dark:bg-rose-950/40">
            세대생략 할증과세 배제 (상증법 §57① 단서) — 증여자의 최근친 직계비속(부·모) 사망으로 인해
            세대생략 할증(30%·40%)이 적용되지 않습니다.
          </div>
        </PrintSection>
      )}

      {/* §57 세대생략 할증과세 산출근거 — 그룹 B 조부모→손자녀 시만 활성 */}
      {result.generationSkipSurchargeDetail && (
        <PrintSection id="gen-skip-surcharge" selectedIds={selectedPrintIds}>
        <GenerationSkipSurchargeBreakdownCard
          detail={result.generationSkipSurchargeDetail}
          computedTax={result.computedTax}
          priorAddedTaxBase={result.priorGiftCreditDetail?.priorAddedTaxBase}
          aggregatedTaxBase={result.priorGiftCreditDetail?.aggregatedTaxBase}
        />
        </PrintSection>
      )}

      {/* 세액공제 상세 — §28·§69 산출근거 펼침 (priorGiftCreditDetail + computedTax 전달) */}
      {result.totalTaxCredit > 0 && (
        <PrintSection id="tax-credit" selectedIds={selectedPrintIds}>
        <TaxCreditBreakdownCard
          credit={result.creditDetail}
          taxBeforeCredit={taxBeforeCredit}
          priorGiftCreditDetail={result.priorGiftCreditDetail}
          computedTax={result.computedTax}
          farmlandReduction={result.farmlandReductionDetail?.reductionAmount ?? 0}
        />
        </PrintSection>
      )}

      {/* 대납(代納) gross-up 상세 (§36) — applied 시에만 노출 */}
      {result.donorPaidTaxGrossUp?.applied && (
        <PrintSection id="donor-paid-grossup" selectedIds={selectedPrintIds}>
          <GiftDonorPaidGrossUpSection grossUp={result.donorPaidTaxGrossUp} />
        </PrintSection>
      )}

      {/* 조특법 §71 영농자녀 농지 감면 상세 — farmlandReductionDetail 있을 때만 */}
      {result.farmlandReductionDetail && (
        <PrintSection id="farmland-reduction" selectedIds={selectedPrintIds}>
          <FarmlandReductionCard
            detail={result.farmlandReductionDetail}
            computedTax={result.computedTax}
            priorTaxCredit={result.creditDetail.giftTaxCredit}
          />
        </PrintSection>
      )}

      {/* 연대납세의무 → gross-up 미적용 안내 */}
      {result.donorPaidTaxGrossUp?.reasonNotApplied === "joint_liability" && (
        <div className="rounded-xl border border-amber-200 bg-amber-50/40 p-4 dark:border-amber-800 dark:bg-amber-950/20">
          <p className="text-sm text-amber-800 dark:text-amber-200">
            증여자가 해당 증여의 연대납세의무자(§4의2⑥)이므로, 대납세액은 채무면제이익 증여로 보지 않아
            gross-up 계산이 적용되지 않았습니다.
          </p>
        </div>
      )}

{/* 증여재산 평가 산출근거 — 자산별 breakdown 펼침 (엔진 valuationResults.breakdown 렌더) */}
      {result.valuationResults.length > 0 && (
        <GiftValuationBasisCard
          valuationResults={result.valuationResults}
          estateItems={estateItems}
        />
      )}

      {/* 증여재산 및 평가명세서 (별지 제10호서식 부표 1) — A4 가로 양식, 카드 내부에서 가로 스크롤 */}
      <PrintSection id="valuation-form" selectedIds={selectedPrintIds}>
      <div className="border rounded-xl">
        <button
          type="button"
          onClick={() => setShowValuation((v) => !v)}
          className="w-full flex items-center justify-between px-4 py-3 bg-muted/30 hover:bg-muted/50 transition-colors text-sm font-medium print:hidden"
        >
          <span>
            증여재산 및 평가명세서 (별지 제10호서식 부표 1) — {result.valuationResults.length}건
          </span>
          <span className={expandToggleClass("slate")} aria-hidden>{expandToggleLabel(showValuation)}</span>
        </button>
        {showValuation ? (
          <HorizontalScrollContainer hint="← → 좌우 스크롤 또는 thumb 드래그로 모든 컬럼 보기">
            <GiftTaxValuationFormTable
              valuationResults={result.valuationResults}
              estateItems={estateItems}
              grossGiftValue={result.grossGiftValue}
              exemptAmount={result.exemptAmount}
              aggregatedGiftValue={result.aggregatedGiftValue}
              debtAssumed={result.debtAssumed}
              donorPaidTax={result.donorPaidTaxGrossUp?.donorPaidTax}
              publicInterestExclusion={result.publicInterestExclusion}
              publicTrustExclusion={result.publicTrustExclusion}
              disabledTrustExclusion={result.disabledTrustExclusion}
              priorGifts={priorGifts.map((pg) => ({
                giftDate: pg.giftDate,
                giftAmount: pg.giftAmount,
                isHeir: false,
                giftTaxPaid: 0,
                donor: pg.donor,
                specialTreatmentType: pg.specialTreatmentType,
                donorDeceasedDate: pg.donorDeceasedDate,
                sameDonorAsCurrent: pg.sameDonorAsCurrent,
                propertyCategory: pg.propertyCategory,
                propertyName: pg.propertyName,
                propertyLocation: pg.propertyLocation,
              }))}
              giftDate={giftDate}
              currentDonor={mainDonor}
            />
          </HorizontalScrollContainer>
        ) : (
          <div className="hidden print:block print:p-0 print:overflow-visible">
            <GiftTaxValuationFormTable
              valuationResults={result.valuationResults}
              estateItems={estateItems}
              grossGiftValue={result.grossGiftValue}
              exemptAmount={result.exemptAmount}
              aggregatedGiftValue={result.aggregatedGiftValue}
              debtAssumed={result.debtAssumed}
              donorPaidTax={result.donorPaidTaxGrossUp?.donorPaidTax}
              publicInterestExclusion={result.publicInterestExclusion}
              publicTrustExclusion={result.publicTrustExclusion}
              disabledTrustExclusion={result.disabledTrustExclusion}
              priorGifts={priorGifts.map((pg) => ({
                giftDate: pg.giftDate,
                giftAmount: pg.giftAmount,
                isHeir: false,
                giftTaxPaid: 0,
                donor: pg.donor,
                specialTreatmentType: pg.specialTreatmentType,
                donorDeceasedDate: pg.donorDeceasedDate,
                sameDonorAsCurrent: pg.sameDonorAsCurrent,
                propertyCategory: pg.propertyCategory,
                propertyName: pg.propertyName,
                propertyLocation: pg.propertyLocation,
              }))}
              giftDate={giftDate}
              currentDonor={mainDonor}
            />
          </div>
        )}
      </div>
      </PrintSection>

      {/* 건물 기준시가 계산서 (모달 스냅샷 재유도 — 스냅샷 있을 때만 렌더) */}
      <PrintSection id="building-std-report" selectedIds={selectedPrintIds}>
        <BuildingStdPriceReportSection inputData={{ estateItems }} />
      </PrintSection>

      {/* 비상장주식 별지 부표3 출력 (정식평가 V2 자산, R-6) */}
      <PrintSection id="unlisted-stock-besshi" selectedIds={selectedPrintIds}>
        <UnlistedStockBesshiResultSection estateItems={estateItems} taxKind="gift" />
      </PrintSection>

      {/* 비상장주식 평가조서 (간편평가 — 보충적 평가 자산) */}
      <PrintSection id="unlisted-stock-simple" selectedIds={selectedPrintIds}>
        <UnlistedStockSimpleValuationSection estateItems={estateItems} valuationDate={giftDate} />
      </PrintSection>

      {/* 상장주식 평가조서(갑·을) 출력 — §63①1가·§63②3호·§63③ */}
      <PrintSection id="listed-stock-besshi" selectedIds={selectedPrintIds}>
        <ListedStockBesshiResultSection
          estateItems={estateItems}
          valuationDate={giftDate}
        />
      </PrintSection>

      {/* 연부연납 일정표 (§71·§72) — 상속세와 같은 엔진(taxKind "gift") */}
      <PrintSection id="installment" selectedIds={selectedPrintIds}>
        <InstallmentScheduleCard
          taxKind="gift"
          finalTax={result.finalTax}
          giftDate={giftDate}
          filingDeadline={giftDueDates?.filing}
          giftSpecialTreatment={result.specialTreatmentType === "family_business"}
          giftHasOrdinaryPortion={(result.specialStreamTax ?? 0) > 0 && (result.ordinaryStreamTax ?? 0) > 0}
          enabled={installment?.enabled ?? false}
          years={installment?.years ?? "5"}
          permitDate={installment?.permitDate}
          futureRate={installment?.futureRate ?? (CURRENT_SURCHARGE_RATE * 100).toFixed(1)}
          surchargeElections={{
            elect2020Amendment: installment?.elect2020,
            optOut2023Split: installment?.optOut2023,
          }}
        />
      </PrintSection>

      {/* 분납 일정 (§70②) — 연부연납과 배타(§70② 단서, 4단계 입력에서 차단) */}
      <PrintSection id="split-payment" selectedIds={selectedPrintIds}>
        <SplitPaymentCard
          finalTax={result.finalTax}
          filingDeadline={giftDueDates?.filing}
          installmentDueDate={giftDueDates?.installment}
          splitPaymentEnabled={splitPaymentEnabled}
          splitPaymentAmount={
            splitPaymentAmount ? parseAmount(splitPaymentAmount) : undefined
          }
        />
      </PrintSection>

      {/* 경고 */}
      {result.warnings.length > 0 && (
        <PrintSection id="warnings" selectedIds={selectedPrintIds}>
        <div className="border border-amber-200 dark:border-amber-700 rounded-xl p-4 space-y-2">
          <h4 className="text-sm font-semibold text-amber-800 dark:text-amber-200">
            주의 사항
          </h4>
          <ul className="space-y-1.5">
            {result.warnings.map((w, i) => (
              <li key={i} className="text-xs text-amber-700 dark:text-amber-400">
                ⚠️ {w}
              </li>
            ))}
          </ul>
        </div>
        </PrintSection>
      )}

      {/* 근거 조문 — 클릭 시 해당 조문 팝업 (파싱 실패 시 텍스트 배지 fallback) */}
      {result.appliedLaws.length > 0 && (
        <div className="flex flex-wrap gap-1">
          {result.appliedLaws.map((law) => {
            const refs = parseLawRefsForModal(law);
            return refs.length > 0
              ? refs.map((r, i) => (
                  <LawArticleModal
                    key={`${law}-${i}`}
                    legalBasis={`${r.lawName} §${r.articleNum}`}
                    label={refs.length > 1 ? `§${r.articleNum}` : law}
                  />
                ))
              : <LawBadge key={law} law={law} />;
          })}
        </div>
      )}

      {/* 로그인 유도 */}
      {showLoginPrompt && <LoginPromptBanner />}

      {/* 면책고지 */}
      <DisclaimerBanner />

      {/* 버튼 */}
      <div className="flex flex-wrap items-center justify-between gap-2 print:hidden">
        <NavButton
          direction="prev"
          label="뒤로 가기"
          onClick={onBack}
          aria-label="바로 앞 단계로 돌아가기"
        />
        <div className="flex items-center gap-2">
          <CtaButton tone="outline" onClick={onGoToFirst ?? onBack}>다시 계산</CtaButton>
          {/* 전체 폐기는 «확인 Dialog를 거치는 공용 버튼»에만 단다 — components/calc/CLAUDE.md 「네비게이션 규칙」.
              onReset은 sessionStorage까지 갱신해 되돌릴 수 없는데 종전엔 확인이 없었다.
              양도세 결과뷰 3곳은 2026-09-05에 이미 이 버튼으로 옮겼다. (IG-143) */}
          <RestartFromScratchButton onReset={onReset} />
          {onSave && <SaveButton variant="primary" onSave={handleSaveClick} />}
        </div>
      </div>
    </div>
  );
}
