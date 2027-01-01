"use client";

/**
 * Step4Deductions — 상속세 Step4 공제·세액공제 입력
 *
 * steps.tsx 800줄 정책 분리로 추출 (2026-06-13).
 * 외부 import: steps.tsx에서 re-export → import 경로 무변경.
 *
 * 개선 내역:
 *  - 상단에 Step4DeductionChecklist 패널 추가 (항목 한눈에 조망)
 *  - 자동 항목(배우자·금융·동거주택·영농): 무조건 렌더 (배우자만 hasSpouse 게이트 유지)
 *    → isAutoItemVisible 기반 게이팅 제거: 미감지 시에도 입력 경로를 차단하지 않음
 *  - 수동 항목(가업·유증·사전증여공제·§54보정·재해손실·감정수수료·외국납부·단기재상속): isManualItemActive 게이트
 *  - 그룹 B·C 수동 항목 0이면 "위 체크리스트에서 항목을 선택하세요" 안내문
 *  - 신고 상태·그룹 D(납부 방법)는 항상 노출 (공제 아닌 공통 입력)
 *
 * 정책:
 *  - useEffect → store 미러링 절대 금지 (feedback_useeffect_store_mirror_forbidden)
 *  - 자동 항목 게이팅 제거: isAutoItemVisible·autoVisible 파생 삭제
 *    근거: isApplicable이 false여도 사용자가 직접 입력해야 하는 경우가 있음
 *    (e.g. 동거주택 isApplicable=false이지만 입력 후 엔진 계산 필요)
 *  - 수동 항목 게이팅: isManualItemActive(form, key) — 값 없고 체크 안 하면 섹션 숨김
 *  - CasualtyLossSection은 casualtyLossEnabled 단일 진실 — 체크리스트 칩 = 동일 필드 토글
 */

import { farmingDecreeText } from "@/lib/tax-engine/data/farming-decree-article";
import { formatFarmingLimit } from "@/lib/tax-engine/data/farming-deduction-limit";
import { inheritanceDeductionArticles } from "@/lib/tax-engine/data/inheritance-deduction-article";
import { shortArticle } from "@/lib/tax-engine/data/inheritance-deduction-article";
import { articleModalBasis } from "@/lib/tax-engine/data/inheritance-deduction-article";
import { filingCreditPercent } from "@/lib/tax-engine/credits/filing-credit";
import { LUMP_SUM_LATE_FILING_MAX_FROM } from "@/lib/tax-engine/deductions/inheritance-deduction-items";
import { isLumpSumFixedByLateFiling } from "@/lib/tax-engine/deductions/inheritance-deduction-items";
import { isSpouseSoleHeir } from "@/lib/tax-engine/inheritance-legal-share";
import { useMemo, useState } from "react";
import { FarmingEligibilitySection } from "./FarmingEligibilitySection";
import { farmingWholeReceiptConfirmApplies } from "@/lib/tax-engine/deductions/inheritance-farming-deduction";
import { CurrencyInput, parseAmount } from "@/components/calc/inputs/CurrencyInput";
import { FieldCard } from "@/components/calc/inputs/FieldCard";
import { RadioCardGroup } from "@/components/calc/inputs/RadioCardGroup";
import { DateInput } from "@/components/ui/date-input";
import { ToggleCard } from "@/components/calc/inputs/ToggleCard";
import { FilingPenaltyFraudFields } from "@/components/calc/shared/FilingPenaltyFraudFields";
import { LatePaymentPenaltyFields } from "@/components/calc/shared/LatePaymentPenaltyFields";
import { INHERITANCE_UNPAID_TAX_HINT } from "@/components/calc/shared/LatePaymentPenaltyFields";
import { AutoSuggestBadge } from "./AutoSuggestBadge";
import { FamilyBusinessEligibilitySection } from "./FamilyBusinessEligibilitySection";
import { FamilyBusinessDirectInputs } from "./FamilyBusinessDirectInputs";
import { InstallmentInputSection } from "./InstallmentInputSection";
import { PaymentInKindInputSection } from "./PaymentInKindInputSection";
import { ShortTermReinheritSection } from "./ShortTermReinheritSection";
import { ForeignTaxCreditSection } from "./ForeignTaxCreditSection";
import { UnderReportedFilingFields } from "./UnderReportedFilingFields";
import { AppraisalFeeSection } from "@/components/calc/deductions/AppraisalFeeSection";
import { resolveValuationMethod } from "@/lib/tax-engine/property-valuation";
import { CohabitDeductionFields } from "./CohabitDeductionFields";
import { Step4DeductionGroup } from "./Step4DeductionGroup";
import { CasualtyLossSection } from "./CasualtyLossSection";
import { InheritanceReviewSummary } from "./InheritanceReviewSummary";
import { LawArticleModal } from "@/components/ui/law-article-modal";
import { specialAggregationCitation } from "@/lib/tax-engine/special-treatment-citation";
import { Step4DeductionChecklist } from "./Step4DeductionChecklist";
import { unallocatedCorporateBequestNotice } from "@/lib/tax-engine/inheritance-bequest-recipients";
import { isManualItemActive } from "@/lib/calc/inheritance-deduction-checklist";
import { isAppraisalFeeChipVisible } from "@/lib/calc/inheritance-deduction-checklist";
import { isForeignTaxChipVisible } from "@/lib/calc/inheritance-deduction-checklist";
import { priorGiftDisasterLossDoubleCountWarning } from "@/lib/calc/prior-gift-disaster-loss-rule";
import { PRIOR_GIFT_DISASTER_LOSS_HINT } from "@/lib/calc/prior-gift-disaster-loss-rule";
import { PRIOR_GIFT_DEDUCTION_TOTAL_DISASTER_HINT } from "@/lib/calc/prior-gift-disaster-loss-rule";
import { resolveInheritanceFilingStatus } from "./shared";
import type { FormState, FormSet } from "./shared";
import type { Step4Autos } from "./steps";

// ────────────────────────────────────────────────────
// autoFillValue — steps.tsx와 동일 (DRY 불가 — 순환 import 회피)
// ────────────────────────────────────────────────────
import type { DeductionSuggestion } from "@/lib/calc/inheritance-deduction-suggest";
import { isTypedNetFinancialOther } from "@/lib/calc/financial-deduction-form";
import { ToneCard } from "@/components/calc/shared/ToneCard";
import { familyBusinessAmendedEra } from "@/lib/calc/inheritance-required-inputs";
import { FAMILY_BUSINESS_AMENDED_MESSAGE } from "@/lib/calc/inheritance-required-inputs";
import { FAMILY_BUSINESS_AMENDED_UNFILLED_MESSAGE } from "@/lib/calc/inheritance-required-inputs";
import { familyBusinessAmendedClaim } from "@/lib/calc/inheritance-required-inputs";
import { foreignAddressHeirCondition } from "@/lib/calc/inheritance-gift-filing-deadline";
import { inheritanceFilingAddressOf } from "@/lib/calc/inheritance-gift-filing-deadline";
import {
  LATE_FILING_NOTIFIED_DESCRIPTION,
  LATE_FILING_PAYMENT_REQUIRED_NOTICE,
  LATE_FILING_REDUCTION_SUMMARY,
  lateFilingReductionRequiresPayment,
} from "@/lib/tax-engine/late-filing-reduction";

function autoFillValue(raw: string, s: DeductionSuggestion): string {
  if (raw !== "") return raw;
  return s.isApplicable && s.value > 0 ? s.value.toLocaleString("ko-KR") : "";
}

// ────────────────────────────────────────────────────
// 빈 그룹 안내문 컴포넌트
// ────────────────────────────────────────────────────

/** 기한후신고 선택지의 일괄공제 안내 — 2020.1.1. 전 신고는 §21① 단서(엔진과 같은 술어) */
function lateFilingLumpSumNote(lateFilingDate: string, deathDate: string): string {
  if (isLumpSumFixedByLateFiling(lateFilingDate)) return "일괄공제 5억 고정 (§21① 단서)";
  if (!lateFilingDate && deathDate && deathDate < LUMP_SUM_LATE_FILING_MAX_FROM)
    return "2019년까지 신고하면 일괄공제 5억 고정";
  return "일괄공제 max 적용 (단서 미해당)";
}

/** 일괄공제가 없는 사건의 안내 — 비거주자(§18 기초공제만)·배우자 단독상속(§21②). 해당 없으면 null */
function noLumpSumNote(form: FormState): string | null {
  if (form.decedentType === "non_resident") return "일괄공제 없음 (비거주자는 기초공제만)";
  return isSpouseSoleHeir(form.heirs) ? "일괄공제 없음 (배우자 단독상속 §21②)" : null;
}

function EmptyGroupNotice() {
  return (
    <p className="text-caption text-gray-600 dark:text-gray-400 py-1">
      위 체크리스트에서 항목을 선택하면 입력 섹션이 열립니다.
    </p>
  );
}

// ────────────────────────────────────────────────────
// Step4 메인
// ────────────────────────────────────────────────────

export function Step4({
  form,
  set,
  autos,
}: {
  form: FormState;
  set: FormSet;
  autos: Step4Autos;
}) {
  const hasSpouse = form.heirs.some((h) => h.relation === "spouse");
  const articles = inheritanceDeductionArticles(form.deathDate);
  const noLumpSum = noLumpSumNote(form);
  /** 2027.7.1. 이후 상속의 거주자 — 가업상속공제 칸 대신 차단 고지 */
  const familyBusinessAmended =
    familyBusinessAmendedEra(form.deathDate) && form.decedentType !== "non_resident";
  /** 고지 문구는 실제 차단 술어(⑧·⑫·진행 게이트)를 따른다 — 금액·요건 입력이 없으면 막히지 않는다 */
  const familyBusinessBlocked = familyBusinessAmendedClaim(form.deathDate, form.decedentType, {
    familyBusinessDirectAmount: parseAmount(form.familyBusinessDirectAmount),
    familyBusinessValue: parseAmount(form.familyBusinessValue),
    familyBusiness: form.familyBusiness,
  });
  /** 자동값과 다른 금액을 직접 넣었으면 자동값의 가정 안내는 계산과 상관없다 */
  const spouseTypedOther =
    form.spouseActualAmount !== "" && parseAmount(form.spouseActualAmount) !== autos.spouse.value;

  /** 영농 요건 입력이 보는 자산 — 재산 카드 + 주식 카드 (autoAllItems 와 같은 모집단) */
  const farmingAllItems = useMemo(
    () => [...form.estateItems, ...form.stockItems],
    [form.estateItems, form.stockItems],
  );

  /** 결과 「주의 사항」과 같은 안내 — 배분하지 않은 영리법인 + 직접 넣은 유증 금액 */
  const corporateBequestNotice = unallocatedCorporateBequestNotice(
    form.heirs,
    { estateItems: farmingAllItems, exemptions: form.exemptionItems, presumedItems: form.presumedItems },
    parseAmount(form.legateeAmountNonHeir),
    autos.legateeAllocated ?? 0,
    form.deathDate,
  );

  // ── 자동 감지 boolean 4개 — 체크리스트 패널 표시용 (useMemo — autos 의존) ──
  // ★ 자동 항목 렌더 게이팅에는 사용하지 않음 (설계 보정 2026-06-13)
  const autoDetected = useMemo(
    () => ({
      spouse: hasSpouse,
      financial: autos.netFin.value > 0,
      cohabit: autos.cohabit.isApplicable,
      farming: autos.farming.isApplicable,
    }),
     
    [hasSpouse, autos.netFin.value, autos.cohabit.isApplicable, autos.farming.isApplicable],
  );

  // ── isManualItemActive 파생 ──
  const manualActive = useMemo(
    () => ({
      familyBusiness: isManualItemActive(form, "familyBusiness"),
      legatee: isManualItemActive(form, "legatee"),
      heirWaiver: isManualItemActive(form, "heirWaiver"),
      priorGiftDeduction: isManualItemActive(form, "priorGiftDeduction"),
      disasterAdjust: isManualItemActive(form, "disasterAdjust"),
      casualtyLoss: isManualItemActive(form, "casualtyLoss"),
      appraisalFee: isManualItemActive(form, "appraisalFee") && isAppraisalFeeChipVisible(form, form.deathDate),
      foreignTax: isManualItemActive(form, "foreignTax") && isForeignTaxChipVisible(form, form.decedentType),
      shortTermReinherit: isManualItemActive(form, "shortTermReinherit"),
    }),
     
    [form],
  );
  // ⑧ §24 3호 §54 수동 칸 이중 차감 경고(비차단 — 계산은 입력값대로)
  const priorGiftDisasterLossWarning = useMemo(() => priorGiftDisasterLossDoubleCountWarning(form), [form]);

  // ── 그룹별 "입력됨" 배지용 ──
  const has = (s: string) => s.trim() !== "";
  const groupDeductionData =
    [
      form.spouseActualAmount,
      form.netFinancialAssets,
      form.cohabitHouseStdPrice,
      form.cohabitDirectAmount,
      form.cohabitLeaseDeposit,
      form.ancillaryLandArea,
      form.farmingAssetValue,
      form.familyBusinessValue,
      form.familyBusinessDirectAmount,
    ].some(has) || form.familyBusiness != null;
  const groupAdjustData =
    [
      form.legateeAmountNonHeir,
      form.heirWaiverAmount,
      form.priorGiftDeductionTotal,
      form.disasterLossDeduction,
      form.appraisalRealEstateFee,
      form.appraisalUnlistedFee,
      ...(form.appraisalUnlistedMoreFees ?? []),
      form.appraisalTangibleFee,
    ].some(has) || form.casualtyLossEnabled;
  const groupCreditData =
    form.isUnfiled ||
    !form.isFiledOnTime ||
    form.shortTermReinheritAssets.length > 0 ||
    form.shortTermReinheritExtraPriors.length > 0 ||
    [
      form.foreignTaxPaid,
      form.foreignInheritanceTaxBase,
      form.shortTermReinheritPriorDeathDate,
      form.shortTermReinheritTaxPaid,
      form.shortTermReinheritAssetValue,
      form.shortTermReinheritPriorEstateValue,
      form.shortTermReinheritPriorTaxEquivalent,
      form.shortTermReinheritPriorTaxableValue,
      form.shortTermReinheritYears,
    ].some(has);
  const groupPaymentData =
    form.installmentEnabled || form.splitPaymentEnabled || form.paymentInKindEnabled;

  // ── 그룹 controlled open 상태 ──
  // 초기값: 해당 그룹에 이미 입력/활성 데이터가 있으면 true(세션 복원·이력 불러오기 지원),
  //          없으면 false(디폴트 접힘 — 체크리스트 패널 + 그룹 헤더만 노출).
  // ★ useEffect → state 미러링 금지. 칩 onClick 핸들러에서 직접 set.
  const [groupOpen, setGroupOpen] = useState<
    Record<"deduction" | "adjust" | "credit" | "payment", boolean>
  >(() => ({
    deduction: groupDeductionData,
    adjust: groupAdjustData,
    credit: groupCreditData,
    payment: groupPaymentData,
  }));

  // ── 그룹 A 노출 항목 수 (자동 항목 4개 무조건 노출 — 배우자만 hasSpouse 게이트) ──
  const groupAVisibleCount =
    (hasSpouse ? 1 : 0) + // spouse: hasSpouse만으로 판단
    1 + // financial: 항상
    1 + // cohabit: 항상
    1 + // farming: 항상
    (manualActive.familyBusiness ? 1 : 0);

  // ── 그룹 B 노출 항목 수 ──
  const groupBVisibleCount =
    (manualActive.legatee ? 1 : 0) +
    // 🔴 IG-037: heirWaiver 칸도 이 그룹 children 안에 있다. 빠뜨리면 heirWaiver만 활성일 때
    // count=0으로 판정돼 children 전체가 EmptyGroupNotice로 대체되고, 칩을 켜도 칸이 안 열린다.
    (manualActive.heirWaiver ? 1 : 0) +
    (manualActive.priorGiftDeduction ? 1 : 0) +
    (manualActive.disasterAdjust ? 1 : 0) +
    (manualActive.casualtyLoss ? 1 : 0) +
    (manualActive.appraisalFee ? 1 : 0);

  // ── 그룹 C 노출 항목 수 (신고 상태·세대생략은 항상 노출이므로 수동 항목만 카운트) ──
  const groupCManualVisibleCount =
    (manualActive.foreignTax ? 1 : 0) + (manualActive.shortTermReinherit ? 1 : 0);

  return (
    <div className="space-y-4">
      <div>
        <h3 className="text-sm font-semibold text-gray-800 dark:text-gray-200">
          공제·세액공제 입력 (선택)
        </h3>
        <p className="mt-1 text-caption text-gray-600 dark:text-gray-400">
          ⓘ 자산 카드·상속인 구성에서 도출 가능한 값은 자동으로 적용됩니다.
          수동 항목은 아래 체크리스트에서 선택하면 입력 섹션이 열립니다.
        </p>
      </div>

      {/* ── 체크리스트 패널 ── */}
      <Step4DeductionChecklist
        form={form}
        set={set}
        autoDetected={autoDetected}
        legateeAutoAmount={autos.legatee.value}
        heirWaiverAutoAmount={autos.heirWaiver}
        onAutoChipClick={() => {
          // 자동 항목 칩 클릭 → 그룹 A(deduction) 펼침
          // ★ onClick 핸들러 내 직접 set — useEffect 미러링 금지
          setGroupOpen((p) => ({ ...p, deduction: true }));
        }}
        onManualChipToggle={(chipKey, willBeActive) => {
          // 수동 항목 칩 활성화(체크) 시 해당 그룹 자동 펼침
          // willBeActive=true(체크됨) 시에만 펼침, 해제 시는 그룹 상태 유지
          if (!willBeActive) return;
          // 항목 → 그룹 매핑
          const GROUP_MAP: Record<
            import("@/lib/calc/inheritance-deduction-checklist").ManualChecklistKey,
            "deduction" | "adjust" | "credit"
          > = {
            familyBusiness: "deduction",
            legatee: "adjust",
            heirWaiver: "adjust",
            priorGiftDeduction: "adjust",
            disasterAdjust: "adjust",
            casualtyLoss: "adjust",
            appraisalFee: "adjust",
            foreignTax: "credit",
            shortTermReinherit: "credit",
          };
          const groupKey = GROUP_MAP[chipKey];
          setGroupOpen((p) => ({ ...p, [groupKey]: true }));
        }}
      />

      {/* ── 그룹 A: 상속공제 (추가) ── */}
      <Step4DeductionGroup
        title="상속공제 — 배우자·금융재산·동거주택·영농·가업"
        tone="emerald"
        hasData={groupDeductionData}
        open={groupOpen.deduction}
        onToggle={() => setGroupOpen((p) => ({ ...p, deduction: !p.deduction }))}
        testId="step4-group-deduction"
      >
        {groupAVisibleCount === 0 ? (
          <EmptyGroupNotice />
        ) : (
          <>
            {/* 배우자 §19 — hasSpouse 게이트만 유지 (자동 항목은 항상 노출) */}
            {hasSpouse && (
              <div className="space-y-2">
                <CurrencyInput
                  label="배우자 실제 상속액 (§19 · 최소 5억·최대 30억)"
                  value={autoFillValue(form.spouseActualAmount, autos.spouse)}
                  onChange={(v) => set({ spouseActualAmount: v })}
                  hint="비우면 협의분할에서 배우자가 받은 재산 − 맡은 공과금·채무 − 비과세로 계산합니다. 받은 사람을 고르지 않은 것은 법정상속분으로 나눕니다(추정상속재산·사전증여 제외)."
                />
                <LawArticleModal legalBasis="상속세및증여세법 §19" label="§19 배우자 상속공제" />
                <AutoSuggestBadge
                  suggestion={spouseTypedOther ? { ...autos.spouse, notes: undefined } : autos.spouse}
                  currentValue={form.spouseActualAmount}
                  onApply={(v) => set({ spouseActualAmount: v })}
                  label="배우자 실제 상속액"
                />
              </div>
            )}

            {/* 금융재산 §22 — 항상 노출 */}
            <div className="space-y-2">
                <CurrencyInput
                  label="순 금융재산 (§22 금융재산공제용)"
                  value={autoFillValue(form.netFinancialAssets, autos.netFin)}
                  onChange={(v) => set({ netFinancialAssets: v })}
                  hint="예금·펀드·채권 등 — 자산 카드의 금융재산에서 자동 도출. 20% 공제, 최대 2억."
                />
                <LawArticleModal legalBasis="상속세및증여세법 §22" label="§22 금융재산 상속공제" />
                <AutoSuggestBadge
                  suggestion={
                    isTypedNetFinancialOther(form.netFinancialAssets, autos.netFin.value)
                      ? { ...autos.netFin, notes: undefined }
                      : autos.netFin
                  }
                  currentValue={form.netFinancialAssets}
                  onApply={(v) => set({ netFinancialAssets: v })}
                  label="순 금융재산"
                  // 비거주자는 §22·§18의3 공제가 없어 「계산에 전달됩니다」를 알릴 것이 없다
                  warnWhenNoSource={form.decedentType !== "non_resident"}
                />
            </div>

            {/* 동거주택 §23의2 — 항상 노출 */}
            <CohabitDeductionFields form={form} set={set} auto={autos.cohabit} />

            {/* 영농 §18의3 — 항상 노출 */}
            <div className="space-y-2">
              <CurrencyInput
                label={`영농상속재산가액 (${shortArticle(articles.farming)} · 공제 최대 ${formatFarmingLimit(form.deathDate)})`}
                value={autoFillValue(form.farmingAssetValue, autos.farming)}
                onChange={(v) => set({ farmingAssetValue: v })}
                hint={farmingDecreeText("자산 카드에서 농지·초지·어선 등으로 분류하면 자동 도출(시행령 §16⑤).", form.deathDate)}
              />
              <LawArticleModal legalBasis={articleModalBasis(articles.farming)} label={`${shortArticle(articles.farming)} 영농상속공제`} />
              <AutoSuggestBadge
                suggestion={autos.farming}
                currentValue={form.farmingAssetValue}
                onApply={(v) => set({ farmingAssetValue: v })}
                label="영농상속재산가액"
                warnWhenNoSource={form.decedentType !== "non_resident"}
              />
              {/* 넣을 자산이 0건이면 제안 배지가 없다 — 빠진 사유는 여기서 보인다 */}
              {!autos.farming.isApplicable && autos.farming.notes && (
                <ul data-testid="farming-excluded-notes" className="text-micro text-amber-700 dark:text-amber-300 space-y-0.5">
                  {autos.farming.notes.map((n) => (
                    <li key={n}>{n}</li>
                  ))}
                </ul>
              )}
              {/* 2016.2.5. 전 + 분류 자산의 평가액 합계를 넘는 금액 — 누가 받았는지 알 수 없어 확인해야 공제한다(엔진과 같은 술어) */}
              {form.decedentType !== "non_resident" &&
                farmingWholeReceiptConfirmApplies(
                  // 요청에 싣는 값과 같다 — 칸을 비우면 자동값
                  form.farmingAssetValue === "" ? autos.farming.value : parseAmount(form.farmingAssetValue),
                  form.farming,
                  farmingAllItems,
                  form.deathDate,
                  form.heirs,
                ) && (
                  <div data-testid="farming-whole-receipt-confirm">
                    <ToggleCard
                      tone="amber"
                      title="영농상속재산 전부를 영농에 종사하는 상속인이 받았습니다"
                      description="2016.2.5. 전 상속의 요건입니다(구 상증령 §16①, 법인 영농 주식은 1명). 영농상속재산가액이 공제 요건을 갖춘 영농 분류 재산의 평가액 합계보다 커서 확인이 필요합니다. 끄면 공제 0원."
                      checked={form.farmingWholeReceiptConfirmed ?? false}
                      onCheckedChange={(v) => set({ farmingWholeReceiptConfirmed: v })}
                    />
                  </div>
                )}
              {/* 요건 입력(§18의3 + 시행령 §16) — 2026-09-11 배선 복구.
                  왜 사라져 있었는지는 FarmingEligibilitySection 파일 상단에 있다. */}
              <FarmingEligibilitySection
                farming={form.farming}
                // `autoAllItems`(InheritanceTaxForm)와 **같은 모집단**이다 — 영농 분류는
                // 주식 카드(법인 출자지분 `corporate_stock`)에도 붙으므로 둘을 합쳐야 한다.
                // 비상장 평가모드 해석은 여기서 불필요하다(이 섹션은 `farmingCategory` 와
                // 소재지만 읽는다).
                estateItems={farmingAllItems}
                heirs={form.heirs}
                deathDate={form.deathDate}
                onChange={(v) => set({ farming: v })}
              />
            </div>

            {/* 가업상속공제 §18의2 — 수동 항목 */}
            {manualActive.familyBusiness && (
              <div className="space-y-3 border-t border-amber-100 dark:border-amber-900 pt-3">
                <div className="flex flex-wrap items-center gap-2">
                  <h4 className="text-sm font-semibold text-amber-800 dark:text-amber-200">
                    가업상속공제 ({shortArticle(articles.familyBusiness)})
                  </h4>
                  <LawArticleModal legalBasis={articleModalBasis(articles.familyBusiness)} label={shortArticle(articles.familyBusiness)} />
                </div>

                {familyBusinessAmended ? (
                  // 개정 §18의2 미반영 — 종전 한도의 미리보기·금액 칸을 내지 않는다. 입력값은 지우지 않는다(항목을 끄면 보내지 않는다)
                  <div data-testid="family-business-amended-block">
                    <ToneCard tone="rose">
                      <p className="text-xs">
                        {familyBusinessBlocked ? FAMILY_BUSINESS_AMENDED_MESSAGE : FAMILY_BUSINESS_AMENDED_UNFILLED_MESSAGE}
                      </p>
                    </ToneCard>
                  </div>
                ) : (
                  <>
                    <FamilyBusinessEligibilitySection
                      familyBusiness={form.familyBusiness}
                      onChange={(v) => set({ familyBusiness: v })}
                      deathDate={form.deathDate}
                      foreignAddressHeir={inheritanceFilingAddressOf(form).foreignAddressHeir}
                      heirs={form.heirs}
                      estateItems={farmingAllItems}
                      decedentType={form.decedentType}
                      usesDirectAmount={parseAmount(form.familyBusinessDirectAmount) > 0}
                      manualBusinessValue={parseAmount(form.familyBusinessValue) || undefined}
                    />

                    <FamilyBusinessDirectInputs form={form} set={set} />
                  </>
                )}
              </div>
            )}
          </>
        )}
      </Step4DeductionGroup>

      {/* ── 그룹 B: 종합한도 보정·재해손실·감정평가수수료 ── */}
      <Step4DeductionGroup
        title="종합한도 보정·재해손실·감정평가수수료"
        tone="amber"
        hasData={groupAdjustData}
        open={groupOpen.adjust}
        onToggle={() => setGroupOpen((p) => ({ ...p, adjust: !p.adjust }))}
        testId="step4-group-adjust"
      >
        {groupBVisibleCount === 0 ? (
          <EmptyGroupNotice />
        ) : (
          <>
            <div className="flex flex-wrap gap-1.5">
              <LawArticleModal legalBasis="상속세및증여세법 §24" label="§24 공제 적용 한도" />
            </div>
            {/* 상속외자 유증 §19·§24 분자 차감 */}
            {manualActive.legatee && (
              <CurrencyInput
                label="상속외자 유증 금액 (§19·§24 분자 차감)"
                value={form.legateeAmountNonHeir}
                onChange={(v) => set({ legateeAmountNonHeir: v })}
                hint="상속인이 아닌 사람이 유증받은 재산에서 그 사람이 맡은 채무·공과금과 비과세·불산입 재산을 뺀 금액. 비우면 협의분할에서 자동 계산합니다"
              />
            )}
            {manualActive.legatee && corporateBequestNotice && (
              <ToneCard tone="amber" className="py-2">
                <p data-testid="corporate-bequest-unallocated-notice" className="text-xs">{corporateBequestNotice}</p>
              </ToneCard>
            )}

            {/* §24 2호 선순위 상속포기 → 후순위 수령 (대습상속 제외) */}
            {manualActive.heirWaiver && (
              <CurrencyInput
                label="상속포기 후순위 상속 금액 (§24 2호 분자 차감)"
                value={form.heirWaiverAmount}
                onChange={(v) => set({ heirWaiverAmount: v })}
                hint="앞 순위의 상속포기로 다음 순위가 상속받은 재산가액(대습상속 제외). 비우면 1단계 「상속포기」로 자동 계산합니다. 손자녀가 받았으면 1단계에 수유자로 넣고 「세대생략 할증 대상」을 켜세요"
              />
            )}

            {/* 사전증여 공제합계 §24 */}
            {manualActive.priorGiftDeduction && (
              <CurrencyInput
                label="사전증여 증여재산공제 합계 (§24 분자 차감)"
                value={form.priorGiftDeductionTotal}
                onChange={(v) => set({ priorGiftDeductionTotal: v })}
                hint={`사전증여마다 그 증여일의 한도로 적용받은 증여재산공제의 합. 창업자금·가업승계 특례 증여에서 공제한 금액은 넣지 않습니다 — 특례 증여는 §24 3호에서 가산한 증여재산으로 보지 않아 가액과 공제가 함께 빠집니다(${specialAggregationCitation(form.deathDate)}). 감정평가수수료 공제액은 넣지 않습니다(증여재산공제가 아닙니다). ${PRIOR_GIFT_DEDUCTION_TOTAL_DISASTER_HINT}`}
              />
            )}

            {/* §24 분자 보정 — §54 재해손실공제 */}
            {manualActive.disasterAdjust && (
              <CurrencyInput
                label="§24 분자 보정 — 사전증여 기간 §54 재해손실공제 (보정용)"
                value={form.disasterLossDeduction}
                onChange={(v) => set({ disasterLossDeduction: v })}
                hint={PRIOR_GIFT_DISASTER_LOSS_HINT}
              />
            )}
            {manualActive.disasterAdjust && priorGiftDisasterLossWarning && (
              <ToneCard tone="amber" className="py-2">
                <p data-testid="prior-gift-disaster-loss-double-warning" className="text-xs">⚠ {priorGiftDisasterLossWarning}</p>
              </ToneCard>
            )}

            {/* §23 재해손실공제 — 계산 축은 casualtyLossEnabled(단일 진실), 표시 축은 칩 override.
                두 축을 같은 boolean에 묶어두면 카드 안 스위치를 OFF로 내리는 순간 카드가 스스로
                언마운트돼 ToggleCard의 OFF 상태가 구조적으로 렌더될 수 없었다 — 되돌리려면
                상단 칩을 찾아야 했다. 카드를 닫는 것은 칩이다. (IG-112) */}
            {(manualActive.casualtyLoss ||
              form.deductionChecklistOverrides.casualtyLoss === true) && (
              <CasualtyLossSection form={form} set={set} />
            )}

            {/* 감정평가수수료 §25 */}
            {manualActive.appraisalFee && (
              <AppraisalFeeSection
                taxType="inheritance"
                value={form}
                onChange={set}
                hasAppraisalAsset={form.estateItems.some(
                  (i) => (i.valuationMethod ?? resolveValuationMethod(i)) === "appraisal",
                )}
              />
            )}
          </>
        )}
      </Step4DeductionGroup>

      {/* ── 그룹 C: 신고 상태·외국납부·단기재상속 세액공제 ── */}
      <Step4DeductionGroup
        title="신고 상태·외국납부·단기재상속 세액공제"
        tone="violet"
        hasData={groupCreditData}
        open={groupOpen.credit}
        onToggle={() => setGroupOpen((p) => ({ ...p, credit: !p.credit }))}
        testId="step4-group-credit"
      >
        {/* 세대생략 안내 — 항상 노출(read-only) */}
        {form.heirs.some((h) => h.isGenerationSkipBeneficiary) && (
          <div className="rounded-md border border-sky-200 bg-sky-50/40 dark:border-sky-700 dark:bg-sky-900/20 px-3 py-2 text-caption text-sky-800 dark:text-sky-200">
            ℹ️ <strong>세대생략 할증과세 (§27)</strong> — 상속인 등록 단계에서 수유자에 체크한
            세대생략 대상 정보를 기반으로 자동 산출됩니다. 별도 입력이 필요하지 않습니다.
          </div>
        )}

        {/* 신고 상태 — 항상 노출(공제 아닌 공통 상태) */}
        <div className="rounded-lg border border-violet-200 bg-violet-50/40 p-3 space-y-2 dark:bg-violet-950/40">
          <div className="flex flex-wrap items-center gap-2">
            <p className="text-xs font-semibold text-violet-700 dark:text-violet-300">
              신고 상태 (상증법 §67 · §69 신고세액공제 · §21① 일괄공제 / 국세기본법 §47의2·§47의3)
            </p>
            <LawArticleModal legalBasis="상속세및증여세법 §69" label="§69 신고세액공제" />
            <LawArticleModal legalBasis="상속세및증여세법 §21" label="§21 일괄공제" />
            <LawArticleModal legalBasis="상속세및증여세법 §18" label="§18 기초공제" />
            <LawArticleModal legalBasis="상속세및증여세법 §20" label="§20 인적공제" />
          </div>
          <RadioCardGroup
            lawLinks="상증법"
            name="filing-status"
            tone="violet"
            value={resolveInheritanceFilingStatus(form)}
            onChange={(v) => {
              // 🔑 대상 밖이 되는 하위 칸을 함께 비운다 — 화면에서 사라진 값이 payload 로
              //    새면 가산세 base·감면율이 조용히 움직인다(부동산 G-10과 같은 stale 누출).
              const cleared = {
                ...(v !== "late" ? { lateFilingDate: "", priorAssessmentNotified: false } : {}),
                ...(v !== "on_time"
                  ? {
                      isUnderReported: false,
                      reportedTaxBase: "",
                      originalFiledTax: "",
                      underReportExclusion: "" as const,
                      underReportExclusionAmount: "",
                      amendedFilingDate: "",
                      amendmentNotified: false,
                      // 🔴 B2 — 과소신고 전용 두 칸도 함께 비운다(화면에서 사라진 값 = 대상 밖)
                      fraudulentPortion: "",
                      corporateAdjustmentByFraud: false,
                      // §47의4③6호는 정기신고에서만 성립한다 — 토글이 함께 사라진다
                      paidOnTimeThenRevalued: false,
                    }
                  : {}),
              };
              if (v === "on_time") set({ isFiledOnTime: true, isUnfiled: false, ...cleared });
              else if (v === "late") set({ isFiledOnTime: false, isUnfiled: false, ...cleared });
              else set({ isFiledOnTime: false, isUnfiled: true, ...cleared });
            }}
            options={[
              {
                value: "on_time",
                label: "법정기한 내 신고 (정기신고)",
                description:
                  `상속개시일이 속하는 달의 말일부터 6개월 이내 신고 (§67① — 피상속인이 비거주자이거나 ${foreignAddressHeirCondition(form.deathDate)} 9개월 §67④) — 신고세액공제${form.deathDate ? ` ${filingCreditPercent(form.deathDate)}%` : ""} 적용 · ${noLumpSum ?? "일괄공제는 「기초공제 + 인적공제」와 5억원 중 큰 금액"}`,
              },
              {
                value: "late",
                label: "기한후신고 (국세기본법 §45의3)",
                lawRefs: [{ label: "§45의3", legalBasis: "국세기본법 §45의3" }, { label: "§47의2①", legalBasis: "국세기본법 §47의2①" }, { label: "§48②", legalBasis: "국세기본법 §48②" }],
                description:
                  `법정기한 경과 후 신고 — 신고세액공제 미적용 · ${noLumpSum ?? lateFilingLumpSumNote(form.lateFilingDate, form.deathDate)} · 무신고가산세 20% (국세기본법 §47의2①2호), ${LATE_FILING_REDUCTION_SUMMARY}`,
              },
              {
                value: "none",
                label: "무신고",
                lawRefs: [{ label: "§21①", legalBasis: "상속세및증여세법 §21①" }, { label: "§47의2①", legalBasis: "국세기본법 §47의2①" }, { label: "§48②", legalBasis: "국세기본법 §48②" }],
                description:
                  `정기·기한후신고 모두 없음 — 신고세액공제 미적용 · ${noLumpSum ?? "일괄공제 5억 고정 (§21① 단서)"} · 무신고가산세 20% (국세기본법 §47의2①2호). 기한후신고가 아니므로 §48②2호 감면 대상이 아닙니다.`,
              },
            ]}
          />

          {/* ── 기한후신고 — §48②2호 감면 구간 판정 입력 ─────────────── */}
          {resolveInheritanceFilingStatus(form) === "late" && (
            <div className="space-y-2">
              <FieldCard
                label="기한후신고일"
                hint={`법정신고기한(상속개시일이 속한 달의 말일 + 6개월, 피상속인이 비거주자이거나 ${foreignAddressHeirCondition(form.deathDate)} 9개월)이 지난 후 언제 신고했는지 — 감면율이 갈립니다`}
                warning={lateFilingReductionRequiresPayment(form.lateFilingDate) && LATE_FILING_PAYMENT_REQUIRED_NOTICE}
              >
                <DateInput
                  value={form.lateFilingDate}
                  onChange={(v) => set({ lateFilingDate: v })}
                />
              </FieldCard>
              <ToggleCard
                tone="rose"
                variant="chip"
                title="결정할 것을 미리 알고 신고"
                description={LATE_FILING_NOTIFIED_DESCRIPTION}
                checked={form.priorAssessmentNotified}
                onCheckedChange={(v) => set({ priorAssessmentNotified: v })}
              />
            </div>
          )}

          {/* ── 정기신고 — 과소신고(§69 신고분 · §47의3) 축 ──────────────────────── */}
          {resolveInheritanceFilingStatus(form) === "on_time" && (
            <UnderReportedFilingFields form={form} set={set} />
          )}

          {/*
            🔴 B2 — 부정행위 축(§47의2①1호 · §47의3①1호 가목·나목).
            정기신고는 **과소신고를 켰을 때만** 가산세가 산출되므로 그때만 묻는다.
            기한후신고·무신고는 축이 항상 열려 있다.
          */}
          {/*
            🔴 B3 — 납부지연가산세(§47의4). **신고 유형 게이트 밖 형제**다 — §47의4①1호는
            「법정납부기한까지 납부하지 아니한」 사실만 요건으로 해서, 정기·정확 신고에도 붙는다.
          */}
          <LatePaymentPenaltyFields
            filingStatus={resolveInheritanceFilingStatus(form)}
            applyLatePaymentPenalty={form.applyLatePaymentPenalty}
            unpaidTax={form.unpaidTax}
            paymentDeadline={form.paymentDeadline}
            actualPaymentDate={form.actualPaymentDate}
            paidOnTimeThenRevalued={form.paidOnTimeThenRevalued}
            unpaidTaxHint={INHERITANCE_UNPAID_TAX_HINT}
            onChange={set}
          />

          {(resolveInheritanceFilingStatus(form) !== "on_time" || form.isUnderReported) && (
            <FilingPenaltyFraudFields
              filingStatus={resolveInheritanceFilingStatus(form)}
              penaltyReason={form.penaltyReason}
              fraudulentPortion={form.fraudulentPortion}
              underReportExclusion={form.underReportExclusion}
              corporateAdjustmentByFraud={form.corporateAdjustmentByFraud}
              onChange={set}
            />
          )}
        </div>

        {/* 외국납부세액공제 §29 — 수동 항목 */}
        {manualActive.foreignTax && (
          <ForeignTaxCreditSection form={form} set={set} />
        )}

        {/* 단기재상속공제 §30 — 수동 항목 */}
        {manualActive.shortTermReinherit && (
          <ShortTermReinheritSection form={form} set={set} />
        )}

        {/* 수동 항목 모두 미체크 시 안내 */}
        {groupCManualVisibleCount === 0 && (
          <p className="text-caption text-gray-600 dark:text-gray-400">
            {isForeignTaxChipVisible(form, form.decedentType)
              ? "외국납부세액공제·단기재상속공제가 해당하면 위 체크리스트에서 선택하세요."
              : "단기재상속공제가 해당하면 위 체크리스트에서 선택하세요. 외국납부세액공제는 거주자가 사망한 경우에만 적용합니다(상증법 §29)."}
          </p>
        )}
      </Step4DeductionGroup>

      {/* ── 그룹 D: 납부 방법 — 항상 노출 ── */}
      <Step4DeductionGroup
        title="납부 방법 — 연부연납·분납·물납"
        tone="sky"
        hasData={groupPaymentData}
        open={groupOpen.payment}
        onToggle={() => setGroupOpen((p) => ({ ...p, payment: !p.payment }))}
        testId="step4-group-payment"
      >
        <InstallmentInputSection form={form} set={set} />
        <PaymentInKindInputSection form={form} set={set} />
      </Step4DeductionGroup>

      {/* 계산 직전 입력 요약 */}
      <InheritanceReviewSummary form={form} autos={autos} />
    </div>
  );
}
