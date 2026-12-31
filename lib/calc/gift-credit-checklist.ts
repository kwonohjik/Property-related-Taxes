/**
 * gift-credit-checklist.ts — 증여세 Step4(공제·세액공제) 칩 체크리스트 메타·게이트
 *
 * 비과세 Step3(ExemptionChecklist) / 상속세 Step4(inheritance-deduction-checklist.ts)와
 * 동일한 "칩 선택 → 해당 입력만 펼침" 패턴. Step4의 긴 스크롤을 컴팩트화.
 *
 * 의존 방향: full FormState가 아닌 narrow GiftCreditFormSlice만 받는다
 * (상속세 ChecklistFormSlice 패턴 — lib→component 역참조 회피).
 *
 * C1(계획서): active 판정은 validation trigger 필드(specialTreatment·
 * priorUsedMarriageBirthDeduction·splitPaymentEnabled 등)를 모두 포함해야
 * "안 보이는 입력으로 차단" 모순이 없다 → creditItemHasValue가 이를 보장.
 */

import { isBeforeMarriageBirthEra } from "@/lib/calc/gift-deduction-era-notes";
import { isBeforeAppraisalFeeDeductionEra } from "@/lib/tax-engine/deductions/appraisal-fee-deduction";
import { parseAmount } from "@/lib/calc/number-parse";
import { deriveDonorRelation } from "@/lib/calc/prior-gift-donee-derive";
import { isMarriageBirthEligibleRelation } from "@/lib/tax-engine/deductions/gift-deductions";
import type { GiftDonorRelation } from "@/lib/tax-engine/types/inheritance-gift.types";

export type GiftCreditKey =
  | "marriageBirth"
  | "priorUsed"
  | "appraisalFee"
  | "foreignTax"
  | "specialTreatment"
  | "splitPayment"
  | "installment";

/** 공제 그룹(sky) / 세액공제·특례·납부 그룹(violet) */
export type GiftCreditGroup = "deduction" | "credit_special";

export interface GiftCreditItemMeta {
  key: GiftCreditKey;
  group: GiftCreditGroup;
  label: string;
}

export const GIFT_CREDIT_ITEMS: GiftCreditItemMeta[] = [
  { key: "marriageBirth", group: "deduction", label: "혼인·출산 공제 (§53의2)" },
  { key: "priorUsed", group: "deduction", label: "10년 내 기사용 공제" },
  { key: "appraisalFee", group: "deduction", label: "감정평가수수료 (§55①)" },
  { key: "foreignTax", group: "credit_special", label: "외국납부세액 (§59)" },
  { key: "specialTreatment", group: "credit_special", label: "조특법 과세특례 (§30의5·6)" },
  { key: "splitPayment", group: "credit_special", label: "분납 신청 (§70②)" },
  { key: "installment", group: "credit_special", label: "연부연납 신청 (§71)" },
];

/** Step4 칩 게이트에 필요한 최소 폼 슬라이스 (full FormState 미참조) */
export interface GiftCreditFormSlice {
  /** 증여자 — 혼인·출산 칩의 관계는 여기서 도출한다(④와 동일). 저장된 `donorRelation`은 읽지 않는다 */
  donor?: GiftDonorRelation | "";
  /** §53의2 시행(2024.1.1.)·§55① 감정평가수수료 차감(2004.1.1.) 전이면 그 칩을 숨긴다 — 값이 남아 있으면 유지 */
  giftDate: string;
  marriageExemption: string;
  birthExemption: string;
  priorUsedMarriageBirthDeduction: string;
  priorUsedDeduction: string;
  appraisalRealEstateFee: string;
  appraisalUnlistedFee: string;
  appraisalUnlistedMoreFees?: string[];
  appraisalTangibleFee: string;
  foreignTaxPaid: string;
  specialTreatment: string;
  splitPaymentEnabled: boolean;
  installmentEnabled: boolean;
}

const hasText = (v: string | undefined): boolean => (v ?? "").trim() !== "";

/** 직계존속 공여자 — 혼인·출산 공제 칩 노출 조건 (§53의2). 미성년 여부는 적격성에 영향 없다 */
export function isLinealAscendantDonor(slice: GiftCreditFormSlice): boolean {
  return slice.donor ? isMarriageBirthEligibleRelation(deriveDonorRelation(slice.donor, false)) : false;
}

/** 2024.1.1. 전 증여일에 혼인·출산 공제액이 남아 있는가 — 칸을 유지해 지울 수 있게 한다 */
export function hasMarriageBirthResidue(slice: GiftCreditFormSlice): boolean {
  return (
    isBeforeMarriageBirthEra(slice.giftDate) &&
    isLinealAscendantDonor(slice) &&
    parseAmount(slice.marriageExemption) + parseAmount(slice.birthExemption) > 0
  );
}

/**
 * 해당 항목에 값/선택이 있어 항상 노출되어야 하는가.
 * validation trigger 필드 포함(C1): specialTreatment·priorUsedMarriageBirthDeduction·splitPaymentEnabled·installmentEnabled.
 */
export function creditItemHasValue(
  slice: GiftCreditFormSlice,
  key: GiftCreditKey,
): boolean {
  switch (key) {
    case "marriageBirth":
      return (
        hasText(slice.marriageExemption) ||
        hasText(slice.birthExemption) ||
        hasText(slice.priorUsedMarriageBirthDeduction)
      );
    case "priorUsed":
      return hasText(slice.priorUsedDeduction);
    case "appraisalFee":
      return (
        hasText(slice.appraisalRealEstateFee) ||
        hasText(slice.appraisalUnlistedFee) ||
        (slice.appraisalUnlistedMoreFees ?? []).some(hasText) ||
        hasText(slice.appraisalTangibleFee)
      );
    case "foreignTax":
      return hasText(slice.foreignTaxPaid);
    case "specialTreatment":
      return slice.specialTreatment !== "";
    case "splitPayment":
      return slice.splitPaymentEnabled === true;
    case "installment":
      return slice.installmentEnabled === true;
  }
}

/** 칩 항목 활성(입력 블록 노출) = 수동 펼침 OR 값/선택 있음 */
export function isCreditItemActive(
  slice: GiftCreditFormSlice,
  key: GiftCreditKey,
  manuallyOpen: ReadonlySet<GiftCreditKey>,
): boolean {
  return manuallyOpen.has(key) || creditItemHasValue(slice, key);
}

/**
 * 노출할 칩 목록 — 혼인·출산은 직계존속 공여자만. 2024.1.1. 전 증여일이면 남은 공제액이 있을 때만.
 * 감정평가수수료는 2004.1.1. 전 증여일이면 입력값이 남아 있을 때만(엔진이 공제하지 않고 안내 — 지울 수 있게 유지).
 * 항목의 입력 블록은 이 목록에 있을 때만 그린다.
 */
export function visibleCreditItems(
  slice: GiftCreditFormSlice,
): GiftCreditItemMeta[] {
  const marriageBirth =
    isLinealAscendantDonor(slice) &&
    (!isBeforeMarriageBirthEra(slice.giftDate) || hasMarriageBirthResidue(slice));
  const appraisalFee =
    !isBeforeAppraisalFeeDeductionEra(slice.giftDate) || creditItemHasValue(slice, "appraisalFee");
  return GIFT_CREDIT_ITEMS.filter(
    (it) => (it.key !== "marriageBirth" || marriageBirth) && (it.key !== "appraisalFee" || appraisalFee),
  );
}
