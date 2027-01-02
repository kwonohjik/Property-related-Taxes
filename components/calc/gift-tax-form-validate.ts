/**
 * gift-tax-form-validate.ts — 증여세 폼 단계별 유효성 검사 (800줄 정책 분리)
 *
 * gift-tax-form-shared.tsx에서 validateStep 추출.
 * 외부 import는 gift-tax-form-shared.tsx의 re-export를 통해 노출됨.
 *
 * 정책:
 *   - 자동 안분 fallback 금지 — 미입력=차단 (메모리 feedback_no_silent_apportion_fallback)
 *   - API/UI fallback ↔ validate 동기화 (메모리 feedback_validation_sync_8th_point)
 */

import type { FormState } from "@/components/calc/gift-tax-form-shared";
import { DONOR_LABELS } from "@/components/calc/gift-tax-form-shared";
import { STEPS } from "@/components/calc/gift-tax-form-shared";
import { parseAmount } from "@/components/calc/inputs/CurrencyInput";
import { validateLatePaymentFields } from "@/lib/calc/inheritance-gift-filing-penalty-input";
import { giftPenaltyStreamFormIssue } from "@/lib/calc/gift-penalty-stream-gate";
import { parseDecimal } from "@/components/calc/inputs/DecimalInput";
import { evaluateAllEstateItems } from "@/lib/tax-engine/property-valuation";
import { computeEffectiveValuation } from "@/lib/calc/estate-item-valuation";
import { validateFinancialSavingsFields, validateCryptoFields } from "@/lib/calc/inheritance-validate";
import { canBeDifferentPerson } from "@/lib/tax-engine/gift-prior-aggregation";
import { getDonorGroup } from "@/lib/tax-engine/gift-prior-aggregation";
import { earlierSameGroupGifts } from "@/lib/calc/gift-same-donor-answer";
import { FAMILY_BUSINESS_TOTAL_ASSETS_MISSING_MESSAGE } from "@/lib/tax-engine/gift-family-business-asset-equivalent";
import { firstPrefilledPriorRoundIssue } from "@/lib/calc/gift-prior-prefill-gate";
import { giftPriorSameDatePerRowIssue } from "@/lib/calc/gift-prior-same-date-rule";
import { giftNomineeBlockMessage } from "@/lib/calc/gift-required-inputs";
import { currentPriorRows } from "@/lib/calc/gift-donee-minor";
import { giftDeductionEraError } from "@/lib/calc/gift-required-inputs";
import { giftAppraisalFeeDateIssue } from "@/lib/calc/gift-required-inputs";
import { buildGiftAppraisalFee } from "@/lib/calc/appraisal-fee-form";
import { giftDropoutPriorDeductionIssue } from "@/lib/calc/gift-required-inputs";
import { giftPriorTimeBarredIssue } from "@/lib/calc/gift-required-inputs";
import type { GiftSubFormState } from "@/components/calc/gift-tax-form-shared";
import { priorGiftsNotUsed } from "@/lib/calc/gift-prior-not-used";
import { giftDateBelowTaxFloor } from "@/lib/calc/gift-required-inputs";
import { unrealGiftDateMessage } from "@/lib/calc/gift-required-inputs";
import { PRE_2000_GIFT_TAX_MESSAGE } from "@/lib/calc/gift-required-inputs";
import { foreignGiftTaxBaseMissing } from "@/lib/calc/gift-required-inputs";
import { validateVacancyPortion } from "@/lib/calc/estate-item-vacancy-validate";
import { trustScheduleIssue } from "@/lib/calc/estate-item-trust-validate";
import { trustDateIssue } from "@/lib/calc/estate-item-trust-validate";
import { validateReceivableItem } from "@/lib/calc/estate-item-receivable-validate";
import { validatePeriodicItem } from "@/lib/calc/estate-item-periodic-validate";
import { validateIntangibleItem } from "@/lib/calc/estate-item-intangible-validate";
import { priorGiftRowsError } from "@/components/calc/gift-tax-form-validate-prior";
import { burdenedGiftTransferError } from "@/components/calc/gift-tax-form-validate-burdened";
import { priorUsedDeductionError } from "@/components/calc/gift-tax-form-validate-prior";
import { familyBusinessTotalAssetsMissing } from "@/components/calc/gift-tax-form-validate-items";
import { stockValuationGateError } from "@/components/calc/gift-tax-form-validate-items";
import { giftDisasterLossFormError } from "@/components/calc/gift-tax-form-validate-items";
import { ineligibleSpecialCategoryMessage } from "@/components/calc/gift-tax-form-validate-items";
import { unassignedSpecialItemsMessage } from "@/components/calc/gift-tax-form-validate-items";
import { specialTreatmentAgeMissingMessage } from "@/components/calc/gift-tax-form-validate-items";
import { giftInstallmentError } from "@/lib/calc/gift-installment";
import { giftFormSpecialExclusionPriors } from "@/lib/calc/gift-special-treatment-facts";
import { simultaneousSpecialTypeConflictIndex } from "@/lib/calc/special-treatment-exclusion-rule";
import { simultaneousSpecialTypeConflictMessage } from "@/lib/calc/special-treatment-exclusion-rule";
import { isLateFilingWithinDeadline } from "@/lib/tax-engine/late-filing-reduction";
import { lateFilingWithinDeadlineMessage } from "@/lib/tax-engine/late-filing-reduction";
import { resolveGiftStatutoryDeadline } from "@/lib/calc/gift-api";
import { simultaneousSubForm } from "@/lib/calc/gift-simultaneous-sub";
import { giftEngineItems } from "@/lib/calc/gift-api";
import { resolveActiveUnlistedValuation } from "@/lib/calc/unlisted-valuation-mode";
import { isFormalUnlistedV2 } from "@/lib/tax-engine/valuation/unlisted-display-mode";

type GiftFormItem = FormState["giftItems"][number];

/**
 * 부동산 재산 1건의 공실·신탁수익권 입력 leaf 검증 — 주 건·동시증여 추가 건 공용(⑧↔⑫ 같은 leaf).
 * ⑫는 추가 건도 같은 재산 스키마(giftSubFormSchema)로 막으므로, 추가 건 ⑧에 빠지면 「UI 통과 ↔ API 400」이 된다.
 */
function giftItemPortionIssue(item: GiftFormItem, giftDate: string): string | null {
  // §61⑤ 미임대(공실) 부분 입력 정합 (rental-vacancy-portion) — 상속과 동일 단일 헬퍼
  const ve = validateVacancyPortion(item);
  if (ve) return ve;
  // §61 신탁수익권 수익 일정·평가기준일 시기
  const tbi = trustScheduleIssue(item) ?? trustDateIssue(item, giftDate || undefined);
  return tbi ? tbi.message : null;
}

/** 예금(§63④)·가상자산(§60②) 자동 계산 필수 필드 leaf 검증 — 주 건·추가 건 공용, giftItems·stockItems 전수에 건다 */
function giftItemFinancialIssue(item: GiftFormItem): string | null {
  return validateFinancialSavingsFields(item) ?? validateCryptoFields(item);
}

/**
 * 재산 1건의 시기·필수 입력 leaf 검증 — 주 건·동시증여 추가 건이 같은 순서로 쓴다(⑧↔⑫ 같은 leaf).
 */
function giftItemLeafIssue(item: GiftFormItem, giftDate: string): string | null {
  // 채권 현가할인 시기·입회금 5년 간주
  const rce = validateReceivableItem(item, giftDate);
  if (rce) return rce;
  // 정기금 시기(2004.1.1.·2011.1.1.)·필수 입력
  const pe = validatePeriodicItem(item, giftDate);
  if (pe) return pe;
  // 무체재산권 연도별 확정 수입 — 행 수=잔존연수
  return validateIntangibleItem(item, giftDate || undefined);
}

/**
 * §58② drop-out 직전 회차 공제를 입력만으로 구할 수 없음 · §58① ⑭ 뺄셈 전제 깨짐 · §58① 단서(부과제척기간 만료 회차) 계산 불가 조합
 * — ⑫ `refineGiftRequiredInputs`와 같은 술어. 엔진이 앞 증여를 쓰지 않는 신고(`priorGiftsNotUsed`)는 막지 않는다.
 */
function priorCreditUnresolvedIssue(form: GiftSubFormState): string | undefined {
  if (priorGiftsNotUsed(giftEngineItems(form), form.giftDate, form.donorPaysGiftTax, form.exemptionItems)) return undefined;
  const priorGifts = currentPriorRows(form);
  return (
    giftDropoutPriorDeductionIssue(
      form.giftDate,
      form.donor,
      priorGifts,
      form.donor === "grandparent" && form.isSubstituteGift,
      parseAmount(form.priorUsedDeduction),
    ) ??
    giftPriorTimeBarredIssue(form.giftDate, form.donor, priorGifts) ??
    // ⑧ 전용 — 값이 같아도 자동 채움·이력의 행 단독 값이면 막는다(④가 표지를 떼어 ⑫는 볼 수 없다)
    giftPriorSameDatePerRowIssue(form.giftDate, form.donor, priorGifts)
  );
}

/** 부·모를 한 건에 합친 이력을 상속세가 불러오면 다른 부모가 준 재산까지 가산된다(상증법 §13① — 피상속인이 증여한 재산만, 세액공제 리뷰 N-37) */
const MERGED_PARENTS_HISTORY_NOTE =
  " 이렇게 합친 이력은 나중에 상속세 계산에서 불러오지 마세요 — 다른 부모가 준 재산까지 가산됩니다. 상속세에는 피상속인이 준 재산만 직접 입력합니다.";

/**
 * G-M4: 동일그룹 판정은 isSameDonorGroup 엔진 헬퍼 재사용(동시증여는 earlierSameGroupGifts 경유).
 * 기존 하드코딩 (A=부/모, B=조부모) → 전 그룹 자동 적용.
 */
export function validateStep(step: number, form: FormState): string | null {
  // 달력에 없는 증여일 — 단계 표시줄로 건너뛴 단계의 시기 판정·평가도 이 날짜를 읽으므로 모든 단계에서 먼저 막는다(⑫와 같은 술어)
  const unrealGiftDate = unrealGiftDateMessage(form.giftDate);
  if (unrealGiftDate) return unrealGiftDate;
  if (step === 0) {
    if (!form.giftDate) return "증여일을 입력하세요.";
    if (giftDateBelowTaxFloor(form.giftDate)) return PRE_2000_GIFT_TAX_MESSAGE;
    if (!form.donor) return "증여자를 선택하세요.";
    // §57① 단서 (isSubstituteGift): donor !== "grandparent"이면 UI가 토글 미노출.
    // API 변환(④)에서 undefined strip되므로 여기서 추가 검증 불필요 — 3중 패턴 준수.
  }
  if (step === 1) {
    if (form.giftItems.length + form.stockItems.length === 0) {
      return "증여재산을 1개 이상 입력하세요.";
    }
    const allItems = [...form.giftItems, ...form.stockItems];
    // cash·financial·deposit은 위치 기반 자산이 아니므로 자산명 선택 입력
    const needsName = allItems.filter(
      (it) =>
        it.category !== "cash" &&
        it.category !== "financial" &&
        it.category !== "deposit" &&
        it.category !== "crypto_asset"
    );
    // 정식평가 비상장은 법인명이 자산명이다(④와 같은 헬퍼) — 정식평가 화면에는 자산명 칸이 없다
    const unnamed = needsName.find((it) => !resolveActiveUnlistedValuation(it).name.trim());
    if (unnamed) {
      return isFormalUnlistedV2(unnamed)
        ? "비상장주식 정식평가의 법인명을 입력하세요."
        : "모든 증여재산에 자산명을 입력하세요.";
    }
    // §61⑤ 미임대(공실)·§61 신탁수익권 (⑧↔⑫ 같은 leaf)
    for (const it of form.giftItems) {
      const pe = giftItemPortionIssue(it, form.giftDate);
      if (pe) return pe;
    }
    // U-04·U-10: 주식 평가 — ⑫와 같은 술어 (9호 + 일반기업 · V2 사업개시일)
    const stockGateErr = stockValuationGateError(form);
    if (stockGateErr) return stockGateErr;
    // §63④ 예금 자동 계산 필수 필드 검증 (⑧ 동기화 지점)
    // §60② 가상자산 필수 필드 검증 (⑧ 동기화 지점)
    for (const it of [...form.giftItems, ...form.stockItems]) {
      const fe = giftItemFinancialIssue(it);
      if (fe) return fe;
    }
    // 채권 현가할인 시기·입회금 5년 간주 (⑧↔⑫ 같은 leaf)
    for (const it of form.giftItems) {
      const leafErr = giftItemLeafIssue(it, form.giftDate);
      if (leafErr) return leafErr;
    }
    // 부동산·주식 부담부증여 양도소득세 함께 계산 — 토글 ON 검증(gift-tax-form-validate-burdened.ts)
    const burdenedErr = burdenedGiftTransferError(form);
    if (burdenedErr) return burdenedErr;

    // §54 재해손실공제(재산별) — ⑫와 같은 술어·같은 평가. 증여일은 0단계에서 확정됐다
    const disasterLossErr = giftDisasterLossFormError(form);
    if (disasterLossErr) return disasterLossErr;

    // §47① 채무인수액 > 재산평가액 경고 (차단 아님 — §47① 입증 후 허용 가능, 엔진 음수가드 위임)
    // 부동산(giftItems) + 주식(stockItems) 전수. 주식 평가액은 엔진 단일 진실(evaluateAllEstateItems)
    // — UI 자체 재계산 금지(dual-truth). 입력 미완성 예외는 try/catch → 0(경고 미발생, 엔진 위임).
    const debtCandidates = [...form.giftItems, ...form.stockItems];
    for (let i = 0; i < debtCandidates.length; i++) {
      const it = debtCandidates[i];
      const debtForGift = it.assumedDebtForGift ?? 0;
      if (debtForGift <= 0) continue;
      let valuation = 0;
      if (it.category === "listed_stock" || it.category === "unlisted_stock") {
        try {
          valuation = evaluateAllEstateItems([it], form.giftDate)[0]?.valuatedAmount ?? 0;
        } catch {
          valuation = 0;
        }
      } else {
        // 부동산 gross 평가액 단일 진실(시가→감정→매매사례→기준시가 + 상업용 건물 부수토지 §61①1호).
        // §66 담보하한 미적용 gross — 채무초과 경고 의미 보존.
        valuation = computeEffectiveValuation(it, form.giftDate);
      }
      if (valuation > 0 && debtForGift > valuation) {
        return `${it.name.trim() || `재산 ${i + 1}`}: 채무인수액(${debtForGift.toLocaleString("ko-KR")}원)이 평가액(${valuation.toLocaleString("ko-KR")}원)을 초과합니다. 입력값을 확인하세요. (과세가액 0으로 처리됩니다)`;
      }
    }
  }
  if (step === 2) {
    const priorRowError = priorGiftRowsError(form, giftFormSpecialExclusionPriors(form));
    if (priorRowError) return priorRowError;
    // ⑤·⑦ 자동 채움(단독·현행 한도 추정) 그대로인데 앞 회차 합산·과거 세율·바뀐 미성년 여부로 추정이 어긋나면 신고서 값 요구
    const prefillIssue = firstPrefilledPriorRoundIssue(form);
    if (prefillIssue) return prefillIssue;
    const nomineeBlock = giftNomineeBlockMessage(form, false);
    if (nomineeBlock) return nomineeBlock;
    const priorCreditIssue = priorCreditUnresolvedIssue(form);
    if (priorCreditIssue) return priorCreditIssue;
  }
  if (step === 3) {
    // U-25 — 마지막 단계(계산) 재검사: 단계 표시줄(onStepClick)로 Step 0에서 증여일을 고친 뒤
    //   Step 1을 거치지 않고 계산하면 남은 평가기준일이 통과한다(증여 폼은 제출 전 전체 검증이 없다).
    const finalStockGateErr = stockValuationGateError(form);
    if (finalStockGateErr) return finalStockGateErr;
    // §54 재해손실공제 — 단계 표시줄로 Step 0에서 증여일을 고친 뒤 Step 1을 거치지 않고 계산하면 재난 발생일 기한이 어긋난다
    const finalDisasterLossErr = giftDisasterLossFormError(form);
    if (finalDisasterLossErr) return finalDisasterLossErr;
    // 명의신탁 증여의제 — 과세특례·대납은 이 단계에서 고르고, 앞 단계를 단계 표시줄로 고치면 재검사가 필요하다
    const finalNomineeBlock = giftNomineeBlockMessage(form, true);
    if (finalNomineeBlock) return finalNomineeBlock;
    // 증여일 연혁 게이트 — 하한(2000.1.1.) · 부칙 §10 필수 입력 · §53의2 시행 전 공제액 (⑫와 같은 술어)
    const eraErr = giftDeductionEraError(form);
    if (eraErr) return eraErr;
    // 감정평가수수료 옛 한도의 신청일·감정일 — ⑫와 같은 술어, ④가 보내는 값 그대로
    const feeDateIssue = giftAppraisalFeeDateIssue(form.giftDate, buildGiftAppraisalFee(form));
    if (feeDateIssue) return feeDateIssue.message;
    // 단계 표시줄로 Step 0(증여일·증여자)을 고친 뒤 Step 2를 건너뛰었거나, 이 단계에서 대납을 켠 계산을 다시 막는다
    const finalPriorCreditIssue = priorCreditUnresolvedIssue(form);
    if (finalPriorCreditIssue) return finalPriorCreditIssue;
    /**
     * 🔴 G-07 B1 (⑧ 동기화 지점) — 가산세 축 필수 입력.
     *
     * 미입력이면 엔진이 **조용히 0**을 내거나(감면율 0 → 가산세 과대) 계산 자체가 어긋난다.
     * 「자동 안분 fallback 금지 — 미입력은 검증 오류로 차단」 정책과 같은 층위다.
     */
    if (form.filingStatus === "late" && !form.lateFilingDate) {
      return "기한후신고일을 입력하세요. (국세기본법 §48②2호 감면 구간 판정에 필요)";
    }
    // 연장된 법정신고기한(국세기본법 §5①) 이내면 기한 후 신고가 아니다 — ⑫와 같은 술어·같은 기한(④)
    if (form.filingStatus === "late") {
      const deadline = resolveGiftStatutoryDeadline(form);
      if (deadline && isLateFilingWithinDeadline(deadline, form.lateFilingDate)) {
        return lateFilingWithinDeadlineMessage(deadline);
      }
    }
    // 🔴 SC-K·RC-P: §68① 단서 건(§45의3·§45의5 이관)은 법정신고기한이 «증여일에서 파생되지
    //    않는다» — 「수혜법인 또는 특정법인의 법인세법 §60①에 따른 과세표준의 신고기한이
    //    속하는 달의 말일부터 3개월」이다. 이관 시 파생하지 못했으면(특정법인 사업연도
    //    종료일 미입력) 여기서 막는다. 본문 기한으로 되메우면 3개월 이른 값이 조용히
    //    §48②2호 감면 «구간»을 가른다(실측 20,000,000원 과다).
    if (
      form.filingStatus === "late" &&
      form.filingDeadlineBasis === "sec68_1_proviso" &&
      !form.statutoryDeadline?.trim()
    ) {
      return (
        "법정신고기한을 파생하지 못했습니다 — 의제 계산기로 돌아가 「특정법인의 사업연도 종료일」을 " +
        "입력하세요. (상증법 §68① 단서 — §45의3·§45의5는 법인세 신고기한이 속하는 달의 말일부터 3개월)"
      );
    }
    if (form.filingStatus === "on_time" && form.isUnderReported) {
      if (!form.originalFiledTax.trim()) {
        return "당초 신고세액을 입력하세요. (국세기본법 §47의3① 「과소신고한 납부세액」 산정에 필요)";
      }
      if (parseAmount(form.originalFiledTax) < 0) {
        return "당초 신고세액은 0원 이상이어야 합니다.";
      }
    }

    /**
     * 🔴 IG-086: 납부지연가산세(국세기본법 §47의4) 토글 ON인데 하위 칸이 비어 있으면,
     * ④가 키를 payload에서 빼고 엔진이 `LATE_PAYMENT_ZERO`를 돌려줘 **차단도 경고도 없이
     * 0원**이 된다. 증여 폼의 유일한 클라이언트 게이트는 이 validateStep이다(상속의
     * `validateInheritanceTaxInput` 같은 제출 전 전체 검증이 없다).
     *
     * 미납액 축은 IG-086 당시 「상속도 막지 않는 공유 갭」이라 미뤄 두었다 — 2026-09-11에
     * 공용 leaf 로 상속과 **함께** 열었다(`validateLatePaymentFields`). 조건·문구를
     * 세목마다 적으면 드리프트하므로 여기서는 leaf 를 부르기만 한다.
     */
    const lateErr = validateLatePaymentFields(form);
    if (lateErr) return lateErr;

    /**
     * 일반분 + 합산배제·명의신탁·과세특례분 병존 — 가산세·분납은 서식(신고)별로 산정한다. 서식별로 나눌 수 없는
     * 입력(과소신고 당초 신고세액, 납부지연 미납세액, 분납 희망액, 신고기한이 다른 건의 기한후신고)은 안분하지 않고
     * 막는다. ⑩ `gift-tax-input-refine.ts`·엔진과 같은 술어(`giftPenaltyStreamInputIssue`).
     */
    const streamErr = giftPenaltyStreamFormIssue(form, giftFormSpecialExclusionPriors(form));
    if (streamErr) return streamErr;

    // §53의2③ 기공제액 — 엔진이 min(입력값, 1억) 가드를 처리하므로 UI 단계에서는 차단하지 않음.
    // 단, 음수 입력은 의미 없으므로 차단.
    const cumUsed = parseAmount(form.priorUsedMarriageBirthDeduction);
    if (cumUsed < 0) {
      return "이미 공제받은 혼인·출산 공제액은 0원 이상이어야 합니다.";
    }
    // 1억 초과 입력은 엔진 가드(min 처리)로 안전 처리됨 — UI 차단 없음 (모순 방지)

    const priorUsedError = priorUsedDeductionError(form);
    if (priorUsedError) return priorUsedError;

    // §59 외국납부세액공제 §21① 점유비 한도 (H-32): foreignTaxPaid>0이면 국외 증여재산 과세표준 필수.
    // 미입력 시 엔진이 한도 미적용(전액 공제)하므로, 침묵 과다공제 방지 위해 입력 요구.
    if (
      foreignGiftTaxBaseMissing(parseAmount(form.foreignTaxPaid), parseAmount(form.foreignGiftTaxBase))
    ) {
      return "국외 증여재산 과세표준을 입력하세요. (§59 외국납부세액공제 §21① 점유비 한도 산정에 필요)";
    }

    // 엔진 superRefine 동기화 (⑧): 혼합 자산(N≥2)에서 특례 선택 시 귀속 미설정 차단 — ⑩과 같은 조건.
    if (form.specialTreatment !== "") {
      const unassignedMessage = unassignedSpecialItemsMessage(form);
      if (unassignedMessage) return unassignedMessage;

      // 특례 귀속 재산 종류 제약 — Zod superRefine 동기화 (⑧, R3 잔여 해소).
      const ineligibleMessage = ineligibleSpecialCategoryMessage(form);
      if (ineligibleMessage) return ineligibleMessage;

      // §30의5①·§30의6① 연령 요건 — 만 나이 미입력 차단(⑫ `refineGiftDateEraInputs`와 같은 술어). 미충족은 엔진 폴백
      const ageMissing = specialTreatmentAgeMissingMessage(form);
      if (ageMissing) return ageMissing;
    }

    // §30의6① 가업 영위기간 — Zod min(0) 동기화 (음수만 차단).
    // 10년 미만은 엔진이 특례 불가 판정(일반 스트림 폴백)으로 안전 처리 — UI 차단 없음 (모순 방지)
    if (
      form.specialTreatment === "family_business" &&
      parseDecimal(form.familyBusinessYears) < 0
    ) {
      return "가업 영위기간은 0 이상이어야 합니다.";
    }

    // U-17: 가업자산상당액(조특령 §27의6⑩) — 특례 주식의 법인 총자산 미입력 차단(자동 fallback 금지).
    //   ⑩ Zod(gift-tax-input-refine.ts)·엔진과 같은 술어 — 영위기간 10년 미만 명시(미적격)는 차단하지 않는다.
    if (familyBusinessTotalAssetsMissing(form, giftFormSpecialExclusionPriors(form))) return FAMILY_BUSINESS_TOTAL_ASSETS_MISSING_MESSAGE;

    // 연부연납(§71·§72) — 화면 선택지와 같은 기간 상한·허가일·분납 배타(§70② 단서). 결과 일정표 입력이라 API 미전송
    const installmentErr = giftInstallmentError(form, giftFormSpecialExclusionPriors(form));
    if (installmentErr) return installmentErr;

    // 상증령 §46①2호 동시증여 안분 (⑧) — Zod taxableValue.positive() 동기화.
    // §53(관계공제)·§53의2(혼인·출산공제) 모두 동시증여 안분(Phase 2) → 별도 차단 없음.
    if (form.simultaneousGifts !== undefined) {
      for (let i = 0; i < form.simultaneousGifts.length; i++) {
        if (parseAmount(form.simultaneousGifts[i].taxableValue) <= 0) {
          return `동시증여 ${i + 1}: 증여세 과세가액을 입력하세요. (자동 분할 없음 — §46①2호)`;
        }
      }
    }

    // D-2: 동시증여 다중 건 검증 (⑧ 지점) — 3-state: undefined skip, [] skip, [...] 전수 검증
    if (form.simultaneousGiftForms && form.simultaneousGiftForms.length > 0) {
      // 조특법 §30의5⑭·§30의6⑦ — 주 건·추가 건이 서로 다른 특례를 고름(⑫ giftSimultaneousRequestSchema와 같은 술어, 0 = 주 건)
      const specialConflictAt = simultaneousSpecialTypeConflictIndex([
        form.specialTreatment,
        ...form.simultaneousGiftForms.map((s) => s.specialTreatment),
      ]);
      for (let i = 0; i < form.simultaneousGiftForms.length; i++) {
        // 증여일·수증자 나이는 첫 번째 건의 것(④와 같은 함수) — 추가 건에 남은 값으로 검사하지 않는다
        const sub = simultaneousSubForm(form, form.simultaneousGiftForms[i]);
        // 증여자 관계 필수
        if (!sub.donor) {
          return `동시증여 건 ${i + 1}: 증여자 관계를 선택하세요.`;
        }
        // 동일 그룹 — 건 0 + 앞선 모든 추가 건과 비교. 관계만으로 사람을 구별할 수 없으면 «다른 사람» 답을 받는다
        const subSameGroup = earlierSameGroupGifts(sub.donor, form.donor, form.simultaneousGiftForms.slice(0, i));
        if (subSameGroup.length > 0) {
          const askable = canBeDifferentPerson(sub.donor);
          if (askable && sub.isDifferentDonorFromEarlier === undefined) {
            const others = subSameGroup.map((g) => g.label).join("·");
            return `동시증여 건 ${i + 1}(${DONOR_LABELS[sub.donor]}): ${others}과 다른 사람인지 선택하세요 (상증법 §47② 동일인 합산).`;
          }
          if (!askable || sub.isDifferentDonorFromEarlier === false) {
            const first = subSameGroup[0];
            return `동시증여 건 ${i + 1}(${DONOR_LABELS[sub.donor]})이 ${first.label}(${DONOR_LABELS[first.donor]})과 같은 동일인 그룹(상증법 §47②)입니다. 동일인의 증여는 한 건으로 합산해 입력하세요.${first.donor !== sub.donor ? MERGED_PARENTS_HISTORY_NOTE : ""}`;
          }
        }
        // 증여재산 필수 (자동 안분 fallback 금지 정책 — ⑧)
        if (sub.giftItems.length + sub.stockItems.length === 0) {
          return `동시증여 건 ${i + 1}(${DONOR_LABELS[sub.donor]}): 증여재산을 1개 이상 입력하세요.`;
        }
        if (specialConflictAt === i + 1) return `동시증여 건 ${i + 1}: ${simultaneousSpecialTypeConflictMessage(form.giftDate)}`;
        // 추가 건도 ⑩(giftSubFormSchema = giftTaxInputSchema)이 재산 종류·총자산을 같은 술어로 막는다 — UI 통과 ↔ API 400 방지
        const subStockGateErr = stockValuationGateError(sub);
        if (subStockGateErr) return `동시증여 건 ${i + 1}: ${subStockGateErr}`;
        // §54 재해손실공제 — 추가 건 재산도 ⑫(giftSubFormSchema)가 같은 술어로 막는다. ④와 같이 첫 건 증여일을 싣는다
        const subDisasterLossErr = giftDisasterLossFormError({ ...sub, simultaneousGiftForms: undefined } as FormState);
        if (subDisasterLossErr) return `동시증여 건 ${i + 1}: ${subDisasterLossErr}`;
        // 추가 건 재산도 주 건과 같은 leaf — 공실·신탁(giftItems) · 예금·가상자산(giftItems+stockItems) · 채권·정기금·무체재산권(giftItems)
        for (const it of sub.giftItems) {
          const subLeafErr = giftItemPortionIssue(it, form.giftDate);
          if (subLeafErr) return `동시증여 건 ${i + 1}: ${subLeafErr}`;
        }
        for (const it of [...sub.giftItems, ...sub.stockItems]) {
          const subFinErr = giftItemFinancialIssue(it);
          if (subFinErr) return `동시증여 건 ${i + 1}: ${subFinErr}`;
        }
        for (const it of sub.giftItems) {
          const subLeafErr = giftItemLeafIssue(it, form.giftDate);
          if (subLeafErr) return `동시증여 건 ${i + 1}: ${subLeafErr}`;
        }
        // 추가 건의 사전증여 — 주 건(2·4단계)과 같은 검사. ⑫는 추가 건에도 같은 필수 칸을 요구한다
        const subPriorRowError = priorGiftRowsError(sub, giftFormSpecialExclusionPriors(form));
        if (subPriorRowError) return `동시증여 건 ${i + 1}: ${subPriorRowError}`;
        const subPrefillIssue = firstPrefilledPriorRoundIssue(sub);
        if (subPrefillIssue) return `동시증여 건 ${i + 1}: ${subPrefillIssue}`;
        // 추가 건 서브폼도 같은 가산세·분납 입력(신고 상태·과소신고·분납 희망액)을 가진다 — 주 건과 같은 술어
        // §30의5⑭·§30의6⑦ 배제 판정은 모든 건의 특례 사전증여 행 합집합 — 엔진(gift-simultaneous.ts)·⑫와 같은 목록
        const subStreamErr = giftPenaltyStreamFormIssue(sub as FormState, giftFormSpecialExclusionPriors(form));
        if (subStreamErr) return `동시증여 건 ${i + 1}: ${subStreamErr}`;
        const subNomineeBlock = giftNomineeBlockMessage(sub, true);
        if (subNomineeBlock) return `동시증여 건 ${i + 1}: ${subNomineeBlock}`;
        // §58② drop-out 직전 회차 공제 — ⑫는 추가 건에도 `refineGiftRequiredInputs`로 같은 술어를 건다
        const subPriorCreditIssue = priorCreditUnresolvedIssue(sub);
        if (subPriorCreditIssue) return `동시증여 건 ${i + 1}: ${subPriorCreditIssue}`;
        const subEraErr = giftDeductionEraError(sub);
        if (subEraErr) return `동시증여 건 ${i + 1}: ${subEraErr}`;
        const subFeeDateIssue = giftAppraisalFeeDateIssue(sub.giftDate, buildGiftAppraisalFee(sub));
        if (subFeeDateIssue) return `동시증여 건 ${i + 1}: ${subFeeDateIssue.message}`;
        const subPriorUsedError = priorUsedDeductionError(sub);
        if (subPriorUsedError) return `동시증여 건 ${i + 1}: ${subPriorUsedError}`;
        const subUnassignedMessage = unassignedSpecialItemsMessage(sub);
        if (subUnassignedMessage) return `동시증여 건 ${i + 1}: ${subUnassignedMessage}`;
        const subIneligibleMessage = ineligibleSpecialCategoryMessage(sub);
        if (subIneligibleMessage) return `동시증여 건 ${i + 1}: ${subIneligibleMessage}`;
        const subAgeMissing = specialTreatmentAgeMissingMessage(sub);
        if (subAgeMissing) return `동시증여 건 ${i + 1}: ${subAgeMissing}`;
        // U-17: 가업자산상당액 — 법인 총자산 미입력
        if (familyBusinessTotalAssetsMissing(sub, giftFormSpecialExclusionPriors(form))) {
          return `동시증여 건 ${i + 1}: ${FAMILY_BUSINESS_TOTAL_ASSETS_MISSING_MESSAGE}`;
        }
      }
    }

    /**
     * 대납(代納) gross-up 차단 조합 ⑧ — Zod ⑫ superRefine과 동일 메시지.
     *
     * 🔴 IG-102·IG-161: 종전 ⓐ는 구 간이 필드 `simultaneousGifts`(증여의제 prefill 전용)만
     * 봤고, **현행 UI 경로가 쓰는 `simultaneousGiftForms`**를 보지 않았다. 두 토글은
     * GiftCreditChecklist에서 서로를 가리지 않는 형제라 함께 켤 수 있으므로, ⑧을 통과한 뒤
     * 서버 Zod(`giftSimultaneousRequestSchema`)가 400으로 막았다 — 이 저장소가 명시적으로
     * 금지하는 「UI 통과 ↔ API 400 모순」이고, 이 블록 주석이 선언한 「Zod ⑫와 동일 메시지」
     * 규약과도 어긋났다. ⇒ ⓓ·ⓔ를 Zod와 같은 문구로 추가한다.
     */
    // ⓔ 추가 건 자신의 대납 (SimultaneousGiftCard가 중첩 렌더하는 체크리스트로 켤 수 있다)
    if (form.simultaneousGiftForms) {
      const subIdx = form.simultaneousGiftForms.findIndex((sub) => sub.donorPaysGiftTax === true);
      if (subIdx >= 0) {
        return "동시증여 추가 건에는 대납(代納)을 사용할 수 없습니다.";
      }
    }
    if (form.donorPaysGiftTax === true) {
      // ⓐ 동시증여(구 간이 배열) + 대납
      if (form.simultaneousGifts && form.simultaneousGifts.length > 0) {
        return "동시증여와 대납(代納)은 현재 함께 계산할 수 없습니다.";
      }
      // ⓓ 동시증여 다중 건(현행 경로) + 대납
      if (form.simultaneousGiftForms && form.simultaneousGiftForms.length > 0) {
        return "동시증여 다중 건 계산과 대납(代納)은 현재 함께 계산할 수 없습니다.";
      }
      // ⓑ 2-스트림 특례 + 대납
      if (form.specialTreatment === "startup" || form.specialTreatment === "family_business") {
        return "가업·창업 특례(2-스트림)와 대납(代納)은 현재 함께 계산할 수 없습니다.";
      }
      // ⓒ 세대생략(donorGroup=B) + 대납
      if (form.donor && getDonorGroup(form.donor) === "B") {
        return "세대생략 할증 대상 증여와 대납(代納)은 현재 함께 계산할 수 없습니다.";
      }
    }
  }
  return null;
}

/**
 * SV-B4 — 단계 표시줄(onStepClick)은 검사 없이 단계를 옮겨, 건너뛴 앞 단계의 ⑧이 실행되지 않는다
 * (증여 폼에는 상속 `validateInheritanceTaxInput` 같은 제출 전 전체 검증이 없다). 계산 직전에
 * `step` 앞 단계를 순서대로 다시 검사해 처음 걸린 단계와 「단계 이름 — 문구」를 돌려준다.
 */
export function earlierStepError(
  form: FormState,
  step: number,
): { step: number; message: string } | null {
  for (let i = 0; i < step; i++) {
    const err = validateStep(i, form);
    if (err) return { step: i, message: `「${STEPS[i]}」 단계 입력을 확인하세요 — ${err}` };
  }
  return null;
}
