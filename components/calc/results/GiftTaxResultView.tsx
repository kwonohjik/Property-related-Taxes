"use client";

/**
 * GiftTaxResultView — 증여세 계산 결과 화면 (#37)
 */

import { useEffect, useMemo, useState } from "react";
import { expandToggleClass, expandToggleLabel } from "@/components/calc/results/shared/ExpandToggleButton";
import { NavButton, CtaButton } from "@/components/calc/shared/WizardNav";
import { RestartFromScratchButton } from "@/components/calc/shared/RestartFromScratchButton";
import type { GiftTaxResult, EstateItem, PriorGift } from "@/lib/tax-engine/types/inheritance-gift.types";
import type { GiftDonorRelation } from "@/lib/tax-engine/types/inheritance-gift.types";
import type { TransferTaxResult } from "@/lib/tax-engine/types/transfer.types";
import type { StockTransferResult } from "@/lib/tax-engine/stock-transfer/types/stock-transfer.types";
import { giftBurdenedNotOneHouseholdNotice } from "@/lib/calc/gift-burdened-household-notice";
import { giftBurdenedLocalFiledNotice } from "@/lib/calc/gift-burdened-local-filed-notice";
import { GiftSimultaneousResultSections } from "@/components/calc/results/GiftSimultaneousResultSections";
import { DisclaimerBanner } from "@/components/calc/shared/DisclaimerBanner";
import { GiftPenaltyStreamsCard } from "@/components/calc/results/GiftPenaltyStreamsCard";
import { isNomineeTransitionDate } from "@/lib/tax-engine/gift-nominee-trust-era";
import { FilingPenaltyDetailCard } from "@/components/calc/results/shared/FilingPenaltyDetailCard";
import { LatePaymentPenaltyDetailCard } from "@/components/calc/results/shared/LatePaymentPenaltyDetailCard";
import { LoginPromptBanner } from "@/components/calc/shared/LoginPromptBanner";
import { TaxCreditBreakdownCard } from "@/components/calc/TaxCreditBreakdownCard";
import { GiftTaxFilingFormTable } from "@/components/calc/results/GiftTaxFilingFormTable";
import { BoBesshiGiftSection } from "@/components/calc/results/BusinessOpportunityBesshiSection";
import { RcBesshiGiftSection } from "@/components/calc/results/RelatedCorpBesshiSection";
import { hasRcBesshiForm } from "@/lib/calc/gift-deemed-rc-form";
import { buppyo1CurrentGiftResults } from "@/lib/calc/gift-valuation-besshi";
import { FilingAnnotationList } from "@/components/calc/results/shared/FilingAnnotationList";
import { besshiNoteLines } from "@/lib/tax-engine/gift-tax-filing-form-besshi10";
import { giftResultWarnings } from "@/lib/calc/gift-result-warnings";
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
import { GiftDisasterLossDetailCard } from "@/components/calc/results/GiftDisasterLossDetailCard";
import { GiftCasualtyBesshiSections } from "@/components/calc/results/GiftCasualtyBesshiSections";
import { GiftTwoStreamDetailSection } from "@/components/calc/results/GiftTwoStreamDetailSection";
import { hasGiftTwoStreamDetail } from "@/components/calc/results/GiftTwoStreamDetailSection";
import { GiftCoreResultCard } from "@/components/calc/results/GiftCoreResultCard";
import { GiftPriorGiftAggregationCard } from "@/components/calc/results/GiftPriorGiftAggregationCard";
import { LawArticleModal } from "@/components/ui/law-article-modal";
import { parseLawRefsForModal } from "@/lib/utils/law-url";
import { generateResultPdf } from "@/lib/pdf/generate-result-pdf";
import { buildGiftPdfInputData } from "@/lib/pdf/inheritance-gift-pdf-input";
import { formatIsoStamp } from "@/lib/utils/file-download";
import { GIFT_PRINT_SECTIONS } from "@/lib/print/gift-print-sections";
import { GiftBurdenedAndGenSkipSections } from "@/components/calc/results/GiftBurdenedAndGenSkipSections";
import { ToneCard } from "@/components/calc/shared/ToneCard";
import { isOrdinaryGiftStreamEmpty, ORDINARY_STREAM_EMPTY_NOTICE } from "@/lib/calc/gift-ordinary-stream-empty";
import { withGiftSimultaneousResults } from "@/lib/calc/gift-simultaneous-total";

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
    /** §71 감면농지 회차 — 합산 내역 카드가 엔진이 실제로 더한 과세부분 ㉯를 보인다 (RO2612 view-gift-10) */
    farmlandReductionApplied?: boolean;
    farmlandTaxablePortion?: number;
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
    valuationMethodCode?: string;
    propertyName?: string;
    propertyLocation?: string;
  }>;
  /** 저장된 계산 id — 서버 PDF 선택 출력(PR-B1)용. 미저장/비로그인 시 undefined */
  savedId?: string;
  /** 분납 입력 (Step3, §70②) — 결정세액 미영향 투영 */
  splitPaymentEnabled?: boolean;
  splitPaymentAmount?: string;
  /** 기한 후 신고일 — 기한 후 신고가 아니면 undefined. 있으면 분납 카드가 분납하지 않는 이유를 적는다 */
  lateFilingDate?: string;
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
  /** 추가 건별 증여재산 (`simultaneousResults`와 같은 순서) — 별지 제6호서식 재산종류·소재지 */
  simultaneousEstateItems?: EstateItem[][];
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
  lateFilingDate,
  installment,
  transferTaxResults = [],
  transferTaxError,
  stockTransferTaxResults = [],
  simpleGiftResult,
  simultaneousResults,
  simultaneousResultLabels,
  mainDonor,
  simultaneousEstateItems,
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
  const boItem = estateItems.find((it) => it.businessOpportunityDetail?.form);
  const rcItem = estateItems.find(hasRcBesshiForm);
  const burdenedTransferNotice = burdenedItem ? giftBurdenedNotOneHouseholdNotice(burdenedItem) : null;
  const burdenedLocalFiled = burdenedItem ? giftBurdenedLocalFiledNotice(burdenedItem, giftDate) : null;
  const burdenedNoticeList = [burdenedTransferNotice, burdenedLocalFiled].filter((t): t is string => !!t);
  const burdenedTransferNotices = burdenedNoticeList.length > 0 ? burdenedNoticeList : undefined;

  // 세액공제 상세 카드는 일반 증여분 공제만 그린다 — ⑦·공제 전 세액도 일반 증여분으로 넘긴다(RO2612 view-gift-05).
  // 일반 경로의 computedTax·generationSkipSurcharge는 합산배제분을 더한 값이고, 2-스트림 경로는 이미 일반 증여분이다.
  const aggExclInCombined = result.specialStreamTax == null ? result.aggregationExcludedDetail : undefined;
  const ordinaryComputedTax = result.computedTax - (aggExclInCombined?.computedTax ?? 0);
  const ordinaryTaxBeforeCredit =
    ordinaryComputedTax + result.generationSkipSurcharge - (aggExclInCombined?.generationSkipSurcharge ?? 0);
  // 분납 카드 — 2019+ 명의신탁 몫(실제소유자 납부)은 수증자 몫과 따로 그린다(gift-penalty-streams.ts)
  const nomineeShare = result.penaltyStreams?.find((x) => x.key === "nominee_trust");
  const penaltyTotal = (result.totalPayableWithPenalty ?? result.finalTax) - result.finalTax;
  // 이관 항목이 전부 증여의제이익(§55①2호)이고 사전증여가 없으면 별지 제10호 금액이 전부 0원 — 표 대신 안내(Q-1)
  // 합산할 재산이 없어 엔진이 가산하지 않은 앞 증여는 신고서 표·부표1에 싣지 않는다
  const aggregatedPriorGifts = result.priorGiftsNotAggregated ? [] : priorGifts;
  const ordinaryStreamEmpty = isOrdinaryGiftStreamEmpty(estateItems, aggregatedPriorGifts.length);
  const hasFilingFormTable =
    result.filingFormRows && result.filingFormRows.length > 0 && !ordinaryStreamEmpty;

  // 선택 항목 PDF 다운로드 — 클라이언트 react-pdf 생성 (로컬 데이터 기반).
  async function handlePrintPdf(pdfSections: string[]) {
    if (pdfSections.length === 0) return;
    setPdfBusy(true);
    try {
      await generateResultPdf({
        taxType: "gift",
        taxTypeLabel: "증여세",
        // 동시증여 추가 건(건 1..N)은 별지 제10호서식·주의 사항·합계를 PDF에도 싣는다 — gift-besshi-pages·gift-warning-notes가 읽는다
        // (이력 자동 저장과 같은 모양 — GiftTaxForm)
        resultData: withGiftSimultaneousResults(result, simultaneousResults, simultaneousResultLabels),
        inputData: buildGiftPdfInputData({ estateItems, priorGifts, giftDate, mainDonor, simultaneousEstateItems }),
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

  // 「주의 사항」 목록 — PDF(gift-warning-notes.tsx)와 같은 헬퍼(같은 문구는 한 번만)
  const displayWarnings = useMemo(() => giftResultWarnings(result), [result]);

  // 현재 결과뷰에 실제 렌더되는 leaf id (각 섹션 렌더 가드와 1:1 — 설계 §2.1)
  const availablePrintIds = useMemo(
    () => buildGiftAvailablePrintIds({ result, estateItems, priorGifts, transferTaxResults, transferTaxError, stockTransferTaxResults, simpleGiftResult, simultaneousResults, filingDeadline: giftDueDates?.filing, installmentEnabled: installment?.enabled }),
    [result, estateItems, priorGifts, transferTaxResults, transferTaxError, stockTransferTaxResults, simpleGiftResult, simultaneousResults, giftDueDates, installment?.enabled],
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
      <GiftCoreResultCard result={result} />

      {/* 2004~2018 명의신탁 증여의제(일반 스트림) 근거 — core-result 안이라 인쇄에 함께 나간다 */}
      <NomineeAggregationBasisCard result={result} />

      {/* 법률 제6780호 부칙 §10 — 배우자 한도가 3억원을 넘게 적용된 계산 */}
      <GiftDeductionTransitionNote result={result} />

      {/* 상증법 §54 재해손실공제 재산별 내역 — core-result 안이라 인쇄에 함께 나간다 */}
      <GiftDisasterLossDetailCard result={result} />

      {/**
       * 🔴 G-07 B1: 신고불성실가산세 산출근거 — 국세기본법 §47의2·§47의3.
       * 「기준금액 × 세율」을 함께 보인다 — 「결정세액 × 세율」로 오해하지 않도록.
       */}
      {result.filingPenaltyDetail && (
        <FilingPenaltyDetailCard detail={result.filingPenaltyDetail} />
      )}

      {/* 일반분 + 합산배제·명의신탁·특례분 병존 — 가산세는 서식(신고)별 몫 (합계 카드와 같은 echo) */}
      {result.penaltyStreams && <GiftPenaltyStreamsCard shares={result.penaltyStreams} giftDate={giftDate ?? result.appliedLawDate} />}

      {/* 🔴 G-07 B3: 납부지연가산세 산출근거 — 「국세기본법」 §47의4 */}
      {result.latePaymentPenaltyDetail && (
        <LatePaymentPenaltyDetailCard detail={result.latePaymentPenaltyDetail} />
      )}

      {/*
        🔴 G-07 B3 — 「미포함」 배너를 **제거**했다.
        B1(일반율) → B2(부정행위 40·60%) → B3(납부지연 §47의4)로 남은 축이 사라졌다.
        계산해 놓고 안 했다고 말하면 반대 방향의 거짓이 된다.
      */}
      {/* 별지 제10호 신고서 양식에서 뺀 설명(2026-12-18 — 신고서 양식은 항목명·금액만) */}
      <FilingAnnotationList lines={besshiNoteLines(result.besshi10Rows)} testId="gift-filing-annotations" />
      </PrintSection>

      {/* Phase B: 신고서 양식 표 (12행 / 18행) */}
      {hasFilingFormTable && (
        <PrintSection id="filing-form-10" selectedIds={selectedPrintIds}>
          <GiftTaxFilingFormTable rows={result.besshi10Rows} testIdPrefix="besshi10-0-" />
        </PrintSection>
      )}

      {ordinaryStreamEmpty && (
        <ToneCard tone="sky" className="print:hidden">
          <p data-testid="filing-form-10-empty-notice" className="text-xs">{ORDINARY_STREAM_EMPTY_NOTICE}</p>
        </ToneCard>
      )}

      {/* §45의4 사업기회 — 별지 제10호의4서식(당초 신고). 세액 칸은 항목이 이것 하나일 때만 채운다 */}
      {boItem?.businessOpportunityDetail && (
        <PrintSection id="filing-form-10-4" selectedIds={selectedPrintIds}>
          <BoBesshiGiftSection detail={boItem.businessOpportunityDetail} result={result} singleItem={estateItems.length === 1} identity={boItem.businessOpportunityIdentity} />
        </PrintSection>
      )}

      {/* §45의3 일감몰아주기 — 별지 제10호의3서식(본표·부표5). 세액 칸은 항목이 이것 하나이고 이관 금액이 그대로일 때만 채운다 */}
      {rcItem && (
        <PrintSection id="filing-form-10-3" selectedIds={selectedPrintIds}>
          <RcBesshiGiftSection item={rcItem} result={result} singleItem={estateItems.length === 1} giftDate={giftDate} />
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

      {/* 별지 제6호서식 재해손실 공제신고서 (§54) — 뺀 공제액이 있는 증여 건마다 */}
      <GiftCasualtyBesshiSections
        result={result}
        estateItems={estateItems}
        simultaneousResults={simultaneousResults}
        simultaneousItems={simultaneousEstateItems}
        simultaneousLabels={simultaneousResultLabels}
        giftDate={giftDate}
        selectedPrintIds={selectedPrintIds}
      />

      {/* 사전증여 합산 — 엔진 판정(합산·제외 사유) + 이력 출처 배지 (RO2612 view-gift-10) */}
      {priorGifts.length > 0 && (
        <PrintSection id="prior-gift" selectedIds={selectedPrintIds}>
          <GiftPriorGiftAggregationCard priorGifts={priorGifts} giftDate={giftDate} mainDonor={mainDonor} notAggregated={result.priorGiftsNotAggregated} />
        </PrintSection>
      )}

      {/* 과세 요약(증여세) 화면 카드 제거 — 신고서 양식 표(filing-form-10)와 중복(사족).
          PDF 채널의 tax-summary 계산표는 ResultPdfDocument가 독립 렌더하므로 유지된다. */}

      {/* 2-스트림 분리과세 상세 (§30의5·§30의6) — 800줄 분할로 GiftTwoStreamDetailSection 추출 */}
      {hasGiftTwoStreamDetail(result) && (
        <PrintSection id="two-stream-detail" selectedIds={selectedPrintIds}>
          <GiftTwoStreamDetailSection result={result} giftDate={giftDate} />
        </PrintSection>
      )}

      <GiftBurdenedAndGenSkipSections
        result={result}
        estateItems={estateItems}
        giftDate={giftDate}
        selectedPrintIds={selectedPrintIds}
        transferTaxResults={transferTaxResults}
        transferTaxError={transferTaxError}
        stockTransferTaxResults={stockTransferTaxResults}
        simpleGiftResult={simpleGiftResult}
        burdenedTransferNotices={burdenedTransferNotices}
      />

      {/* 세액공제 상세 — §58·§69 산출근거 펼침 (priorGiftCreditDetail + computedTax 전달).
          카드는 일반 증여분 공제(creditDetail)만 그린다 → 렌더 술어·⑦·세액 기준도 일반 증여분으로 맞춘다(RO2612 view-gift-05). */}
      {result.creditDetail.totalCredit > 0 && (
        <PrintSection id="tax-credit" selectedIds={selectedPrintIds}>
        <TaxCreditBreakdownCard
          credit={result.creditDetail}
          taxBeforeCredit={ordinaryTaxBeforeCredit}
          priorGiftCreditDetail={result.priorGiftCreditDetail}
          computedTax={ordinaryComputedTax}
          farmlandReduction={result.farmlandReductionDetail?.reductionAmount ?? 0}
        />
        </PrintSection>
      )}

      {/* 대납(代納) gross-up 상세 (§36) — applied 시 상세, 연대납세의무로 미적용이면 그 안내 (같은 섹션, RO2612 print-wiring-04) */}
      {result.donorPaidTaxGrossUp?.applied && (
        <PrintSection id="donor-paid-grossup" selectedIds={selectedPrintIds}>
          <GiftDonorPaidGrossUpSection grossUp={result.donorPaidTaxGrossUp} />
        </PrintSection>
      )}
      {result.donorPaidTaxGrossUp?.reasonNotApplied === "joint_liability" && (
        <PrintSection id="donor-paid-grossup" selectedIds={selectedPrintIds}>
          <div className="rounded-xl border border-amber-200 bg-amber-50/40 p-4 dark:border-amber-800 dark:bg-amber-950/20">
            <p className="text-sm text-amber-800 dark:text-amber-200">
              증여자가 해당 증여의 연대납세의무자(§4의2⑥)이므로, 대납세액은 채무면제이익 증여로 보지 않아
              gross-up 계산이 적용되지 않았습니다.
            </p>
          </div>
        </PrintSection>
      )}

      {/* 조특법 §71 영농자녀 농지 감면 상세 — farmlandReductionDetail 있을 때만 */}
      {result.farmlandReductionDetail && (
        <PrintSection id="farmland-reduction" selectedIds={selectedPrintIds}>
          <FarmlandReductionCard
            detail={result.farmlandReductionDetail}
            priorTaxCredit={result.creditDetail.giftTaxCredit}
          />
        </PrintSection>
      )}

      {/* 증여재산 평가 산출근거(자산별 breakdown) + 증여재산 및 평가명세서(별지 제10호서식 부표 1) —
          산출근거 카드도 같은 valuation-form 섹션에 넣는다(종전 항상 인쇄, RO2612 print-wiring-04) */}
      <PrintSection id="valuation-form" selectedIds={selectedPrintIds} className="space-y-5">
      {result.valuationResults.length > 0 && (
        <GiftValuationBasisCard
          valuationResults={result.valuationResults}
          estateItems={estateItems}
        />
      )}
      <div className="border rounded-xl">
        <button
          type="button"
          onClick={() => setShowValuation((v) => !v)}
          className="w-full flex items-center justify-between px-4 py-3 bg-muted/30 hover:bg-muted/50 transition-colors text-sm font-medium print:hidden"
        >
          <span>
            증여재산 및 평가명세서 (별지 제10호서식 부표 1) — {buppyo1CurrentGiftResults(result.valuationResults, result.specialStreamItemIds).length}건
          </span>
          <span className={expandToggleClass("slate")} aria-hidden>{expandToggleLabel(showValuation)}</span>
        </button>
        {showValuation ? (
          <HorizontalScrollContainer hint="← → 좌우 스크롤 또는 스크롤바 드래그로 모든 컬럼 보기">
            <GiftTaxValuationFormTable
              valuationResults={result.valuationResults}
              estateItems={estateItems}
              grossGiftValue={result.grossGiftValue}
              exemptAmount={result.exemptAmount}
              aggregatedGiftValue={result.aggregatedGiftValue}
              debtAssumed={result.debtAssumed}
              donorPaidTax={result.donorPaidTaxGrossUp?.donorPaidTax}
              besshi10Rows={result.besshi10Rows}
              specialStreamItemIds={result.specialStreamItemIds}
              familyBusinessNonBusinessPortion={result.familyBusinessNonBusinessPortion}
              publicInterestExclusion={result.publicInterestExclusion}
              publicTrustExclusion={result.publicTrustExclusion}
              disabledTrustExclusion={result.disabledTrustExclusion}
              priorGifts={aggregatedPriorGifts.map((pg) => ({
                giftDate: pg.giftDate,
                giftAmount: pg.giftAmount,
                isHeir: false,
                giftTaxPaid: 0,
                donor: pg.donor,
                specialTreatmentType: pg.specialTreatmentType,
                donorDeceasedDate: pg.donorDeceasedDate,
                sameDonorAsCurrent: pg.sameDonorAsCurrent,
                // §71 전액 감면 농지(㉯ 0)는 합산에 들지 않는다 — 부표 1 본문 판정에 필요
                farmlandReductionApplied: pg.farmlandReductionApplied,
                farmlandTaxablePortion: pg.farmlandTaxablePortion,
                propertyCategory: pg.propertyCategory,
                valuationMethodCode: pg.valuationMethodCode,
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
              besshi10Rows={result.besshi10Rows}
              specialStreamItemIds={result.specialStreamItemIds}
              familyBusinessNonBusinessPortion={result.familyBusinessNonBusinessPortion}
              publicInterestExclusion={result.publicInterestExclusion}
              publicTrustExclusion={result.publicTrustExclusion}
              disabledTrustExclusion={result.disabledTrustExclusion}
              priorGifts={aggregatedPriorGifts.map((pg) => ({
                giftDate: pg.giftDate,
                giftAmount: pg.giftAmount,
                isHeir: false,
                giftTaxPaid: 0,
                donor: pg.donor,
                specialTreatmentType: pg.specialTreatmentType,
                donorDeceasedDate: pg.donorDeceasedDate,
                sameDonorAsCurrent: pg.sameDonorAsCurrent,
                // §71 전액 감면 농지(㉯ 0)는 합산에 들지 않는다 — 부표 1 본문 판정에 필요
                farmlandReductionApplied: pg.farmlandReductionApplied,
                farmlandTaxablePortion: pg.farmlandTaxablePortion,
                propertyCategory: pg.propertyCategory,
                valuationMethodCode: pg.valuationMethodCode,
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
        <UnlistedStockBesshiResultSection estateItems={estateItems} taxKind="gift" valuationDate={giftDate} />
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
          giftSpecialTreatment={result.specialTreatmentType === "family_business" && result.specialTreatmentEligible === true}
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
        {nomineeShare ? (
          <>
            {/* 2019+ 명의신탁 의제분은 실제소유자가 납세의무자(§4의2②) — 수증자 몫과 분납·가산세를 따로 본다 */}
            <SplitPaymentCard
              finalTax={result.finalTax - nomineeShare.finalTax}
              totalPayableWithPenalty={
                result.finalTax - nomineeShare.finalTax + (penaltyTotal - nomineeShare.totalPenalty)
              }
              filingDeadline={giftDueDates?.filing}
              installmentDueDate={giftDueDates?.installment}
              splitPaymentEnabled={splitPaymentEnabled}
              splitPaymentAmount={
                splitPaymentAmount ? parseAmount(splitPaymentAmount) : undefined
              }
              lateFilingDate={lateFilingDate}
              heading="수증자 몫 (일반·합산배제·특례분 합계)"
              testIdSuffix="-donee"
            />
            <SplitPaymentCard
              finalTax={nomineeShare.finalTax}
              totalPayableWithPenalty={nomineeShare.finalTax + nomineeShare.totalPenalty}
              filingDeadline={giftDueDates?.filing}
              installmentDueDate={giftDueDates?.installment}
              splitPaymentEnabled={splitPaymentEnabled}
              // 서식이 둘 이상이면 희망액은 빈칸 또는 0만 통과한다 — 엔진이 모든 몫에 같이 적용한다
              splitPaymentAmount={
                splitPaymentAmount ? parseAmount(splitPaymentAmount) : undefined
              }
              lateFilingDate={lateFilingDate}
              heading={
                isNomineeTransitionDate(giftDate ?? result.appliedLawDate)
                  ? "명의신탁 의제분 (실제소유자) — 2018.12.31. 개정 부칙 §6 해당 시 종전 규정(확인 필요)"
                  : "명의신탁 의제분 (실제소유자)"
              }
              testIdSuffix="-nominee"
            />
          </>
        ) : (
          <SplitPaymentCard
            finalTax={result.finalTax}
            totalPayableWithPenalty={result.totalPayableWithPenalty}
            filingDeadline={giftDueDates?.filing}
            installmentDueDate={giftDueDates?.installment}
            splitPaymentEnabled={splitPaymentEnabled}
            splitPaymentAmount={
              splitPaymentAmount ? parseAmount(splitPaymentAmount) : undefined
            }
            lateFilingDate={lateFilingDate}
          />
        )}
      </PrintSection>

      {/* 경고 */}
      {displayWarnings.length > 0 && (
        <PrintSection id="warnings" selectedIds={selectedPrintIds}>
        <div className="border border-amber-200 dark:border-amber-700 rounded-xl p-4 space-y-2">
          <h4 className="text-sm font-semibold text-amber-800 dark:text-amber-200">
            주의 사항
          </h4>
          <ul className="space-y-1.5">
            {displayWarnings.map((w, i) => (
              <li key={i} className="text-xs text-amber-700 dark:text-amber-400">
                ⚠️ {w}
              </li>
            ))}
          </ul>
        </div>
        </PrintSection>
      )}

      {/* 근거 조문 — 클릭 시 해당 조문 팝업 (파싱 실패 시 텍스트 배지 fallback). 선택 출력 leaf(RO2612 print-wiring-04) */}
      {result.appliedLaws.length > 0 && (
        <PrintSection id="applied-laws" selectedIds={selectedPrintIds}>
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
        </PrintSection>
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
