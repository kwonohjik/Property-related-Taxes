"use client";

/**
 * InheritanceTaxResultView — 상속세 계산 결과 화면 (#36)
 * 상속공제 상세 내역 섹션 → DeductionBreakdownSection 위임 (U1 분리)
 */

import { useState } from "react";
import { useMemo } from "react";
import { NavButton, CtaButton } from "@/components/calc/shared/WizardNav";
import { RestartFromScratchButton } from "@/components/calc/shared/RestartFromScratchButton";
import { generateResultPdf } from "@/lib/pdf/generate-result-pdf";
import { buildInheritancePdfInputData } from "@/lib/pdf/inheritance-gift-pdf-input";
import { formatIsoStamp } from "@/lib/utils/file-download";
import type { FarmingDeductionDetail } from "@/lib/tax-engine/types/inheritance-farming.types";
import { calcInheritanceFilingDeadline } from "@/lib/tax-engine/deductions/family-business-autoderive";
import { netTaxAfterCulturalDeferral } from "@/lib/tax-engine/inheritance-cultural-heritage-deferral";
import { formatKRW } from "@/components/calc/inputs/CurrencyInput";
import { SummaryRow } from "./SummaryRow";
import { DisclaimerBanner } from "@/components/calc/shared/DisclaimerBanner";
import { FilingPenaltyDetailCard } from "@/components/calc/results/shared/FilingPenaltyDetailCard";
import { LatePaymentPenaltyDetailCard } from "@/components/calc/results/shared/LatePaymentPenaltyDetailCard";
import { LoginPromptBanner } from "@/components/calc/shared/LoginPromptBanner";
import { HeirAllocationSummaryTable } from "@/components/calc/results/HeirAllocationSummaryTable";
import { FilingForm9CoverSection } from "@/components/calc/inheritance/filing-form-9/FilingForm9CoverSection";
import { BesshiBuppyo2Section } from "@/components/calc/inheritance/besshi-buppyo-2";
import { DeductionBesshiFormsSection } from "@/components/calc/inheritance/deduction-besshi";
import { InheritanceFilingFormTable } from "@/components/calc/results/InheritanceFilingFormTable";
import { CorporateExemptionSection } from "@/components/calc/results/CorporateExemptionSection";
import { ExemptionSummaryCard } from "@/components/calc/exemption/ExemptionSummaryCard";
import { DebtAllocationResultCard } from "@/components/calc/results/DebtAllocationResultCard";
import { UnlistedStockBesshiResultSection } from "@/components/calc/results/UnlistedStockBesshiResultSection";
import { UnlistedStockSimpleValuationSection } from "@/components/calc/results/UnlistedStockSimpleValuationSection";
import { ListedStockBesshiResultSection } from "@/components/calc/results/ListedStockBesshiResultSection";
import { SourceDataSummarySection } from "@/components/calc/results/source-summary/SourceDataSummarySection";
import { parseAmount } from "@/components/calc/inputs/CurrencyInput";
import { InstallmentScheduleCard } from "./installment/InstallmentScheduleCard";
import { PaymentInKindCard } from "./payment-in-kind/PaymentInKindCard";
import { SplitPaymentCard } from "./installment/SplitPaymentCard";
import { CulturalHeritageDeferralCard } from "./inheritance/CulturalHeritageDeferralCard";
import { PrintSelectionPanel } from "@/components/calc/results/PrintSelectionPanel";
import { PrintSection } from "@/components/calc/results/shared/PrintSection";
import { BuildingStdPriceReportSection } from "@/components/calc/results/BuildingStdPriceReportSection";
import { INHERITANCE_PRINT_SECTIONS } from "@/lib/print/inheritance-print-sections";
import { DeductionBreakdownSection } from "./deduction-breakdown/DeductionBreakdownSection";
import { AllocationBreakdownSection } from "./allocation-breakdown/AllocationBreakdownSection";
import { TaxCreditBreakdownCard } from "@/components/calc/TaxCreditBreakdownCard";
import { expandToggleClass, expandToggleLabel } from "./shared/ExpandToggleButton";
import { type InheritanceTaxResultViewProps } from "./InheritanceTaxResultView.types";
import { useInheritanceResultDerived } from "./useInheritanceResultDerived";
import { resolveActiveUnlistedValuation } from "@/lib/calc/unlisted-valuation-mode";
import { STEPS as INHERITANCE_STEPS } from "@/components/calc/inheritance/shared";
import { bequestCorporateExemptedPayable } from "@/lib/calc/filing-form-9-data";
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
  installmentYears = "5",
  installmentFamilyBusiness = false,
  installmentFbMode = "straight20",
  installmentFutureRate = "3.1",
  installmentPermitDate = "",
  installmentElect2020 = false,
  installmentOptOut2023 = false,
  splitPaymentEnabled = false,
  splitPaymentAmount = "",
  paymentInKindEnabled = false,
  paymentInKindIneligibleAmount = "",
  paymentInKindRequestedAmount = "",
  paymentInKindSecurities,
  decedentType = "resident",
}: InheritanceTaxResultViewProps) {
  const [showValuation, setShowValuation] = useState(false);
  const [pdfBusy, setPdfBusy] = useState(false);
  // 결과 화면·인쇄 선택·PDF는 엔진에 간 활성 모드 자산만 본다 — 간편평가에 남은 V2 별지를 찍지 않는다 (U-05)
  const estateItems = useMemo(() => formEstateItems?.map(resolveActiveUnlistedValuation), [formEstateItems]);
  // 별지9호 ㊹ 분납액 — 화면 서식과 PDF가 같은 값을 쓴다(연부연납 ON이면 분납 없음)
  const ff9SplitPaymentAmount =
    !installmentEnabled && splitPaymentEnabled && splitPaymentAmount ? parseAmount(splitPaymentAmount) : undefined;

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
          decedentName, decedentResidentNumber, decedentAddress,
          splitPaymentFilingAmount: ff9SplitPaymentAmount,
          paymentInKindFilingAmount,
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
    paymentInKindRequestedAmount,
  });

  // 영리법인 차감 = 사전증여 §28 증여세액공제(상속증여세과-544) + 유증 §3의2② 면제
  const corpPriorCredit = result.corporateExemption?.priorGiftCreditAmount ?? 0;
  const corpBequestExempt = (result.corporateExemption?.amount ?? 0) - corpPriorCredit;
  return (
    <div className="space-y-5">
      {/* 출력 항목 선택 패널 (선택 항목만 인쇄·PDF) */}
      <PrintSelectionPanel
        allGroups={INHERITANCE_PRINT_SECTIONS}
        selectedIds={selectedPrintIds}
        availableIds={availablePrintIds}
        onChange={setSelectedPrintIds}
        onPrintPdf={handlePrintPdf}
        pdfReady={true}
        pdfBusy={pdfBusy}
      />

      {/* 핵심 결과 카드 제거 (2026-06-13) — 아래 "상속세 과세 요약"이 결정세액·산출세액·
          세액공제를 더 상세히 제공하여 중복. PDF(ResultPdfDocument)는 결정세액 자체 보유. */}

      {/* 과세 요약 */}
      <PrintSection id="tax-summary" selectedIds={selectedPrintIds}>
      <div className="border rounded-xl overflow-hidden">
        <div className="bg-muted/30 px-4 py-3">
          <h3 className="text-sm font-semibold">상속세 과세 요약</h3>
        </div>
        <div className="divide-y divide-border">
          <SummaryRow label="상속재산 평가액" value={formatKRW(result.grossEstateValue)} />
          {/* §15 추정상속재산 — 과세가액에 더해지므로 행이 없으면 요약 행 합계가 과세가액과 어긋난다 */}
          {(result.presumedInheritanceDetail?.total ?? 0) > 0 && (
            <SummaryRow
              label="추정상속재산 합산"
              value={`+ ${formatKRW(result.presumedInheritanceDetail?.total ?? 0)}`}
              sub
            />
          )}
          {result.exemptAmount > 0 &&
            (() => {
              // 과세가액 불산입(§16·§17)이 있으면 비과세/불산입 2행 분리 (작업1)
              const ni = result.exemptionDetail?.notIncludedTotal ?? 0;
              const nt = result.exemptionDetail?.nonTaxableTotal ?? 0;
              if (ni > 0) {
                return (
                  <>
                    {nt > 0 && (
                      <SummaryRow label="비과세 차감" value={`- ${formatKRW(nt)}`} sub deduction />
                    )}
                    <SummaryRow
                      label="과세가액 불산입 차감"
                      value={`- ${formatKRW(ni)}`}
                      sub
                      deduction
                    />
                  </>
                );
              }
              return (
                <SummaryRow label="비과세 차감" value={`- ${formatKRW(result.exemptAmount)}`} sub deduction />
              );
            })()}
          {result.deductedBeforeAggregation > 0 && (
            <SummaryRow
              label="장례비·채무 차감"
              value={`- ${formatKRW(result.deductedBeforeAggregation)}`}
              sub
              deduction
            />
          )}
          {result.priorGiftAggregated > 0 && (
            <SummaryRow
              label="사전증여재산 합산"
              value={`+ ${formatKRW(result.priorGiftAggregated)}`}
              sub
            />
          )}
          <SummaryRow label="상속세 과세가액" value={formatKRW(result.taxableEstateValue)} highlight />
          <SummaryRow label="상속공제 합계" value={`- ${formatKRW(result.totalDeduction)}`} sub deduction />
          {(result.appraisalFeeDeduction ?? 0) > 0 && (
            <SummaryRow
              label="감정평가수수료 공제"
              value={`- ${formatKRW(result.appraisalFeeDeduction ?? 0)}`}
              sub
              deduction
            />
          )}
          <SummaryRow label="과세표준" value={formatKRW(result.taxBase)} highlight />
          <SummaryRow label="산출세액 (누진세율)" value={formatKRW(result.computedTax)} />
          {result.generationSkipSurcharge > 0 && (
            <SummaryRow
              label="세대생략 할증 (30% / 40%)"
              value={`+ ${formatKRW(result.generationSkipSurcharge)}`}
            />
          )}
          {corpPriorCredit > 0 && (
            <SummaryRow label="영리법인 사전증여 증여세액공제 (§28)" value={`- ${formatKRW(corpPriorCredit)}`} deduction />
          )}
          {corpBequestExempt > 0 && (
            <SummaryRow label="영리법인 면제 (§3의2②)" value={`- ${formatKRW(corpBequestExempt)}`} deduction />
          )}
          {result.totalTaxCredit > 0 && (
            <SummaryRow
              label="세액공제"
              value={`- ${formatKRW(result.totalTaxCredit)}`}
              deduction
            />
          )}
          <SummaryRow label="결정세액" value={formatKRW(result.finalTax)} highlight />
          {bequestCorporateExemptedPayable(result) > 0 && (
            // Q-1(2026-11-30): 결정세액에 넣지 않고 따로 보인다 — 영리법인 유증 §3의2② 지분상당액(별지9호 ㊱)
            <SummaryRow
              label="면제분 납부세액 — 영리법인 주주인 상속인·직계비속 별도 납부 (별지9호 ㊱)"
              value={formatKRW(bequestCorporateExemptedPayable(result))}
              sub
            />
          )}
          {(result.culturalHeritageDeferredTax ?? 0) > 0 && (
            <>
              <SummaryRow
                label="문화유산 등 징수유예 (§74)"
                value={`- ${formatKRW(result.culturalHeritageDeferredTax ?? 0)}`}
                sub
                deduction
              />
              <SummaryRow
                label="납부할세액 (징수유예 차감)"
                // H-51: 징수유예(산출세액 기준)가 결정세액 초과 시 음수 방지 — 별지9호 ㊶(b41)와 정합, 납부세액 0 하한
                value={formatKRW(
                  netTaxAfterCulturalDeferral(
                    result.finalTax,
                    result.culturalHeritageDeferredTax,
                  ),
                )}
                highlight
              />
            </>
          )}
          {/**
           * 🔴 G-07 B1: 신고불성실가산세 — 「국세기본법」 §47의2·§47의3. **신고 단위 1회**다
           * (상속인별 안분 아님). `finalTax`(결정세액)는 불변이고 총 납부세액을 따로 낸다.
           */}
          {/* 게이트를 «가산세 종류별»로 나눈다 (IG-070).
              종전에는 두 행이 `underreportPenalty > 0` 하나에 함께 묶여 있어, 기한 내 정확히
              신고했지만 납부만 늦은 경우(신고불성실 0 · 납부지연 >0) 요약이 «결정세액»에서
              끝났다 — 사용자가 그 숫자를 실제 납부액으로 오인한다(별지9호 ㊶에 해당하는 값). */}
          {(result.underreportPenalty ?? 0) > 0 && (
            <SummaryRow
              label="신고불성실가산세 (국세기본법 §47의2·§47의3)"
              value={`+ ${formatKRW(result.underreportPenalty ?? 0)}`}
              sub
            />
          )}
          {(result.latePaymentPenalty ?? 0) > 0 && (
            <SummaryRow
              label="납부지연가산세 (국세기본법 §47의4)"
              value={`+ ${formatKRW(result.latePaymentPenalty ?? 0)}`}
              sub
            />
          )}
          {((result.underreportPenalty ?? 0) > 0 ||
            (result.latePaymentPenalty ?? 0) > 0) && (
            <SummaryRow
              label="총 납부세액 (결정세액 + 가산세)"
              value={formatKRW(result.totalPayableWithPenalty ?? result.finalTax)}
              highlight
            />
          )}
        </div>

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
      </div>
      </PrintSection>

      {/* §74 지정문화유산 등 징수유예 */}
      {(result.culturalHeritageDeferredTax ?? 0) > 0 && (
        <PrintSection id="cultural-heritage-deferral" selectedIds={selectedPrintIds}>
          <CulturalHeritageDeferralCard result={result} />
        </PrintSection>
      )}

      {/* 세액공제 상세 — §29·§30·§69 산출근거 ▼펼침 (§28 증여세액공제는 AllocationBreakdownSection이 담당) */}
      {result.totalTaxCredit > 0 && (
        <PrintSection id="tax-credit" selectedIds={selectedPrintIds}>
          <TaxCreditBreakdownCard
            credit={result.creditDetail}
            taxBeforeCredit={
              result.creditDetail.totalComputedTaxWithSurcharge ?? result.computedTax
            }
            computedTax={result.computedTax}
            corporateExemption={result.corporateExemption?.amount ?? 0}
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

      {/* 영리법인 사전증여 §28 공제 · 유증 §3의2② 면제 — 산출 요약 + 부표 5(유증분) 단일 섹션 */}
      {result.corporateExemption && result.corporateExemption.amount > 0 && (
        <PrintSection id="corporate-exemption" selectedIds={selectedPrintIds}>
          <CorporateExemptionSection
            corporateExemption={result.corporateExemption}
            heirs={heirs}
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
      {result.heirAllocationResult && heirs && heirs.length > 0 && (
        <PrintSection id="filing-form-9" selectedIds={selectedPrintIds}>
          <FilingForm9CoverSection
            result={result}
            heirs={heirs}
            deathDate={deathDate}
            decedentName={decedentName}
            decedentResidentNumber={decedentResidentNumber}
            decedentAddress={decedentAddress}
            splitPaymentAmount={ff9SplitPaymentAmount}
            paymentInKindAmount={paymentInKindFilingAmount}
          />
        </PrintSection>
      )}

      {/* 별지 제9호서식 부표 2 — 상속인별 상속재산 및 평가명세서 (A4 가로, 상속인별 N장) */}
      {result.heirAllocationResult &&
        heirs &&
        heirs.length > 0 &&
        (estateItems || priorGifts) && (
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
            estateItems={estateItems}
            familyBusinessInput={familyBusinessInput}
            deathDate={deathDate}
            decedentName={decedentName}
            decedentResidentNumber={decedentResidentNumber}
          />
        </PrintSection>
      )}

      {/* 영농상속공제 사후관리 안내 */}
      {result.deductionDetail.farmingDeduction > 0 && (
        <div className="rounded-md border border-blue-200 bg-blue-50/40 dark:bg-blue-950/20 dark:border-blue-800 p-3 space-y-2 print:hidden">
          <p className="text-xs font-semibold text-blue-800 dark:text-blue-200">
            영농상속공제 사후관리 안내 (§18의3④ + §16⑦⑧)
          </p>
          <p className="text-caption text-blue-700 dark:text-blue-300">
            상속개시일부터 5년 이내 영농상속재산을 처분하거나 영농 종사를 중단하면
            공제받은 금액 100%가 추징되고 이자상당액이 가산됩니다. 조세포탈·회계부정 형 확정 시 5년 무관 추징.
          </p>
          <a
            href={`/calc/inheritance-postmgmt?originalDeduction=${result.deductionDetail.farmingDeduction}&baseTaxable=${result.taxBase}${deathDate ? `&deathDate=${deathDate}&filingDeadline=${calcInheritanceFilingDeadline(deathDate)}` : ""}`}
            className="inline-block text-xs font-medium text-blue-700 dark:text-blue-300 underline hover:text-blue-900 dark:hover:text-blue-100"
          >
            → 사후관리 추징 시뮬레이터 진입
          </a>
        </div>
      )}

      {/* 공익법인 출연재산 사후관리 안내 (§48②1호 + 상증령 §40①1호) —
          출연이 실제로 인정된 경우에만 노출한다. 납세의무자가 **공익법인등 본인**이라
          상속인의 결정세액과는 무관하지만, 3년 사후관리 위반 시 공익법인이 증여세를 부담한다. */}
      {(() => {
        const pi = result.exemptionDetail?.itemResults.find(
          (r) => r.ruleId === "inh_public_interest" && r.exemptAmount > 0,
        );
        if (!pi) return null;
        return (
          <div className="rounded-md border border-blue-200 bg-blue-50/40 dark:bg-blue-950/20 dark:border-blue-800 p-3 space-y-2 print:hidden">
            <p className="text-xs font-semibold text-blue-800 dark:text-blue-200">
              공익법인 출연재산 사후관리 안내 (§48②1호)
            </p>
            <p className="text-caption text-blue-700 dark:text-blue-300">
              출연받은 날부터 3년 이내에 직접 공익목적사업 등에 사용하지 않거나 용도 외에 사용하면,
              그 가액을 <b>공익법인등이 증여받은 것으로 보아 즉시 증여세</b>가 부과됩니다.
              부득이한 사유를 보고하고 사유가 없어진 날부터 1년 이내에 사용하면 제외됩니다(같은 호 단서).
            </p>
            <a
              href={`/calc/public-interest-postmgmt?donatedValue=${pi.exemptAmount}`}
              className="inline-block text-xs font-medium text-blue-700 dark:text-blue-300 underline hover:text-blue-900 dark:hover:text-blue-100"
            >
              → 사후관리 추징 시뮬레이터 진입
            </a>
          </div>
        );
      })()}

      {/* 가업상속공제 사후관리 안내 (§18의2⑤ + §15⑮⑯) */}
      {result.familyBusinessPostMgmtMeta && (
        <div className="rounded-md border border-blue-200 bg-blue-50/40 dark:bg-blue-950/20 dark:border-blue-800 p-3 space-y-2 print:hidden">
          <p className="text-xs font-semibold text-blue-800 dark:text-blue-200">
            가업상속공제 사후관리 안내 (§18의2⑤ + §15⑮⑯)
          </p>
          <p className="text-caption text-blue-700 dark:text-blue-300">
            상속개시일부터 5년 이내 가업용 자산 40% 이상 처분·가업 미종사·지분 감소·고용 미달(정규직&총급여 각 목 모두 90% 미달) 시
            공제받은 금액이 추징되고 이자상당액이 가산됩니다. 위반일 말일부터 6개월 이내 신고·납부 의무.
          </p>
          <a
            href={`/calc/family-business-postmgmt?originalDeduction=${result.familyBusinessPostMgmtMeta.appliedDeduction}&baseTaxable=${result.familyBusinessPostMgmtMeta.baseTaxableAmount}&deathDate=${result.familyBusinessPostMgmtMeta.deathDate}&filingDeadline=${result.familyBusinessPostMgmtMeta.filingDeadline}${result.familyBusinessPostMgmtMeta.ofzExemptionActive ? "&ofz=1" : ""}${result.familyBusinessPostMgmtMeta.usedDirectInput ? "&direct=1" : ""}`}
            className="inline-block text-xs font-medium text-blue-700 dark:text-blue-300 underline hover:text-blue-900 dark:hover:text-blue-100"
          >
            → 가업 사후관리 추징 시뮬레이터 진입
          </a>
        </div>
      )}

      {/* 재산 평가 내역 */}
      <PrintSection id="valuation-detail" selectedIds={selectedPrintIds}>
      <div className="border rounded-xl overflow-hidden">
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
                  estateItems?.find((it) => it.id === vr.estateItemId)?.category === "convertible_bond") &&
                  vr.breakdown.length > 0 && (
                  <div className="mt-1 space-y-0.5" data-testid="valuation-breakdown">
                    {vr.breakdown.map((bd, k) => (
                      <div key={k} className="flex justify-between gap-3 text-gray-600 dark:text-gray-400">
                        <span>{bd.label}</span>
                        <span className="text-right font-mono tabular-nums whitespace-nowrap">{formatKRW(bd.amount)}</span>
                      </div>
                    ))}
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

      {/* 건물 기준시가 계산서 (모달 스냅샷 재유도 — 스냅샷 있을 때만 렌더) */}
      <PrintSection id="building-std-report" selectedIds={selectedPrintIds}>
        <BuildingStdPriceReportSection inputData={{ estateItems }} />
      </PrintSection>

      {/* 비상장주식 별지 부표3 출력 (정식평가 V2 자산) */}
      {estateItems && (
        <PrintSection id="unlisted-stock-besshi" selectedIds={selectedPrintIds}>
          <UnlistedStockBesshiResultSection estateItems={estateItems} />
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
          familyBusiness={installmentFamilyBusiness}
          fbMode={installmentFbMode}
          futureRate={installmentFutureRate}
          permitDate={installmentPermitDate}
          surchargeElections={{
            elect2020Amendment: installmentElect2020,
            optOut2023Split: installmentOptOut2023,
          }}
          decedentType={decedentType}
        />
      </PrintSection>

      {/* 분납 일정 (§70②) — 연부연납과 배타 */}
      {!installmentEnabled && (
        <PrintSection id="split-payment" selectedIds={selectedPrintIds}>
          <SplitPaymentCard
            finalTax={result.finalTax}
            filingDeadline={splitDueDates?.filing}
            installmentDueDate={splitDueDates?.installment}
            splitPaymentEnabled={splitPaymentEnabled}
            splitPaymentAmount={
              splitPaymentAmount ? parseAmount(splitPaymentAmount) : undefined
            }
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
            requestedAmount={
              paymentInKindRequestedAmount
                ? parseAmount(paymentInKindRequestedAmount)
                : undefined
            }
            acceptance={paymentInKindSecurities}
          />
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
