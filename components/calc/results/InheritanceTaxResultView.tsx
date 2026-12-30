"use client";

/**
 * InheritanceTaxResultView — 상속세 계산 결과 화면 (#36)
 * 상속공제 상세 내역 섹션 → DeductionBreakdownSection 위임 (U1 분리)
 */

import { BesshiBuppyo8Section } from "@/components/calc/inheritance/besshi-buppyo-8";
import { buildBesshi8Data } from "@/lib/calc/besshi-buppyo-8-data";
import { useState } from "react";
import { useMemo } from "react";
import { NavButton, CtaButton } from "@/components/calc/shared/WizardNav";
import { RestartFromScratchButton } from "@/components/calc/shared/RestartFromScratchButton";
import { generateResultPdf } from "@/lib/pdf/generate-result-pdf";
import { buildInheritancePdfInputData } from "@/lib/pdf/inheritance-gift-pdf-input";
import { formatIsoStamp } from "@/lib/utils/file-download";
import type { FarmingDeductionDetail } from "@/lib/tax-engine/types/inheritance-farming.types";
import { formatKRW } from "@/components/calc/inputs/CurrencyInput";
import { DisclaimerBanner } from "@/components/calc/shared/DisclaimerBanner";
import { LoginPromptBanner } from "@/components/calc/shared/LoginPromptBanner";
import { HeirAllocationSummaryTable } from "@/components/calc/results/HeirAllocationSummaryTable";
import { FilingForm9CoverSection } from "@/components/calc/inheritance/filing-form-9/FilingForm9CoverSection";
import { inheritanceInstallmentFilingAmount } from "@/lib/calc/inheritance-installment-schedule";
import { bequestCorporateExemptedPayable } from "@/lib/calc/filing-form-9-data";
import { BesshiBuppyo1Section } from "@/components/calc/inheritance/besshi-buppyo-1";
import { BesshiBuppyo2Section } from "@/components/calc/inheritance/besshi-buppyo-2";
import { DeductionBesshiFormsSection } from "@/components/calc/inheritance/deduction-besshi";
import { InstallmentFormSections, buildInstallmentForms } from "@/components/calc/results/inheritance/InstallmentFormSections";
import { BesshiFb1Buppyo2Section } from "@/components/calc/inheritance/besshi-1-buppyo-2";
import { buildBesshi1Buppyo2Data } from "@/lib/calc/besshi-1-buppyo-2-data";
import { BesshiFb1Buppyo1Section } from "@/components/calc/inheritance/besshi-1-buppyo-1";
import { BesshiBuppyo32Section } from "@/components/calc/inheritance/besshi-buppyo-3-2";
import { BesshiBuppyo4Section } from "@/components/calc/inheritance/besshi-buppyo-4";
import { BesshiBuppyo5Section } from "@/components/calc/inheritance/besshi-buppyo-5";
import { InheritanceFilingFormTable } from "@/components/calc/results/InheritanceFilingFormTable";
import { CorporateExemptionSection } from "@/components/calc/results/CorporateExemptionSection";
import { ExemptionSummaryCard } from "@/components/calc/exemption/ExemptionSummaryCard";
import { DebtAllocationResultCard } from "@/components/calc/results/DebtAllocationResultCard";
import { UnlistedStockBesshiResultSection } from "@/components/calc/results/UnlistedStockBesshiResultSection";
import { UnlistedStockSimpleValuationSection } from "@/components/calc/results/UnlistedStockSimpleValuationSection";
import { ListedStockBesshiResultSection } from "@/components/calc/results/ListedStockBesshiResultSection";
import { SourceDataSummarySection } from "@/components/calc/results/source-summary/SourceDataSummarySection";
import { parseAmount } from "@/components/calc/inputs/CurrencyInput";
import { inheritanceSplitPaymentFilingAmount } from "@/lib/calc/inheritance-split-payment";
import { inheritancePayableBaseTax } from "@/lib/calc/inheritance-split-payment";
import { inheritancePayableBaseLabel } from "@/lib/calc/inheritance-split-payment";
import { inheritanceSplitBaseNotice } from "@/lib/calc/inheritance-split-payment";
import { lateFilingSplitBlockReason } from "@/lib/calc/inheritance-gift-filing-deadline";
import { InstallmentScheduleCard } from "./installment/InstallmentScheduleCard";
import { PaymentInKindCard } from "./payment-in-kind/PaymentInKindCard";
import { SplitPaymentCard } from "./installment/SplitPaymentCard";
import { CulturalHeritageDeferralCard } from "./inheritance/CulturalHeritageDeferralCard";
import { hasCulturalDeferralContent } from "@/lib/tax-engine/inheritance-cultural-heritage-deferral";
import { InheritanceTaxSummaryCard } from "./inheritance/InheritanceTaxSummaryCard";
import { InheritancePostMgmtNotices } from "./inheritance/InheritancePostMgmtNotices";
import { InheritanceWarningsCard } from "./inheritance/InheritanceWarningsCard";
import { PrintSelectionPanel } from "@/components/calc/results/PrintSelectionPanel";
import { PrintSection } from "@/components/calc/results/shared/PrintSection";
import { BuildingStdPriceReportSection } from "@/components/calc/results/BuildingStdPriceReportSection";
import { INHERITANCE_PRINT_SECTIONS } from "@/lib/print/inheritance-print-sections";
import { DeductionBreakdownSection } from "./deduction-breakdown/DeductionBreakdownSection";
import { AllocationBreakdownSection } from "./allocation-breakdown/AllocationBreakdownSection";
import { TaxCreditBreakdownCard } from "@/components/calc/TaxCreditBreakdownCard";
import { filingCreditZeroReason } from "@/components/calc/TaxCreditBreakdownCard";
import { hasTaxCreditContent } from "@/components/calc/TaxCreditBreakdownCard";
import { ToneCard } from "@/components/calc/shared/ToneCard";
import { FILING_CREDIT_NOT_ON_TIME_LABEL } from "@/lib/tax-engine/credits/filing-credit";
import { expandToggleClass, expandToggleLabel } from "./shared/ExpandToggleButton";
import { IntangibleScheduleTable } from "./IntangibleScheduleTable";
import { type InheritanceTaxResultViewProps } from "./InheritanceTaxResultView.types";
import { useInheritanceResultDerived } from "./useInheritanceResultDerived";
import { resolveActiveUnlistedValuation } from "@/lib/calc/unlisted-valuation-mode";
import { STEPS as INHERITANCE_STEPS } from "@/components/calc/inheritance/shared";
// re-export 보존 — shared.tsx 에서 실제 구현
export { Row, formatBillion, LawBadge } from "./deduction-breakdown/shared";

// ============================================================
// 과세 요약 Row
// ============================================================

// ============================================================
// 메인 컴포넌트
// ============================================================

export function InheritanceTaxResultView({
  result,
  onReset,
  onBack,
  onGoToFirst,
  onEditStep,
  showLoginPrompt = false,
  heirs,
  debtItems,
  estateItems: formEstateItems,
  priorGifts,
  exemptions,
  deathDate,
  presumedItems,
  familyBusinessInput,
  decedentName,
  decedentResidentNumber,
  decedentAddress,
  installmentEnabled = false,
  installmentCollateral,
  installmentYears = "5",
  installmentFb,
  installmentFutureRate = "3.1",
  installmentPermitDate = "",
  installmentElect2020 = false,
  installmentOptOut2023 = false,
  splitPaymentEnabled = false,
  splitPaymentAmount = "",
  paymentInKindEnabled = false,
  paymentInKindIneligibleAmount = "",
  paymentInKindLaterIneligibleAmount = "",
  paymentInKindRequestedAmount = "",
  paymentInKindApplicationDate: paymentInKindDateInput = "",
  lateFilingDate = "",
  isUnfiled = false,
  paymentInKindSecurities,
  decedentType = "resident",
  legacyFuneralDebt,
}: InheritanceTaxResultViewProps) {
  const [showValuation, setShowValuation] = useState(false);
  const [pdfBusy, setPdfBusy] = useState(false);
  // 결과 화면·인쇄 선택·PDF는 엔진에 간 활성 모드 자산만 본다 — 간편평가에 남은 V2 별지를 찍지 않는다 (U-05)
  const estateItems = useMemo(() => formEstateItems?.map(resolveActiveUnlistedValuation), [formEstateItems]);
  // 선택 항목 PDF 다운로드 — 클라이언트 react-pdf 생성(로컬 result 기준, savedId 비의존).
  async function handlePrintPdf(pdfSections: string[]) {
    if (pdfSections.length === 0) return;
    setPdfBusy(true);
    try {
      await generateResultPdf({
        taxType: "inheritance",
        taxTypeLabel: "상속세",
        resultData: result as unknown as Record<string, unknown>,
        // 별지(비상장 부표3·상장·9호·부표2)·상속인별 집계·건물 기준시가는 inputData에서만 재산·상속인을 읽는다(U-12).
        inputData: buildInheritancePdfInputData({
          heirs, estateItems, debtItems, priorGifts, exemptions, deathDate, familyBusinessInput,
          decedentName, decedentResidentNumber, decedentAddress, legacyFuneralDebt,
          splitPaymentFilingAmount: ff9SplitPaymentAmount,
          splitPaymentNote: ff9SplitPaymentNote,
          installmentFilingAmount: ff9InstallmentAmount,
          paymentInKindFilingAmount,
          paymentInKindNote,
          installmentApplication: besshi11 ?? undefined,
          collateralForm: collateralForm ?? undefined,
        }),
        selectedSectionIds: pdfSections,
        filename: `상속세_계산결과_${formatIsoStamp()}.pdf`,
      });
    } catch {
      alert("PDF 생성에 실패했습니다. 잠시 후 다시 시도해 주세요.");
    } finally {
      setPdfBusy(false);
    }
  }

  // 선택 출력 — 기본 전체 미선택 (사용자가 필요한 항목만 추가). 제네릭 패널 정합 위해 string Set.
  const [selectedPrintIds, setSelectedPrintIds] = useState<Set<string>>(
    () => new Set()
  );

  // 파생 계산 로직 (순수 props 의존) — 800줄 정책에 따라 훅으로 분리
  const {
    hasDebtOrCollateral,
    availablePrintIds,
    debtItemsWithCollateral,
    paymentInKindFilingAmount,
    paymentInKindNote,
    paymentInKindApplicationDate,
    splitDueDates,
    assetNameById,
  } = useInheritanceResultDerived({
    result,
    heirs,
    debtItems,
    estateItems,
    priorGifts,
    deathDate,
    decedentType,
    installmentEnabled,
    paymentInKindEnabled,
    paymentInKindIneligibleAmount,
    paymentInKindLaterIneligibleAmount,
    paymentInKindRequestedAmount,
    paymentInKindApplicationDate: paymentInKindDateInput,
    lateFilingDate,
    isUnfiled,
  });

  // 별지9호 ㊹ 분납액 — 화면 서식과 PDF가 같은 값을 쓴다. 분납 카드와 같은 한도 조정값(빈칸이면 최대 분납액,
  // 연부연납 ON이면 분납 없음 — RO2612 view-inheritance-02). 한도 초과 입력은 ⑧에서 계산 단계에 막는다.
  // 기준 = §70①에 따라 납부할 금액(결정세액 − §74 징수유예 − ㊸ 물납 신청액) — 분납 카드·인쇄 게이트·⑧과 같은 헬퍼.
  const splitBaseOpts = { paymentInKindRequested: paymentInKindFilingAmount };
  const splitBaseTax = inheritancePayableBaseTax(result, splitBaseOpts);
  const ff9SplitPaymentAmount = inheritanceSplitPaymentFilingAmount(splitBaseTax, {
    installmentEnabled,
    splitPaymentEnabled,
    splitPaymentAmount,
    deathDate,
    decedentType,
    foreignAddressHeir: result.foreignAddressHeir,
    lateFilingDate,
  });
  // ㊹을 비운 이유(기한 후 신고) — 별지9호 「신고서 항목 주석」
  const ff9SplitPaymentNote = lateFilingSplitBlockReason(lateFilingDate);
  // 별지9호 ㊷ 연부연납 — 연부연납 일정표 카드와 같은 조립·같은 입력(신고기한 납부분을 뺀 허가 총세액)
  const installmentSurchargeElections = {
    elect2020Amendment: installmentElect2020,
    optOut2023Split: installmentOptOut2023,
  };
  const ff9InstallmentAmount = inheritanceInstallmentFilingAmount(result, {
    enabled: installmentEnabled,
    years: installmentYears,
    futureRate: installmentFutureRate,
    permitDate: installmentPermitDate,
    surchargeElections: installmentSurchargeElections,
    deathDate,
    decedentType,
    familyBusiness: installmentFb,
    paymentInKindAmount: paymentInKindFilingAmount,
  });

  // 별지 제11호서식 — 연부연납 일정표 카드와 같은 조립. 화면·인쇄 목록·PDF가 이 값 하나를 쓴다
  const installmentForms = buildInstallmentForms({
    enabled: installmentEnabled,
    years: installmentYears,
    futureRate: installmentFutureRate,
    permitDate: installmentPermitDate,
    surchargeElections: installmentSurchargeElections,
    deathDate,
    decedentType,
    familyBusiness: installmentFb,
    paymentInKindAmount: paymentInKindFilingAmount,
    result,
    heirs: heirs ?? [],
    decedentName,
    decedentResidentNumber,
    estateItems,
    familyBusinessInput,
  }, installmentCollateral);
  const { besshi11, collateralForm } = installmentForms;
  const printIds = installmentForms.printIds.length > 0 ? new Set([...availablePrintIds, ...installmentForms.printIds]) : availablePrintIds;

  const besshiFb2 = buildBesshi1Buppyo2Data(result, estateItems, familyBusinessInput, deathDate);
  const besshi8 = buildBesshi8Data(estateItems, heirs, deathDate);

  // 기한 내 신고가 아니고 공제 합계가 0원이면 세액공제 카드가 없다 — 신고세액공제 0원 사유를 과세 요약에 적는다(세액공제 리뷰 N-62)
  // 판정은 집계표 ⑭ 라벨과 같은 계산 단계 라벨 — isFiledOnTime echo가 없는 옛 이력도 같게 나온다
  const filingCreditNote =
    !hasTaxCreditContent(result.creditDetail) &&
    result.creditDetail?.breakdown?.some((s) => s.label === FILING_CREDIT_NOT_ON_TIME_LABEL) &&
    (result.creditDetail.totalComputedTaxWithSurcharge ?? result.computedTax) > 0
      ? filingCreditZeroReason(result.creditDetail, true)
      : null;

  return (
    <div className="space-y-5">
      {/* 출력 항목 선택 패널 (선택 항목만 인쇄·PDF) */}
      <PrintSelectionPanel
        allGroups={INHERITANCE_PRINT_SECTIONS}
        selectedIds={selectedPrintIds}
        availableIds={printIds}
        onChange={setSelectedPrintIds}
        onPrintPdf={handlePrintPdf}
        pdfReady={true}
        pdfBusy={pdfBusy}
      />

      {/* 핵심 결과 카드 제거 (2026-06-13) — 아래 "상속세 과세 요약"이 결정세액·산출세액·
          세액공제를 더 상세히 제공하여 중복. PDF(ResultPdfDocument)는 결정세액 자체 보유. */}

      {/* 과세 요약 */}
      <PrintSection id="tax-summary" selectedIds={selectedPrintIds}>
        <InheritanceTaxSummaryCard result={result} />
        {filingCreditNote && (
          <ToneCard tone="amber" className="mt-2 py-2">
            <p data-testid="filing-credit-zero-note" className="text-xs">{filingCreditNote}</p>
          </ToneCard>
        )}
      </PrintSection>

      {/* §74 지정문화유산 등 징수유예 */}
      {hasCulturalDeferralContent(result) && (
        <PrintSection id="cultural-heritage-deferral" selectedIds={selectedPrintIds}>
          <CulturalHeritageDeferralCard result={result} />
        </PrintSection>
      )}

      {/* 세액공제 상세 — §29·§30·§69 산출근거 ▼펼침 (§28 증여세액공제는 AllocationBreakdownSection이 담당) */}
      {hasTaxCreditContent(result.creditDetail) && (
        <PrintSection id="tax-credit" selectedIds={selectedPrintIds}>
          <TaxCreditBreakdownCard
            credit={result.creditDetail}
            taxBeforeCredit={
              result.creditDetail.totalComputedTaxWithSurcharge ?? result.computedTax
            }
            computedTax={result.computedTax}
            corporateExemption={result.corporateExemption?.amount ?? 0}
            culturalDeferral={result.creditDetail.filingCreditCulturalDeferral ?? 0}
            isInheritance
          />
        </PrintSection>
      )}

      {/* §27 세대생략 할증 산식: ⑧ 세대생략 가산액 펼침 내부로 통합 (AllocationBreakdownSection) */}

      {/* 상속개시자료 요약 — 4표 (Table A·B·C·D) — 사전증여재산 명세 바로 위 */}
      {heirs && heirs.length > 0 && (
        <PrintSection id="source-data" selectedIds={selectedPrintIds}>
          <SourceDataSummarySection
            deathDate={deathDate}
            heirs={heirs}
            estateItems={estateItems}
            presumedItems={presumedItems}
            presumedResultItems={result.presumedInheritanceDetail?.items}
            presumedTotal={result.presumedInheritanceDetail?.total}
            debtItems={debtItemsWithCollateral}
            priorGifts={priorGifts}
          />
        </PrintSection>
      )}

      {/* 사전증여재산 명세 */}
      {priorGifts && priorGifts.length > 0 && deathDate && (
        <PrintSection id="prior-gift-filing" selectedIds={selectedPrintIds}>
          <InheritanceFilingFormTable
            priorGifts={priorGifts}
            heirs={heirs}
            priorGiftAggregated={result.priorGiftAggregated}
            deathDate={deathDate}
          />
        </PrintSection>
      )}

      {/* 영리법인 사전증여 §28 공제 · 유증 §3의2① 면제 — 산출 요약 (부표 5 서식은 아래 별지 영역) */}
      {result.corporateExemption && result.corporateExemption.amount > 0 && (
        <PrintSection id="corporate-exemption" selectedIds={selectedPrintIds}>
          <CorporateExemptionSection
            corporateExemption={result.corporateExemption}
            deathDate={result.appliedLawDate}
          />
        </PrintSection>
      )}

      {/* 비과세 적용 내역 (금양임야·묘토 면적/금액 한도·족보 — 상증령 §8③) */}
      {result.exemptionDetail && result.exemptionDetail.itemResults.length > 0 && (
        <PrintSection id="exemption-detail" selectedIds={selectedPrintIds}>
          <ExemptionSummaryCard
            result={result.exemptionDetail}
            itemResults={result.exemptionDetail.itemResults}
          />
        </PrintSection>
      )}

      {/* 채무·공과·장례비 협의분할 결과 카드 — debtItems 없이 §14 담보채무만 있어도 표시 */}
      {result.heirAllocationResult &&
        hasDebtOrCollateral &&
        heirs &&
        heirs.length > 0 && (
          <PrintSection id="debt-allocation" selectedIds={selectedPrintIds}>
            <DebtAllocationResultCard
              debtItems={debtItems ?? []}
              heirAllocationResult={result.heirAllocationResult}
              heirs={heirs}
              collateralDebtDetail={result.collateralDebtDetail}
              decedentType={result.decedentType ?? decedentType}
              deathDate={result.appliedLawDate}
            />
          </PrintSection>
        )}

      {/* 상속인별 상속세부담액 집계 표 */}
      {result.heirAllocationResult && heirs && heirs.length > 0 && (
        <PrintSection id="heir-allocation-summary" selectedIds={selectedPrintIds}>
          <HeirAllocationSummaryTable result={result} heirs={heirs} />
        </PrintSection>
      )}

      {/* 상속공제 상세 내역 (U1 분리 → DeductionBreakdownSection) */}
      <PrintSection id="deduction-breakdown" selectedIds={selectedPrintIds}>
        <DeductionBreakdownSection
          result={result}
          estateItems={estateItems}
          debtItems={debtItems}
          heirs={heirs}
          familyBusinessHeirId={familyBusinessInput?.heirId}
          deathDate={deathDate}
        />
      </PrintSection>

      {/* 상속세 산출세액·증여세액공제 계산 근거 (배부 6항목 펼침) */}
      {result.heirAllocationResult && heirs && heirs.length > 0 && (
        <PrintSection id="allocation-breakdown" selectedIds={selectedPrintIds}>
          <AllocationBreakdownSection result={result} heirs={heirs} />
        </PrintSection>
      )}

      {/* 별지 제9호서식 상속세과세표준신고 및 자진납부계산서 (앞쪽) */}
      {heirs && heirs.length > 0 && (
        <PrintSection id="filing-form-9" selectedIds={selectedPrintIds}>
          <FilingForm9CoverSection
            result={result}
            heirs={heirs}
            deathDate={deathDate}
            decedentName={decedentName}
            decedentResidentNumber={decedentResidentNumber}
            decedentAddress={decedentAddress}
            splitPaymentAmount={ff9SplitPaymentAmount}
            splitPaymentNote={ff9SplitPaymentNote}
            paymentInKindAmount={paymentInKindFilingAmount}
            paymentInKindNote={paymentInKindNote}
            installmentFilingAmount={ff9InstallmentAmount}
          />
        </PrintSection>
      )}

      {/* 별지 제9호서식 부표 1 — 상속세과세가액계산명세서 (A4 가로) */}
      {heirs && availablePrintIds.has("besshi-buppyo-1") && (
        <PrintSection id="besshi-buppyo-1" selectedIds={selectedPrintIds}>
          <BesshiBuppyo1Section
            result={result}
            heirs={heirs}
            estateItems={estateItems ?? []}
            priorGifts={priorGifts ?? []}
            debtItems={debtItems}
            legacyFuneralDebt={legacyFuneralDebt}
            deathDate={deathDate}
          />
        </PrintSection>
      )}

      {/* 별지 제9호서식 부표 2 — 상속인별 상속재산 및 평가명세서 (A4 가로, 상속인별 N장) */}
      {heirs && availablePrintIds.has("besshi-buppyo-2") && (
          <PrintSection id="besshi-buppyo-2" selectedIds={selectedPrintIds}>
            <BesshiBuppyo2Section
              result={result}
              heirs={heirs}
              estateItems={estateItems}
              priorGifts={priorGifts}
              exemptions={exemptions}
              deathDate={deathDate}
            />
          </PrintSection>
        )}

      {/* 채무·공과금·장례비·상속공제 명세 (부표3·별지5호·별지1호) */}
      {result.deductionDetail && (
        <PrintSection id="deduction-besshi" selectedIds={selectedPrintIds}>
          <DeductionBesshiFormsSection
            result={result}
            heirs={heirs}
            debtItems={debtItems}
            legacyFuneralDebt={legacyFuneralDebt}
            estateItems={estateItems}
            familyBusinessInput={familyBusinessInput}
            deathDate={deathDate}
            decedentName={decedentName}
            decedentResidentNumber={decedentResidentNumber}
          />
        </PrintSection>
      )}

      {/* 별지 제1호서식 부표 1 — 가업상속재산명세서 (A4 세로) */}
      {availablePrintIds.has("besshi-1-buppyo-1") && (
        <PrintSection id="besshi-1-buppyo-1" selectedIds={selectedPrintIds}>
          <BesshiFb1Buppyo1Section
            result={result}
            estateItems={estateItems}
            familyBusiness={familyBusinessInput}
            deathDate={deathDate}
          />
        </PrintSection>
      )}

      {/* 별지 제1호서식 부표 2 — 가업용 자산 명세 (A4 세로) */}
      {besshiFb2 && (
        <PrintSection id="besshi-1-buppyo-2" selectedIds={selectedPrintIds}>
          <BesshiFb1Buppyo2Section data={besshiFb2} deathDate={deathDate} />
        </PrintSection>
      )}

      {/* 별지 제9호서식 부표 8 — 서화·골동품 등 상속재산 명세서 (A4 세로) */}
      {besshi8 && (
        <PrintSection id="besshi-buppyo-8" selectedIds={selectedPrintIds}>
          <BesshiBuppyo8Section data={besshi8} deathDate={deathDate} />
        </PrintSection>
      )}

      {/* 별지 제9호서식 부표 3의2 — 배우자 상속공제 명세서 (A4 세로) */}
      {heirs && availablePrintIds.has("besshi-buppyo-3-2") && (
        <PrintSection id="besshi-buppyo-3-2" selectedIds={selectedPrintIds}>
          <BesshiBuppyo32Section
            result={result}
            heirs={heirs}
            estateItems={estateItems ?? []}
            priorGifts={priorGifts ?? []}
            debtItems={debtItems}
            legacyFuneralDebt={legacyFuneralDebt}
            deathDate={deathDate}
          />
        </PrintSection>
      )}

      {/* 별지 제9호서식 부표 4 — 상속개시전 처분재산·채무 사용처 소명 (갑·을, A4 가로) */}
      {result.presumedInheritanceDetail && (
        <PrintSection id="besshi-buppyo-4" selectedIds={selectedPrintIds}>
          <BesshiBuppyo4Section result={result} deathDate={deathDate} />
        </PrintSection>
      )}

      {/* 별지 제9호서식 부표 5 — 영리법인 상속세 면제 및 납부 명세서 (A4 세로, 법인별 1장) */}
      {heirs && availablePrintIds.has("besshi-buppyo-5") && (
        <PrintSection id="besshi-buppyo-5" selectedIds={selectedPrintIds}>
          <BesshiBuppyo5Section result={result} heirs={heirs} deathDate={deathDate} />
        </PrintSection>
      )}

      {/* 사후관리 안내 — 배우자 분할기한 §19② · 영농 §18의3④ · 공익법인 출연 §48②1호 · 가업 §18의2⑤ */}
      <InheritancePostMgmtNotices result={result} deathDate={deathDate} filingDeadline={splitDueDates?.filing} />

      {/* 재산 평가 내역 — 상속재산 0건(추정상속재산만)이면 실을 것이 없다 */}
      {availablePrintIds.has("valuation-detail") && (
      <PrintSection id="valuation-detail" selectedIds={selectedPrintIds}>
      <div className="border rounded-xl overflow-hidden print:break-inside-avoid">
        <button
          type="button"
          onClick={() => setShowValuation((v) => !v)}
          className="w-full flex items-center justify-between px-4 py-3 bg-muted/30 hover:bg-muted/50 transition-colors text-sm font-medium"
        >
          <span>재산 평가 내역 ({result.valuationResults.length}건)</span>
          <span className={expandToggleClass("slate")}>{expandToggleLabel(showValuation)}</span>
        </button>
        {/* 인쇄 시 자동 펼침 (print-only-css-toggle) — 언마운트하면 인쇄물이 빈 껍데기가 된다.
            같은 결과뷰의 형제 8곳이 이미 이 패턴이다(HeirAllocationSummaryTable 등). (IG-071) */}
        <div className={showValuation ? "" : "hidden print:block"}>
          <div className="divide-y divide-border text-xs">
            {result.valuationResults.map((vr, i) => (
              <div key={i} className="px-4 py-2.5 space-y-0.5">
                <div className="flex justify-between font-medium text-sm">
                  <span>{assetNameById.get(vr.estateItemId) ?? "재산"}</span>
                  <span>{formatKRW(vr.valuatedAmount)}</span>
                </div>
                <p className="text-gray-600 dark:text-gray-400">
                  평가방법:{" "}
                  {{
                    market_value: "시가",
                    appraisal: "감정평가",
                    standard_price: "보충적 평가",
                    similar_sales: "유사매매사례",
                    acquisition_cost: "취득가액",
                    book_value: "장부가액",
                    deposit_statutory: "예금·적금 법정평가",
                    crypto_statutory: "가상자산 법정평가",
                    collective_investment_statutory: "집합투자증권 기준가격",
                  }[vr.method]}
                </p>
                {/* 전환사채등(§58의2)은 method가 standard_price라 category로 가른다 — 1호가목·2호다목 등 큰 가액 비교 근거 */}
                {(vr.method === "deposit_statutory" ||
                  vr.method === "collective_investment_statutory" ||
                  estateItems?.find((it) => it.id === vr.estateItemId)?.category === "convertible_bond" ||
                  vr.intangibleSchedule != null) &&
                  vr.breakdown.length > 0 && (
                  <div className="mt-1 space-y-0.5" data-testid="valuation-breakdown">
                    {vr.breakdown.map((bd, k) => (
                      <div key={k} className="flex justify-between gap-3 text-gray-600 dark:text-gray-400">
                        <span>{bd.label}</span>
                        <span className="text-right font-mono tabular-nums whitespace-nowrap">{formatKRW(bd.amount)}</span>
                      </div>
                    ))}
                    {vr.intangibleSchedule && <IntangibleScheduleTable schedule={vr.intangibleSchedule} />}
                  </div>
                )}
                {vr.warnings.map((w, j) => (
                  <p key={j} className="text-amber-700 dark:text-amber-400">
                    {w}
                  </p>
                ))}
              </div>
            ))}
          </div>
        </div>
      </div>
      </PrintSection>
      )}

      {/* 건물 기준시가 계산서 (모달 스냅샷 재유도 — 스냅샷 있을 때만 렌더) */}
      <PrintSection id="building-std-report" selectedIds={selectedPrintIds}>
        <BuildingStdPriceReportSection inputData={{ estateItems }} />
      </PrintSection>

      {/* 비상장주식 별지 부표3 출력 (정식평가 V2 자산) */}
      {estateItems && (
        <PrintSection id="unlisted-stock-besshi" selectedIds={selectedPrintIds}>
          <UnlistedStockBesshiResultSection estateItems={estateItems} valuationDate={deathDate} />
        </PrintSection>
      )}

      {/* 비상장주식 평가조서 (간편평가 — 보충적 평가 자산) */}
      {estateItems && (
        <PrintSection id="unlisted-stock-simple" selectedIds={selectedPrintIds}>
          <UnlistedStockSimpleValuationSection estateItems={estateItems} valuationDate={deathDate} />
        </PrintSection>
      )}

      {/* 상장주식 평가조서(갑·을) 출력 */}
      {estateItems && (
        <PrintSection id="listed-stock-besshi" selectedIds={selectedPrintIds}>
          <ListedStockBesshiResultSection
            estateItems={estateItems}
            valuationDate={deathDate}
          />
        </PrintSection>
      )}

      {/* 연부연납 일정표 (§71·§72) */}
      <PrintSection id="installment-guide" selectedIds={selectedPrintIds}>
        <InstallmentScheduleCard
          result={result}
          deathDate={deathDate}
          enabled={installmentEnabled}
          years={installmentYears}
          familyBusiness={installmentFb}
          paymentInKindAmount={paymentInKindFilingAmount}
          futureRate={installmentFutureRate}
          permitDate={installmentPermitDate}
          surchargeElections={installmentSurchargeElections}
          decedentType={decedentType}
          lateFilingDate={lateFilingDate}
        />
      </PrintSection>

      <InstallmentFormSections forms={installmentForms} selectedIds={selectedPrintIds} deathDate={deathDate} />

      {/* 분납 일정 (§70②) — 연부연납과 배타 */}
      {!installmentEnabled && (
        <PrintSection id="split-payment" selectedIds={selectedPrintIds}>
          <SplitPaymentCard
            finalTax={splitBaseTax}
            // 가산세(㊴+㊵) = totalPayableWithPenalty − 결정세액. 가산세가 0이면 엔진이 키를 싣지 않는다 → undefined 그대로(NaN 금지)
            totalPayableWithPenalty={
              result.totalPayableWithPenalty === undefined
                ? undefined
                : splitBaseTax + (result.totalPayableWithPenalty - result.finalTax)
            }
            baseLabel={inheritancePayableBaseLabel(result, splitBaseOpts)}
            notice={inheritanceSplitBaseNotice(result, splitBaseOpts)}
            filingDeadline={splitDueDates?.filing}
            installmentDueDate={splitDueDates?.installment}
            splitPaymentEnabled={splitPaymentEnabled}
            splitPaymentAmount={
              splitPaymentAmount ? parseAmount(splitPaymentAmount) : undefined
            }
            lateFilingDate={lateFilingDate}
            exemptedPayable={bequestCorporateExemptedPayable(result)}
          />
        </PrintSection>
      )}

      {/* 물납 안내 (§73) */}
      {paymentInKindEnabled && (
        <PrintSection id="payment-in-kind" selectedIds={selectedPrintIds}>
          <PaymentInKindCard
            result={result}
            estateItems={estateItems ?? []}
            decedentType={decedentType}
            enabled={paymentInKindEnabled}
            ineligibleAmount={parseAmount(paymentInKindIneligibleAmount)}
            laterIneligibleAmount={parseAmount(paymentInKindLaterIneligibleAmount)}
            requestedAmount={
              paymentInKindRequestedAmount
                ? parseAmount(paymentInKindRequestedAmount)
                : undefined
            }
            applicationDate={paymentInKindApplicationDate}
            deathDate={deathDate}
            acceptance={paymentInKindSecurities}
          />
        </PrintSection>
      )}

      {/* 주의 사항 — 엔진 경고 중 다른 카드에 이미 나오지 않는 것(빼는 규칙: lib/calc/inheritance-result-warnings.ts) */}
      {availablePrintIds.has("warnings") && (
        <PrintSection id="warnings" selectedIds={selectedPrintIds}>
          <InheritanceWarningsCard result={result} />
        </PrintSection>
      )}

      {/* 근거 조문 배지 모음 숨김 — 각 카드·산식에 조문 링크가 이미 노출됨 */}

      {/* 로그인 유도 */}
      {showLoginPrompt && <LoginPromptBanner />}

      {/* 면책고지 */}
      <DisclaimerBanner />

      {/* 입력 수정 — 결과에서 특정 입력 단계로 바로 이동(입력값 보존) */}
      {onEditStep && (
        <div
          className="rounded-md border border-border bg-muted/30 px-3 py-2 print:hidden"
          data-testid="result-edit-steps"
        >
          <p className="mb-1.5 text-caption text-muted-foreground">
            입력 단계로 돌아가 수정
          </p>
          <div className="flex flex-wrap gap-1.5">
            {INHERITANCE_STEPS.map((label, i) => (
              <button
                key={label}
                type="button"
                onClick={() => onEditStep(i)}
                className="rounded-full border border-border bg-background px-2.5 py-1 text-caption font-medium hover:bg-muted transition-colors"
              >
                {i + 1}. {label}
              </button>
            ))}
          </div>
        </div>
      )}

      {/* 버튼 — 입력 단계 네비게이션과 통일 (컴팩트 nav + 글자폭 CTA) */}
      <div className="flex items-center justify-between gap-2 print:hidden">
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
              양도세 결과뷰 3곳은 2026-09-05에 이미 이 버튼으로 옮겼다. (IG-075) */}
          <RestartFromScratchButton onReset={onReset} />
        </div>
      </div>
    </div>
  );
}

// ============================================================
// 하위 호환 re-export (FarmingDeductionDetail 타입 노출)
// ============================================================
export type { FarmingDeductionDetail };
