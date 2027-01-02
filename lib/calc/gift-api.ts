/**
 * gift-api.ts — 증여세 폼→엔진 입력 변환 (④ 지점)
 *
 * buildGiftTaxInput: GiftTaxFormState → GiftTaxInput 순수 함수.
 * GiftTaxForm.tsx 오케스트레이터가 import해 사용.
 *
 * G-H3: buildInput 테스트 전무 → 순수 함수로 추출하여 단위 테스트 가능하게 함.
 */

import { withoutBoIdentity } from "@/lib/calc/gift-deemed-bo-identity";
import { withoutRcForm, withoutRcIdentity } from "@/lib/calc/gift-deemed-rc-form";
import { parseAmount } from "@/lib/calc/number-parse";
import { resolveActiveUnlistedValuation } from "@/lib/calc/unlisted-valuation-mode";
import { injectUnlistedV2EvaluationDate } from "@/lib/calc/unlisted-valuation-mode";
import { injectSuperficiesRemainingYears, injectIntangibleRemainingYears, injectSavingsAccrualIfAuto, injectReceivableValuationDate, injectCbValuationDate, injectTrustBenefitRemainingYears, injectPeriodicRemainingYears, injectCryptoUnitPriceIfTimeseries } from "@/lib/calc/estate-item-valuation";
import { buildGiftAppraisalFee } from "@/lib/calc/appraisal-fee-form";
import { deriveDonorRelation } from "@/components/calc/gift-tax-form-shared";
import { resolveIsMinorDonee } from "@/lib/calc/gift-donee-minor";
import { simultaneousSubForm } from "@/lib/calc/gift-simultaneous-sub";
import { priorRowsWithDoneeAge } from "@/lib/calc/gift-donee-minor";
import { buildSpecialTreatmentFacts } from "@/lib/calc/gift-special-treatment-facts";
import { getGiftFilingDueDates } from "@/lib/calc/inheritance-gift-filing-deadline";
import { lateFilingSplitBlockReason } from "@/lib/calc/inheritance-gift-filing-deadline";
import type { InheritanceGiftPenaltyInput } from "@/lib/tax-engine/inheritance-gift-penalty";
import { buildFilingPenaltyInput } from "@/lib/calc/inheritance-gift-filing-penalty-input";
import { giftReportedFilingInput } from "@/lib/calc/gift-reported-filing";
import { priorGiftsForFiling } from "@/lib/calc/inheritance-reported-filing";
import type {
  GiftTaxInput,
  GiftDeductionInput,
  GiftTaxCreditInput,
} from "@/lib/tax-engine/types/inheritance-gift.types";
import type { FormState, GiftSubFormState } from "@/components/calc/gift-tax-form-shared";
import type { GiftDonorRelation } from "@/lib/tax-engine/types/inheritance-gift.types";
import { jointLiabilityStatutorilyExempt } from "@/lib/calc/gift-joint-liability-exempt";
import { parseSpouseDeductedBefore2003 } from "@/lib/calc/gift-required-inputs";
import { spouseDeductedBefore2003Required } from "@/lib/calc/gift-required-inputs";
import { isMarriageBirthEraDate } from "@/lib/tax-engine/deductions/gift-deductions";
import { giftDisasterLossApplicable } from "@/lib/tax-engine/deductions/gift-disaster-loss-deduction";
import type { EstateItem } from "@/lib/tax-engine/types/inheritance-gift.types";

// GiftSubForm re-export — gift-api.ts 공개 계약 (⑬ 지점에서 참조)
export type { GiftSubFormState as GiftSubForm };

export type { FormState as GiftTaxFormState };

/** 폼 재산 → 엔진이 받는 재산(표시 전용 값 제거·증여일 기준 값 주입). 앞 증여를 쓰는지 보는 ⑧도 같은 재산으로 평가한다 */
export function giftEngineItems(form: Pick<FormState, "giftItems" | "stockItems" | "giftDate">): EstateItem[] {
  // 비상장주식 모드 strip — simple 모드인데 V2가 잔존하는 경우 엔진 전달 전 제거
  // 지상권 잔존연수 합성 — 평가기준일(증여일) 기준 (§61③, override 우선)
  // §63④ 예금 자동 계산 주입 — auto 모드 시 미수이자·원천징수세액 pre-inject
  const giftDateObj = form.giftDate ? new Date(form.giftDate) : undefined;
  return [...form.giftItems, ...form.stockItems]
    // 별지 제10호의4 인적사항(주민등록번호 등)은 표시 전용 — 서버로 보내지 않는다
    .map(withoutBoIdentity)
    // 별지 제10호의3 서식 echo(§45의3 이관)도 표시 전용 — 관계별 배열이 커서 요청 본문에서 뗀다
    .map(withoutRcForm)
    // 별지 제10호의3 인적사항(주민등록번호 등) — 표시 전용이라 서버로 보내지 않는다
    .map(withoutRcIdentity)
    .map(resolveActiveUnlistedValuation)
    // U-06 — V2 평가기준일 칸을 비우면 화면·⑧과 같은 fallback(단일 헬퍼)으로 채운다 — ⑫ 필수값
    .map((i) => injectUnlistedV2EvaluationDate(i, form.giftDate || undefined))
    .map((i) => injectSuperficiesRemainingYears(i, form.giftDate || undefined))
    .map((i) => injectIntangibleRemainingYears(i, form.giftDate || undefined))
    .map((i) => (giftDateObj ? injectSavingsAccrualIfAuto(i, giftDateObj) : i))
    .map((i) => injectReceivableValuationDate(i, form.giftDate || undefined))
    .map((i) => injectCbValuationDate(i, form.giftDate || undefined))
    .map((i) => injectTrustBenefitRemainingYears(i, form.giftDate || undefined))
    .map((i) => injectPeriodicRemainingYears(i, form.giftDate || undefined))
    .map(injectCryptoUnitPriceIfTimeseries)
    // §54 재해손실공제 — 적용 대상이 아닌 재산·빈 입력은 싣지 않는다(3중 패턴: UI는 칸을 숨기고 ⑧은 대상만 검사)
    .map(normalizeGiftDisasterLoss);
}

/**
 * §54 재해손실공제 입력 정리 (④) — 합산배제증여재산·이관 법정산식 자산(`giftDisasterLossApplicable` 아님)과 손실가액이 없는 입력은
 * 키째 뗀다. 남기는 입력은 빈 보전 가능액(0)·미선택 재난 종류("")·빈 재난일을 싣지 않는다(Zod enum·정규식이 빈 문자열을 거부).
 * 손실가액은 있는데 재난일이 비면 ⑧·⑫가 막으므로 여기서 채우지 않는다(날짜를 만들어 넣는 fallback 금지).
 */
export function normalizeGiftDisasterLoss<T extends Pick<EstateItem, "giftDisasterLoss" | "isAggregationExcludedGift" | "isStatutoryFormulaValue">>(item: T): T {
  const loss = item.giftDisasterLoss;
  if (!loss) return item;
  const { giftDisasterLoss: _dropped, ...rest } = item;
  if (!giftDisasterLossApplicable(item) || !(loss.lossValue > 0)) return rest as T;
  return {
    ...rest,
    giftDisasterLoss: {
      lossValue: loss.lossValue,
      ...(loss.compensatedValue ? { compensatedValue: loss.compensatedValue } : {}),
      ...(loss.disasterType ? { disasterType: loss.disasterType } : {}),
      ...(loss.disasterDate ? { disasterDate: loss.disasterDate } : {}),
    },
  } as T;
}

/**
 * buildGiftTaxInput — GiftTaxFormState → GiftTaxInput 순수 변환 함수 (④ 지점).
 *
 * 변환 규칙:
 *   - 비상장주식 비활성 모드 잔존 데이터 strip (resolveActiveUnlistedValuation)
 *   - sourceCalculationId(UI 메타) strip — 엔진에 전달하지 않음
 *   - isGenerationSkip: donor === "grandparent" 자동 파생 (G-M2b)
 *   - donorRelation: deriveDonorRelation(donor, isMinorDonee) 자동 파생 (G-M3)
 *   - marriageExemption / birthExemption: parseAmount || undefined (직계존속 여부는 UI가 통제)
 *   - priorUsedDeduction: parseAmount || undefined
 *   - spouseDeductedBefore2003: 배우자·증여일 2003~2007일 때만 전달 — 「0」 보존, 공란 → undefined(⑧·⑫ 차단)
 *   - priorUsedMarriageBirthDeduction: 2024.1.1. 전 증여면 전달하지 않음(§53의2 없음)
 *   - foreignTaxPaid: parseAmount || undefined
 *   - specialTreatment: "" → undefined
 *   - startupInvestmentCompleted: specialTreatment==="startup"일 때만 전달, 아니면 undefined
 *   - familyBusinessYears: specialTreatment==="family_business" + 입력 시에만 전달 (빈값 → undefined → 엔진 기본 10년)
 *   - exemptions: 빈 배열 → undefined
 */
export function buildGiftTaxInput(form: FormState): GiftTaxInput {
  const allItems = giftEngineItems(form);

  // ⑧(`gift-tax-form-validate.ts` 「증여자를 선택하세요.」)이 미선택("")을 차단하므로
  //   ④ 도달 시 항상 선택돼 있다(anchor PF-S39-DONOR-BLOCK-SINGLE·ALLOC).
  // 🚫 기본값 되메움 금지 — 「부」 고정이 증여의제 이관 과소과세의 원인이었다(리뷰 #1).
  const donor = form.donor as GiftDonorRelation;

  const donorRelation = deriveDonorRelation(donor, resolveIsMinorDonee(form));
  const deductionInput: GiftDeductionInput = {
    donorRelation,
    marriageExemption: parseAmount(form.marriageExemption) || undefined,
    birthExemption: parseAmount(form.birthExemption) || undefined,
    priorUsedDeduction: parseAmount(form.priorUsedDeduction) || undefined,
    // §53의2③ 기공제 누적 — 3중 패턴: 빈값/0이면 undefined → 엔진 기본(기공제 0) 유지
    // 2024.1.1. 전 증여에는 §53의2가 없어 남은 기공제액은 싣지 않는다(금번 공제액이 남으면 ⑧·⑫가 차단)
    priorUsedMarriageBirthDeduction: isMarriageBirthEraDate(form.giftDate)
      ? parseAmount(form.priorUsedMarriageBirthDeduction) || undefined
      : undefined,
    spouseDeductedBefore2003: spouseDeductedBefore2003Required(
      [...form.giftItems, ...form.stockItems],
      donorRelation,
      form.giftDate,
    )
      ? parseSpouseDeductedBefore2003(form.spouseDeductedBefore2003)
      : undefined,
    // 상증령 §46①2호 동시증여 안분 — 3-state 보존(OFF=undefined). string→number 변환.
    // taxableValue ≤ 0 항목 제거(엔진 필터·Zod positive 정합 — 빈/0행은 "없음" 동일 취급).
    simultaneousGifts: form.simultaneousGifts
      // 수증자가 같으므로 직계존속 상대 건의 성년·미성년도 이 폼의 판정을 따른다(증여의제 이관은 성년으로 싣는다)
      ?.map((g) => ({
        donorRelation:
          g.donorRelation === "lineal_ascendant_adult" || g.donorRelation === "lineal_ascendant_minor"
            ? deriveDonorRelation("father", resolveIsMinorDonee(form))
            : g.donorRelation,
        taxableValue: parseAmount(g.taxableValue),
      }))
      .filter((g) => g.taxableValue > 0),
  };

  const creditInput: GiftTaxCreditInput = {
    foreignTaxPaid: parseAmount(form.foreignTaxPaid) || undefined,
    foreignGiftTaxBase: parseAmount(form.foreignGiftTaxBase) || undefined, // §21① 점유비 한도 분자 (H-32)
    // 🔴 G-07 B1: §69 신고세액공제 축 — 폼 3-state에서 파생한다(단일 소스).
    //   기한후신고·무신고 모두 「신고기한 이내 신고」가 아니므로 공제 없음(종전과 동일).
    isFiledOnTime: form.filingStatus === "on_time",
    // §69② 신고분 — 과소신고일 때만 (신고한 과세표준·신고서에서 뺀 기납부세액)
    ...giftReportedFilingInput(form),
    // 특례 선택·창업자금 투자 완료·가업 영위기간·연령 요건(§30의5①·§30의6①) — ⑧과 같은 변환(단일 소스)
    ...buildSpecialTreatmentFacts(form),
    // G-M8: startupNewHiresAtLeast10 — startup 선택 시에만 전달 (3중 패턴: specialTreatment!=="startup"이면 undefined strip)
    startupNewHiresAtLeast10:
      form.specialTreatment === "startup"
        ? form.startupNewHiresAtLeast10
        : undefined,
  };

  return {
    giftDate: form.giftDate,
    donorRelation,
    donor,
    giftItems: allItems,
    exemptions: form.exemptionItems.length > 0 ? form.exemptionItems : undefined,
    // sourceCalculationId(UI 메타)는 엔진 입력에서 strip (지점 ④).
    // specialTreatmentType·priorSpecialTaxPaid는 엔진 필요 필드 — strip 금지.
    // baseTaxPrefilled(⑤·⑦ 자동 채움 표시)도 UI 메타 — ⑧ 게이트 전용, 엔진 비전달.
    // 「그 증여 때 수증자가 미성년」은 주민등록번호 등 판정 결과로 맞춰 보낸다(주민등록번호는 보내지 않는다)
    // 신고서에 합산하지 않은 앞 증여 표시(filedGiftTaxBase)는 과소신고일 때만 보낸다
    priorGiftsWithin10Years: priorGiftsForFiling(form.filingStatus, form.isUnderReported, priorRowsWithDoneeAge(form)).map(
      ({ sourceCalculationId: _src, baseTaxPrefilled: _prefilled, ...rest }) => rest,
    ),
    // G-M2b: isGenerationSkip → donor === "grandparent" 자동 파생
    isGenerationSkip: form.donor === "grandparent",
    isMinorDonee: resolveIsMinorDonee(form),
    // §57① 단서 — donor=grandparent 일 때만 전송, 그 외 undefined strip (3중 패턴)
    isSubstituteGift: form.donor === "grandparent" ? (form.isSubstituteGift || undefined) : undefined,
    deductionInput,
    creditInput,
    /**
     * 🔴 G-07 B1: 신고불성실가산세 축 (국세기본법 §47의2·§47의3).
     *
     * ⚠️ **정상 신고면 키 자체를 넣지 않는다** — 엔진 기본이 `{filingStatus:"on_time"}`이라
     *    결과는 같지만, 이력에 남는 payload 를 종전과 동일하게 유지한다(3중 패턴 규약).
     * 🔑 법정신고기한은 **④가 파생**한다 — 엔진은 받기만 한다(§68① 단서 케이스 때문).
     */
    ...buildFilingPenalty(form),
    // 감정평가수수료 공제 (§55①·시행령 §46의2 → §20의3 준용)
    appraisalFee: buildGiftAppraisalFee(form),
    // 분납 (§70②) — 별지10호 (52). 엔진이 finalTax로 calcInstallmentSplit 후 cashDeferred echo
    // 기한 후 신고는 분납 없음 — (52)를 비운다(분납 카드와 같은 술어)
    applyInstallmentSplit:
      form.splitPaymentEnabled &&
      !lateFilingSplitBlockReason(form.filingStatus === "late" ? form.lateFilingDate : undefined),
    requestedSplitAmount: form.splitPaymentAmount
      ? parseAmount(form.splitPaymentAmount)
      : undefined,
    // §36 대납(代納) gross-up — 명시 키 (spread 금지: 침묵 strip 방지)
    donorPaysGiftTax: form.donorPaysGiftTax,
    // 「상증법」§4의2⑥ 단서 — 계산 재산이 전부 열거 유형이면 「예」가 법적으로 불가하다.
    //   ⑤가 토글을 잠그지만 폼 값이 `true`로 남아 있을 수 있어(복원·순서 조작) 여기서도 막는다
    //   — 표시 fallback이 있는 필드는 API 변환에도 같은 fallback을 건다(3중 패턴).
    donorHasJointLiability: jointLiabilityStatutorilyExempt(form.giftItems, form.stockItems)
      ? false
      : form.donorHasJointLiability,
    // §36 부분 대납 — 빈값/0 → undefined → 엔진 ?? 0 (전액 대납 기존 동작)
    doneePaidGiftTax: parseAmount(form.doneePaidGiftTax ?? "") || undefined,
  };
}


/**
 * 🔴 G-07 B1: 폼 3-state → 엔진 가산세 입력 (④ 지점).
 *
 * 게이팅 규칙 자체는 **상속과 공용**이다(`buildFilingPenaltyInput`). 이 함수가 하는 일은
 * **증여 고유의 법정신고기한 파생**뿐 — §68① 「증여받은 날이 속하는 달의 말일부터 3개월」.
 *
 * 🔴 SC-K·RC-P: §68①은 **단서**를 가진다 — §45의3·§45의5는 「수혜법인 또는 특정법인의
 *    「법인세법」 제60조제1항에 따른 과세표준의 신고기한이 속하는 달의 말일부터 3개월」이다.
 *    종전에는 이 함수가 본문만 파생했고, 엔진 주석(`inheritance-gift-penalty.ts:76`)과
 *    이 파일 :127이 둘 다 「④가 파생한다 — 단서 케이스 때문」이라 적어 두었는데
 *    **그 책임층이 단서를 몰랐다**. 3개월 이른 기한이 §48②2호 감면 «구간»을 갈라
 *    실측 20,000,000원이 과다 산출됐다.
 *    ⇒ 단서 건은 의제 계산기가 파생해 `statutoryDeadline`으로 실어 보낸다. 여기서는
 *      그 값을 **우선**하고, 없을 때만 본문을 파생한다(⑧이 단서 건의 공란을 막는다).
 */
export function resolveGiftStatutoryDeadline(form: FormState): string | undefined {
  return form.statutoryDeadline?.trim() || getGiftFilingDueDates(form.giftDate)?.filing;
}

function buildFilingPenalty(form: FormState): { filingPenalty?: InheritanceGiftPenaltyInput } {
  return buildFilingPenaltyInput(form.filingStatus, form, resolveGiftStatutoryDeadline(form));
}

/**
 * buildSimultaneousGiftInputs — 건 0 + simultaneousGiftForms(추가 건 배열) → GiftTaxInput[] 변환 (④ 지점)
 *
 * UI 설계 §2(④): 동시증여 다중 건 세액 계산에서 호출.
 * buildGiftTaxInput을 건 0 + 각 추가 건에 모두 적용.
 * 동시증여 없음(undefined/[]) → [건0] 단건 반환.
 * 동시증여는 같은 수증자가 같은 날 받은 증여라 추가 건의 증여일·수증자 나이는 항상 건 0의 것을 싣는다(⑫가 같은지 검사).
 *
 * ⑬ 지점: Route body에 포함될 inputs 배열 직렬화는 호출부(GiftTaxForm.tsx)에서 처리.
 */
export function buildSimultaneousGiftInputs(form: FormState): GiftTaxInput[] {
  const base = buildGiftTaxInput(form);
  if (!form.simultaneousGiftForms || form.simultaneousGiftForms.length === 0) {
    return [base];
  }
  const additional = form.simultaneousGiftForms.map((sub) => ({
    // simultaneousGiftForms는 Omit<FormState, "simultaneousGiftForms">
    // buildGiftTaxInput은 simultaneousGiftForms 필드를 사용하지 않으므로 spread로 확장
    ...buildGiftTaxInput({ ...simultaneousSubForm(form, sub), simultaneousGiftForms: undefined } as FormState),
    isDifferentDonorFromEarlier: sub.isDifferentDonorFromEarlier || undefined,
  }));
  return [base, ...additional];
}
