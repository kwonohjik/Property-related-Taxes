"use client";

/**
 * gift-tax-form-shared.tsx
 *
 * GiftTaxForm 공유 타입·상수·헬퍼·Step 컴포넌트 (800줄 정책 분리).
 * GiftTaxForm.tsx 오케스트레이터가 import.
 */

import { useMemo, useState } from "react";

import type {
  EstateItem,
  PriorGift,
  DonorRelation,
  GiftDonorRelation,
} from "@/lib/tax-engine/types/inheritance-gift.types";
import type { ExemptionCheckedItem } from "@/lib/tax-engine/exemption-evaluator";
import type { AppraisalFeeFormFields } from "@/lib/calc/appraisal-fee-form";
import { DateInput } from "@/components/ui/date-input";
import { PropertyValuationForm } from "@/components/calc/PropertyValuationForm";
import { StockValuationForm } from "@/components/calc/StockValuationForm";
import { CollapsibleEstateGroup } from "@/components/calc/inheritance/CollapsibleEstateGroup";
import { sumEstateItemsValuation } from "@/lib/stores/inheritance-summary";
import { ExemptionChecklist } from "@/components/calc/exemption/ExemptionChecklist";
import { PriorGiftInput } from "@/components/calc/PriorGiftInput";
import { INITIAL_APPRAISAL_FEE_FIELDS } from "@/lib/calc/appraisal-fee-form";
import { clearDifferentDonorFlags } from "@/lib/calc/gift-same-donor-answer";
import { clearSameDonorAnswers } from "@/lib/calc/gift-same-donor-answer";
import { deriveDonorRelation } from "@/lib/calc/prior-gift-donee-derive";
import { GiftCreditChecklist } from "@/components/calc/gift/GiftCreditChecklist";
import { GiftSubstituteGiftToggle } from "@/components/calc/gift/GiftSubstituteGiftToggle";
import { DoneeMinorField } from "@/components/calc/gift/DoneeMinorField";
import { isNomineeGeneralStreamFiling } from "@/lib/tax-engine/gift-nominee-trust-era";
import { NomineeDonorNotice } from "@/components/calc/gift/NomineeAggregationNotices";
import { NomineeDeductionNotice } from "@/components/calc/gift/NomineeAggregationNotices";
import { giftDateBelowTaxFloor } from "@/lib/calc/gift-required-inputs";
import { PRE_2000_GIFT_TAX_MESSAGE } from "@/lib/calc/gift-required-inputs";
import { unrealGiftDateMessage } from "@/lib/calc/gift-required-inputs";
import { ToneCard } from "@/components/calc/shared/ToneCard";
import { CURRENT_SURCHARGE_RATE } from "@/lib/tax-engine/data/installment-surcharge-rates";
import { resolveGiftFilingDueDates } from "@/lib/calc/inheritance-gift-filing-deadline";

// ============================================================
// 폼 상태 타입
// ============================================================

export interface FormState extends AppraisalFeeFormFields {
  // Step 0
  giftDate: string;
  donorRelation: DonorRelation;
  /** Phase A: 증여자 관계 (동일인 §47 합산 그룹화 + §57 적용 판정) */
  /**
   * §47 동일인 합산 그룹 + §53 공제 관계의 **단일 소스**.
   * `""`(미선택)을 허용한다 — 증여의제 이관(`buildGiftWizardPrefill`)은 관계를 모르는 분기에서
   * 이 값을 비워 보내고 ⑧(`validateStep(0)`)이 차단한다. 기본값 「부」가 *선택 완료 상태*로
   * 남아 §53 제2호 5천만원 공제가 묻지 않고 붙던 것을 막는다(리뷰 #1, 실측 −3,880,000).
   */
  donor: GiftDonorRelation | "";
  /** G-M2b: isGenerationSkip은 buildInput에서 donor 파생으로 자동 설정됨.
   *  UI 토글 제거됨 — donor=grandparent이면 엔진에서 세대생략 적용.
   *  이 필드는 예외 케이스(manually override)를 위해 FormState에 보존하나
   *  buildInput에서 donor === "grandparent"로 덮어씀.
   */
  isGenerationSkip: boolean;
  isMinorDonee: boolean;
  /**
   * 수증자 주민등록번호 — 앞 7자리로 미성년 자동판정(증여일의 성년 연령 미만 — 2013.7.1. 전 20세 · 이후 19세).
   * 클라이언트 derive 전용(엔진 미전송)·체크섬 검증 생략. 파싱불가/미입력 시 isMinorDonee 수동 fallback.
   * optional — 기존 신규 필드 패턴(donorPaysGiftTax 등) 일관. INITIAL_FORM은 "".
   */
  doneeResidentNumber?: string;
  /**
   * §57① 단서 — 증여자(조부모)의 최근친 직계비속(부·모)이 이미 사망하여
   * 그 사망자의 최근친 직계비속(손자녀)이 증여받는 경우 세대생략 할증 배제.
   * donor === "grandparent" 일 때만 UI 노출·API 전송. 기타 donor이면 undefined로 strip.
   */
  isSubstituteGift: boolean;
  // Step 1
  giftItems: EstateItem[];
  stockItems: EstateItem[];
  // Step 2
  exemptionItems: ExemptionCheckedItem[];
  priorGifts: PriorGift[];
  // Step 3
  marriageExemption: string;
  birthExemption: string;
  priorUsedDeduction: string;
  /**
   * 법률 제6780호 부칙 §10 — 2002.12.31. 이전 배우자 증여에서 공제받은 금액.
   * 배우자·증여일 2003~2007일 때만 묻는다(`spouseDeductedBefore2003Required`). ""=미입력(차단) · "0"=없었음.
   */
  spouseDeductedBefore2003: string;
  /**
   * §53의2③ 수증자 통산 기공제액 — 과거 다른 증여에서 이미 공제받은 혼인·출산 공제 합계.
   * CurrencyInput 규약에 따라 string 타입. parseAmount → number | undefined 변환은 API 변환 ④에서.
   */
  priorUsedMarriageBirthDeduction: string;
  /**
   * 상증령 §46①2호 동시증여 안분 — 같은 날 *다른 동일인 그룹*으로부터 받은 증여.
   * 각 항목 = 다른 동일인 그룹의 합산 과세가액(원, CurrencyInput string) + 그 그룹의 donorRelation.
   * 같은 동일인(부·모)은 현재 신고 증여재산에 이미 합산 → 여기 넣지 않음.
   * 3-state: undefined=동시증여 없음 / []=ON 빈 / [...]=데이터.
   */
  simultaneousGifts?: Array<{ donorRelation: DonorRelation; taxableValue: string }>;
  /**
   * 🔴 G-07 B1: 신고 상태 **3-state**. 종전 `isFiledOnTime: boolean`을 승격했다.
   *
   * `on_time`만 §69 신고세액공제(3%) 대상이고, `late`·`none`은 「국세기본법」 §47의2
   * 무신고가산세 대상이다(§48②2호 감면은 `late`에만). ④가 이 하나에서 두 축을 파생한다.
   */
  filingStatus: "on_time" | "late" | "none";
  /**
   * 법정신고기한 `YYYY-MM-DD` — **§68① 단서 건에서만** 채워진다.
   *
   * 기본은 §68① 본문(증여일 말일 + 3개월)이라 `giftDate`에서 파생하면 되지만,
   * §45의3·§45의5는 「수혜법인 또는 특정법인의 법인세법 §60①에 따른 과세표준의 신고기한이
   * 속하는 달의 말일부터 3개월」이라 **증여일에서 파생되지 않는다**(3개월 어긋난다).
   * §41의3·§41의5 정산 신고기한도 「정산기준일이 속하는 달의 말일부터 3개월」이다.
   * 의제 계산기에서 이관될 때 그 값이 실려 온다.
   *
   * ⚠️ 이 값이 닿는 곳은 §48②2호 기한후신고 감면 «구간 판정»이다(`filingStatus === "late"`).
   *    비어 있으면 감면율이 0으로 떨어지므로, 단서 건에서는 ⑧이 입력을 요구한다.
   */
  statutoryDeadline?: string;
  /** 위 값의 근거 — 이관 payload가 실어 보내고, ⑧·결과뷰가 「본문이 아니다」를 아는 유일한 표지 */
  filingDeadlineBasis?: "sec68_1_proviso";
  /** 기한후신고일 `YYYY-MM-DD` — §48②2호 감면 구간 판정 (`late` 전용) */
  lateFilingDate: string;
  /** 「결정할 것을 미리 알고」 기한후신고서를 제출했는가 — §48②2호 괄호 배제 */
  priorAssessmentNotified: boolean;
  /** 과소신고 여부 — 「국세기본법」 §47의3 (`on_time` 전용) */
  isUnderReported: boolean;
  /** 신고한 과세표준 — 과소신고의 신고세액공제 신고분(상증법 §69②). 옛 이력·추가 건에는 없을 수 있다 */
  reportedTaxBase?: string;
  /** 신고서에서 뺀 기납부세액 — 앞 증여 가운데 일부만 신고서에 합산했을 때 */
  reportedPriorTaxCredit?: string;
  /** 당초 신고세액 — §47의3① 「과소신고한 납부세액」 산정에 필요 */
  originalFiledTax: string;
  /** §47의3④1호 적용제외 사유 — 빈 문자열 = 해당 없음 */
  underReportExclusion:
    | ""
    | "ownership_dispute"
    | "deduction_error"
    | "supplementary_valuation"
    | "corporate_adjustment";
  /**
   * 부정행위 유형 — 「국세기본법」 §47의2①1호(무신고 **40%**·역외거래 **60%**) ·
   * §47의3①1호 가목(과소신고 부정분). 🔴 G-07 B2.
   */
  penaltyReason: "normal" | "fraudulent" | "offshore_fraud";
  /** 부정행위로 인한 과소신고분 — §47의3①1호 **가목** base. 빈 칸이면 전액 부정 (B2) */
  fraudulentPortion: string;
  /**
   * §47의3④1호 **라목 단서** — 법인세 경정이 부정행위에 기인했는가 (B2).
   * ⚠️ `penaltyReason`(이 신고의 부정행위)과 **다른 축**이다 — 라목 단서는 법인세 쪽 사실이다.
   */
  corporateAdjustmentByFraud: boolean;
  /**
   * 납부지연가산세를 계산할 것인가 — 「국세기본법」 §47의4. 🔴 G-07 B3.
   *
   * 🔑 **신고 상태와 독립이다** — §47의4①1호는 「법정납부기한까지 납부하지 아니한」 사실만
   *    요건으로 하므로 정기·정확 신고를 했어도 납부가 늦으면 붙는다.
   */
  applyLatePaymentPenalty: boolean;
  /** 미납·과소납부세액 — §47의4①1호 base (B3) */
  unpaidTax: string;
  /**
   * 법정납부기한 `YYYY-MM-DD` — 상증법 §70①에 따라 **신고기한과 같다**.
   * ⚠️ 파생하지 않고 입력받는다 — 연부연납(§71)·납부유예(§72의2)·물납(§73) 신청분은
   *    자진납부 대상에서 빠지고 §70② 분납은 기한이 2개월 뒤다.
   */
  paymentDeadline: string;
  /** 실제 납부일 `YYYY-MM-DD` — 미입력이면 오늘까지로 본다 (B3) */
  actualPaymentDate: string;
  /** §47의4③6호 — 기한 내 신고·납부 후 평가 경정 (B3) */
  paidOnTimeThenRevalued: boolean;
  foreignTaxPaid: string;
  /** 국외 증여재산 과세표준 (§59 §21① 점유비 한도 분자, H-32). foreignTaxPaid>0 시 필수. */
  foreignGiftTaxBase: string;
  specialTreatment: "" | "startup" | "family_business";
  /** 창업자금 §30의5④ — 투자 완료 여부 (startup 선택 시 노출) */
  startupInvestmentCompleted: boolean;
  /** 창업자금 §30의5① — 10명 이상 신규 고용 여부 (한도 50억 → 100억, startup 선택 시 노출) */
  startupNewHiresAtLeast10: boolean;
  /**
   * 가업승계 §30의6① — 부모 가업 영위기간(년). 한도 분기: 10년 이상 300억 / 20년 이상 400억 / 30년 이상 600억.
   * DecimalInput 규약 string. 빈값 → 엔진 기본 10년(300억 한도). 2027.7.1. 이후 금번 증여는 특례 계산 차단. family_business 선택 시 노출.
   */
  familyBusinessYears: string;
  /**
   * 특례 연령 요건(§30의5①·§30의6①) — 수증자 만 나이(DecimalInput 규약 string). 수증자 주민등록번호로 증여일 현재
   * 만 나이를 알 수 있으면 그 값이 우선이다(`resolveSpecialTreatmentDoneeAge` — ④·⑧·⑤ 같은 fallback).
   * optional — 옛 이력의 동시증여 추가 건은 키가 없다(빈값과 같게 읽는다).
   */
  specialTreatmentDoneeAge?: string;
  /** 특례 연령 요건 — 증여자(부모) 증여일 현재 만 나이(string) */
  specialTreatmentDonorAge?: string;
  /** 2006.1.1.~2007.12.31. 창업자금 + 수증자 30세 미만 — 「혼인한 거주자」 (그 밖에는 ④가 걷어낸다) */
  specialTreatmentDoneeMarried?: boolean;
  // 분납 (Step3 끝, 상증법 §70②) — 결정세액 미영향 투영, 별지10호 (52) 분납 연동
  /** 분납 신청 여부 */
  splitPaymentEnabled: boolean;
  /** 분납 희망액 (원, 빈 문자열 허용 — 미입력 시 최대 분납액) */
  splitPaymentAmount: string;
  // 연부연납 (Step3 끝, 상증법 §71·§72) — 결정세액 미영향 투영, API 미전송(결과 화면 일정표만)
  /** 연부연납 신청 여부 (분납과 배타, §70② 단서) */
  installmentEnabled: boolean;
  /** 희망 연부연납 기간(년, 문자열) — 상한 5년 / §30의6 특례 15년 (§71②2호) */
  installmentYears: string;
  /** 연부연납 허가일(ISO, 선택) — 빈 값이면 신고기한에 허가된 것으로 본다(§71① 후단) */
  installmentPermitDate: string;
  /** 미래 회차 가산율(연 %, 문자열) */
  installmentFutureRate: string;
  /** 2020. 2. 11. 개정 가산율 적용 신청 (상증령 부칙 제30391호 제12조 단서) */
  installmentElect2020: boolean;
  /** 상증령 §69② 적용 안 함 선택 (부칙 제33278호 제9조②) */
  installmentOptOut2023: boolean;
  /**
   * §36 채무면제 — 증여자가 수증자의 증여세를 대납(代納)하는 경우.
   * true 시 gross-up 순환계산 적용. (UI 위젯은 UI senior 담당)
   */
  donorPaysGiftTax?: boolean;
  /**
   * §4의2⑥ 연대납세의무 — true 시 재차증여 아님 → gross-up 미적용.
   * donorPaysGiftTax=true 이어야 유효. (UI 위젯은 UI senior 담당)
   */
  donorHasJointLiability?: boolean;
  /**
   * §36 부분 대납 — 수증자 본인이 직접 납부하는 증여세액(원).
   * 증여자는 (총세액 − 이 금액) 부족분만 대납. 미입력/""/0 = 전액 대납(기존 동작).
   * donorPaysGiftTax=true && donorHasJointLiability!==true 일 때만 유효.
   */
  doneePaidGiftTax?: string;
  /**
   * 동시증여 추가 건 배열 (§46①2호 완전 입력 방식, Phase 2).
   * 3-state: undefined=동시증여 없음(토글 OFF) / []=토글 ON 빈 / [...]=데이터.
   * GiftSubForm = Omit<FormState, "simultaneousGiftForms"> (재귀 방지).
   * UI 시니어 담당(①②③⑤) — ④ API 변환에서 buildGiftTaxInput 재사용.
   */
  simultaneousGiftForms?: GiftSubFormState[];
}

/**
 * GiftSubFormState — 동시증여 추가 건 1개의 폼 상태.
 * FormState에서 simultaneousGiftForms 제외 (재귀 방지).
 *
 * 🔴 `donor`는 **선택적**이다(IG-103). 추가 건은 「관계 선택」 미선택 상태로 태어나야 한다 —
 * `INITIAL_FORM.donor`가 `"father"`라서 새 건이 「부」로 생성되면, 주 건의 기본값도 「부」이므로
 * 추가 버튼을 누르는 즉시 카드가 §47② 동일인 그룹 경고 상태가 되고 다음 단계가 막힌다.
 * `SimultaneousGiftCard`는 이미 미선택(`sub.donor ?? ""` · 「관계 선택」 라벨)을 전제로 짜여
 * 있었고 ⑧도 `if (!sub.donor)`로 그 상태를 차단하므로, 도달 불가였던 것은 상태 쪽이다.
 *
 * @see buildSimultaneousGiftInputs (lib/calc/gift-api.ts)
 */
export type GiftSubFormState = Omit<FormState, "simultaneousGiftForms" | "donor"> & {
  donor?: GiftDonorRelation | "";
  /** 앞선 모든 같은 관계 그룹 건의 증여자와 다른 사람인가 (undefined = 미선택) */
  isDifferentDonorFromEarlier?: boolean;
};

export const INITIAL_FORM: FormState = {
  giftDate: "",
  donorRelation: "lineal_ascendant_adult",
  donor: "father",
  isGenerationSkip: false,
  isMinorDonee: false,
  doneeResidentNumber: "",
  isSubstituteGift: false,
  giftItems: [],
  stockItems: [],
  exemptionItems: [],
  priorGifts: [],
  marriageExemption: "",
  birthExemption: "",
  priorUsedDeduction: "",
  spouseDeductedBefore2003: "",
  priorUsedMarriageBirthDeduction: "",
  filingStatus: "on_time",
  lateFilingDate: "",
  priorAssessmentNotified: false,
  isUnderReported: false,
  reportedTaxBase: "",
  reportedPriorTaxCredit: "",
  originalFiledTax: "",
  underReportExclusion: "",
  penaltyReason: "normal",
  fraudulentPortion: "",
  corporateAdjustmentByFraud: false,
  applyLatePaymentPenalty: false,
  unpaidTax: "",
  paymentDeadline: "",
  actualPaymentDate: "",
  paidOnTimeThenRevalued: false,
  foreignTaxPaid: "",
  foreignGiftTaxBase: "",
  specialTreatment: "",
  startupInvestmentCompleted: false,
  startupNewHiresAtLeast10: false,
  familyBusinessYears: "",
  specialTreatmentDoneeAge: "",
  specialTreatmentDonorAge: "",
  specialTreatmentDoneeMarried: false,
  splitPaymentEnabled: false,
  splitPaymentAmount: "",
  installmentEnabled: false,
  installmentYears: "5",
  installmentPermitDate: "",
  // 가산율은 고시로 바뀐다 — 정본 상수(IG-072, 하드코딩 금지)
  installmentFutureRate: (CURRENT_SURCHARGE_RATE * 100).toFixed(1),
  installmentElect2020: false,
  installmentOptOut2023: false,
  donorPaysGiftTax: false,
  donorHasJointLiability: false,
  doneePaidGiftTax: "",
  ...INITIAL_APPRAISAL_FEE_FIELDS,
  // 동시증여 다중 건 세액 계산 — 3-state: undefined=OFF, []=ON빈, [...]=ON데이터
  simultaneousGiftForms: undefined,
};

export const STEPS = ["증여 정보", "증여재산", "비과세·합산", "공제·세액공제"];

// ============================================================
// 관계 레이블
// ============================================================

export const RELATION_LABELS: Record<DonorRelation, string> = {
  spouse: "배우자",
  lineal_ascendant_adult: "직계존속 — 성인 수증자",
  lineal_ascendant_minor: "직계존속 — 미성년 수증자",
  lineal_descendant: "직계비속",
  other_relative: "기타 친족",
  none: "비친족 — 증여재산공제 없음",
};

// Phase A: 증여자 관계 (8 enum / 7 그룹) — UI 셀렉트 옵션
export const DONOR_LABELS: Record<GiftDonorRelation, string> = {
  father: "부",
  mother: "모",
  grandparent: "조부모",
  spouse: "배우자",
  lineal_descendant: "직계비속",
  sibling: "형제자매",
  other_relative: "기타친족",
  other: "기타",
};

export const DONOR_OPTIONS: GiftDonorRelation[] = [
  "father",
  "mother",
  "grandparent",
  "spouse",
  "lineal_descendant",
  "sibling",
  "other_relative",
  "other",
];

// G-M3: donor → donorRelation 자동 도출. 사전증여(GiftRowEditor) prefill 공용을 위해
// lib 단일 출처로 이동(순환 import 회피). 상단 import로 내부 사용 + 하위호환 재노출.
export { deriveDonorRelation };

// API 에러 상세화 — 800줄 정책 준수를 위해 분리 (gift/gift-api-error-format.ts)
export { formatGiftApiError } from "@/components/calc/gift/gift-api-error-format";

// ============================================================
// 단계별 유효성 검사 (gift-tax-form-validate.ts로 분리, 800줄 정책)
// ============================================================

export { validateStep } from "@/components/calc/gift-tax-form-validate";
export { earlierStepError } from "@/components/calc/gift-tax-form-validate";

/** 2004~2018 명의신탁 증여의제만의 신고 — 안내·자동추정 끄기의 판정(⑧·⑫·엔진과 같은 술어, 합친 재산 배열) */
function isNomineeForm(form: FormState): boolean {
  return isNomineeGeneralStreamFiling([...form.giftItems, ...form.stockItems], form.giftDate);
}

// ============================================================
// Step 0 — 증여 기본 정보
// ============================================================

export function Step0({
  form,
  set,
}: {
  form: FormState;
  set: (p: Partial<FormState>) => void;
}) {
  return (
    <div className="space-y-5">
      <p className="text-sm text-muted-foreground">
        증여의 기본 정보를 입력하세요.
      </p>

      <div className="space-y-1.5">
        <label className="block text-sm font-medium">
          증여일 <span className="text-destructive">*</span>
        </label>
        <DateInput
          value={form.giftDate}
          onChange={(v) => set({ giftDate: v })}
        />
        <p className="text-xs text-muted-foreground">
          신고기한(3개월) · 10년 합산 기준일
        </p>
        {/* 달력에 없는 날짜·세액 계산 하한 — ⑧·⑫와 같은 술어·문구 */}
        {(unrealGiftDateMessage(form.giftDate) || giftDateBelowTaxFloor(form.giftDate)) && (
          <div data-testid="gift-date-floor-notice">
            <ToneCard tone="rose">
              <p className="text-xs">{unrealGiftDateMessage(form.giftDate) ?? PRE_2000_GIFT_TAX_MESSAGE}</p>
            </ToneCard>
          </div>
        )}
      </div>

      {/* Phase A: 증여자 (donor) — §47 합산 그룹 + §57 적용 판정
          G-M3: donor 변경 시 donorRelation 자동 도출 (단일 진실화) */}
      <ToneCard tone="violet" sectionNum="§47" title="증여자 (동일인 합산 그룹 + §57 적용 판정)" bodyClassName="space-y-2">
        <select
          value={form.donor}
          data-testid="gift-donor-select"
          onChange={(e) => {
            const newDonor = e.target.value as GiftDonorRelation;
            // G-M3: donorRelation 자동 도출 — 혼인·출산 공제 초기화(직계존속 외)
            const newDonorRelation = deriveDonorRelation(newDonor, form.isMinorDonee);
            const isAscendant =
              newDonorRelation === "lineal_ascendant_adult" ||
              newDonorRelation === "lineal_ascendant_minor";
            set({
              donor: newDonor,
              donorRelation: newDonorRelation,
              // «같은 사람인가» 답은 종전 증여자 기준이다
              priorGifts: clearSameDonorAnswers(form.priorGifts),
              simultaneousGiftForms:
                form.simultaneousGiftForms && clearDifferentDonorFlags(form.simultaneousGiftForms, 0),
              ...(!isAscendant ? { marriageExemption: "", birthExemption: "" } : {}),
            });
          }}
          className="w-full rounded-md border border-input bg-background px-3 py-2 text-sm focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
        >
          {/* 미선택 상태는 증여의제 이관에서만 들어온다 — 고르기 전까지 ⑧이 다음 단계를 막는다 */}
          {form.donor === "" && <option value="">관계 선택</option>}
          {DONOR_OPTIONS.map((d) => (
            <option key={d} value={d}>
              {DONOR_LABELS[d]}
            </option>
          ))}
        </select>
        {isNomineeForm(form) && <NomineeDonorNotice />}
        {/* G-M2b: 세대생략 §57은 donor=grandparent이면 자동 적용됨을 안내 */}
        {form.donor === "grandparent" && (
          <p className="text-caption text-rose-700 bg-rose-50/70 rounded px-2 py-1 dark:text-rose-300 dark:bg-rose-950/40">
            조부모→손자녀 증여 — 세대생략 §57 할증 30% (또는 미성년+20억 초과 시 40%) 자동 적용됩니다.
          </p>
        )}
        {/* §57① 단서 — donor=grandparent 선택 시에만 노출 (특례 증여자 요건 판정에도 쓰인다) */}
        {form.donor === "grandparent" && (
          <GiftSubstituteGiftToggle checked={form.isSubstituteGift} onCheckedChange={(v) => set({ isSubstituteGift: v })} />
        )}
      </ToneCard>

      {/* G-M2: 수증자 미성년 — 주민번호 자동판정(증여일의 성년 연령) 우선 + 수동 토글 fallback(D-1).
          donor=grandparent 포함 직계존속 전체 노출 (§57① 40% 판정: 미성년 AND 20억 초과) */}
      {(form.donor === "father" ||
        form.donor === "mother" ||
        form.donor === "grandparent") && (
        <DoneeMinorField
          doneeResidentNumber={form.doneeResidentNumber ?? ""}
          giftDate={form.giftDate}
          isMinorDonee={form.isMinorDonee}
          onResidentNumberChange={(v) => set({ doneeResidentNumber: v })}
          onMinorToggle={(v) => {
            // G-M3: 수동 토글 시 donorRelation 재도출 (채택안 A — store set 유지)
            // 증여자 미선택이면 도출할 관계가 없다 — 되메움 없이 그대로 둔다(⑧이 차단).
            set({
              isMinorDonee: v,
              ...(form.donor ? { donorRelation: deriveDonorRelation(form.donor, v) } : {}),
            });
          }}
        />
      )}
    </div>
  );
}

// ============================================================
// Step 1 — 증여재산 평가
// ============================================================

/** 섹션 헤더 우측 "+ 추가" 버튼 — 상속세 Step1Estate의 SectionAddButton과 동형 */
function SectionAddButton({
  onClick,
  label,
  testId,
}: {
  onClick: () => void;
  label: string;
  testId?: string;
}) {
  return (
    <button
      type="button"
      onClick={onClick}
      data-testid={testId}
      className="shrink-0 rounded-md border border-indigo-300 bg-indigo-100 px-2.5 py-1 text-caption font-medium text-indigo-800 hover:bg-indigo-200 dark:border-indigo-700 dark:bg-indigo-900/40 dark:text-indigo-200"
    >
      + {label}
    </button>
  );
}

export function Step1({
  form,
  set,
}: {
  form: FormState;
  set: (p: Partial<FormState>) => void;
}) {
  // 추가 패널 열림 상태 — 헤더 "+추가" 버튼(controlled)이 토글
  const [giftAddOpen, setGiftAddOpen] = useState(false);
  const [stockAddOpen, setStockAddOpen] = useState(false);
  // 그룹별 합계 — 접힘 헤더 요약용 (상속세와 동일 valuation 로직 공유)
  const giftTotal = useMemo(
    () => sumEstateItemsValuation(form.giftItems, form.giftDate),
    [form.giftItems, form.giftDate],
  );
  const stockTotal = useMemo(
    () => sumEstateItemsValuation(form.stockItems, form.giftDate),
    [form.stockItems, form.giftDate],
  );

  return (
    <div className="space-y-6">
      <p className="text-sm text-muted-foreground">
        증여하는 재산을 모두 입력하세요. 주식은 아래 별도 섹션에 입력합니다.
      </p>

      <CollapsibleEstateGroup
        groupKey="gift"
        sectionNum={1}
        tone="sky"
        title="증여재산 목록"
        description={
          <>
            주식·지분은 아래{" "}
            <span className="text-indigo-700 dark:text-indigo-400">주식평가</span>{" "}
            섹션에 별도 입력
          </>
        }
        count={form.giftItems.length}
        totalAmount={giftTotal}
        headerAction={
          !giftAddOpen && (
            <SectionAddButton
              onClick={() => setGiftAddOpen(true)}
              label="증여재산 추가"
              testId="gift-add-header-estate"
            />
          )
        }
      >
        <PropertyValuationForm
          items={form.giftItems}
          onChange={(items) => set({ giftItems: items })}
          mode="gift"
          valuationDate={form.giftDate}
          burdenedTransferContext={{ scope: "main", doneeIsSpouse: form.donor === "spouse" }}
          hideHeader
          addPanelOpen={giftAddOpen}
          onAddPanelOpenChange={setGiftAddOpen}
        />
      </CollapsibleEstateGroup>

      <CollapsibleEstateGroup
        groupKey="stock"
        sectionNum={2}
        tone="emerald"
        title="주식·지분 목록"
        description="상장주식과 비상장주식을 구분하여 입력하세요"
        count={form.stockItems.length}
        totalAmount={stockTotal}
        headerAction={
          !stockAddOpen && (
            <SectionAddButton
              onClick={() => setStockAddOpen(true)}
              label="주식·지분 추가"
              testId="gift-add-header-stock"
            />
          )
        }
      >
        <StockValuationForm
          items={form.stockItems}
          onChange={(items) => set({ stockItems: items })}
          mode="gift"
          valuationDate={form.giftDate}
          // 평가심의위 신청·통지 기한 — §68① 단서 건은 이관된 법정신고기한(리뷰 C-2)
          filingDeadline={resolveGiftFilingDueDates(form.giftDate, form.statutoryDeadline)?.filing}
          hideHeader
          addPanelOpen={stockAddOpen}
          onAddPanelOpenChange={setStockAddOpen}
        />
      </CollapsibleEstateGroup>
    </div>
  );
}

// ============================================================
// Step 2 — 비과세·사전증여
// ============================================================

export function Step2({
  form,
  set,
  activeClientId,
}: {
  form: FormState;
  set: (p: Partial<FormState>) => void;
  activeClientId: string | null;
}) {
  return (
    <div className="space-y-6">
      <ExemptionChecklist
        category="gift"
        giftDate={form.giftDate || undefined}
        value={form.exemptionItems}
        onChange={(items) => set({ exemptionItems: items })}
      />
      <div className="border-t border-gray-200 dark:border-gray-700 pt-4">
        <PriorGiftInput
          gifts={form.priorGifts}
          onChange={(gifts) => set({ priorGifts: gifts })}
          mode="gift"
          currentGiftDate={form.giftDate}
          currentDonor={form.donor || undefined}
          currentClientId={activeClientId}
          nomineeAggregation={isNomineeForm(form)}
          donee={form}
          currentGiftItems={form.giftItems}
        />
      </div>
    </div>
  );
}

// ============================================================
// Step 3 — 공제·세액공제
// ============================================================

export function Step3({
  form,
  set,
}: {
  form: FormState;
  set: (p: Partial<FormState>) => void;
}) {
  // Step4(공제·세액공제)는 칩 체크리스트로 컴팩트화 — GiftCreditChecklist로 분리(800줄 정책).
  return (
    <div className="space-y-4">
      {isNomineeForm(form) && <NomineeDeductionNotice />}
      <GiftCreditChecklist form={form} set={set} />
    </div>
  );
}
