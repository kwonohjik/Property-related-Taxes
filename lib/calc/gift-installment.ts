/**
 * 증여세 연부연납 입력 헬퍼 (상증법 §71·§72) — 입력 칸(⑤)·검증(⑧)이 같은 기한·상한을 쓰게 한다.
 *
 * 연부연납은 결정세액에 영향을 주지 않는 납부 계획 투영이라 API로 보내지 않는다.
 * 결과 화면이 이 값으로 calcInstallmentSchedule(taxKind "gift")을 부른다.
 */
import { giftMaxYears } from "@/lib/tax-engine/credits/installment-payment";
import { isRealIsoDate, localTodayAsUtc, parseISO } from "@/lib/tax-engine/utc-date";
import { resolveGiftFilingDueDates } from "./inheritance-gift-filing-deadline";
import { isSplitPaymentBeforeEnactment } from "./inheritance-gift-filing-deadline";
import { buildSpecialTreatmentFacts } from "./gift-special-treatment-facts";
import { buildSpecialTreatmentDonorFacts } from "./gift-special-treatment-facts";
import type { GiftDonorRelation } from "@/lib/tax-engine/types/inheritance-gift.types";
import { isSpecialTreatmentEligible } from "@/lib/tax-engine/gift-special-stream";
import type { SpecialExclusionPrior } from "@/lib/tax-engine/gift-special-exclusion-gate";

export interface GiftInstallmentSlice {
  giftDate: string;
  /** §68① 단서(§45의3·§45의5) 법정신고기한 — 있으면 증여일 대신 이 기한 */
  statutoryDeadline?: string;
  /** 기한 후 신고("late")면 분납이 없다 */
  filingStatus?: string;
  specialTreatment: string;
  /** §71②2호가 15년은 특례 「적격」일 때만 — 요건 사실(④와 같은 변환 `buildSpecialTreatmentFacts`) */
  startupInvestmentCompleted?: boolean;
  familyBusinessYears?: string;
  doneeResidentNumber?: string;
  specialTreatmentDoneeAge?: string;
  specialTreatmentDonorAge?: string;
  specialTreatmentDoneeMarried?: boolean;
  /** §30의6① 증여자 요건(부모 · 부·모가 사망한 경우 그 부모) — ④와 같은 변환 `buildSpecialTreatmentDonorFacts` */
  donor: GiftDonorRelation | "";
  isSubstituteGift?: boolean;
  installmentEnabled: boolean;
  installmentYears: string;
  installmentPermitDate: string;
  installmentFutureRate: string;
  splitPaymentEnabled: boolean;
}

/** 연부연납 신청일로 보는 신고기한(YYYY-MM-DD). 증여일 미입력이면 빈 문자열 */
export function giftInstallmentFilingDeadline(slice: Pick<GiftInstallmentSlice, "giftDate" | "statutoryDeadline">): string {
  return resolveGiftFilingDueDates(slice.giftDate, slice.statutoryDeadline)?.filing ?? "";
}

type SpecialSlice = Pick<
  GiftInstallmentSlice,
  | "giftDate"
  | "specialTreatment"
  | "startupInvestmentCompleted"
  | "familyBusinessYears"
  | "doneeResidentNumber"
  | "specialTreatmentDoneeAge"
  | "specialTreatmentDonorAge"
  | "specialTreatmentDoneeMarried"
  | "donor"
  | "isSubstituteGift"
>;

/**
 * §71②2호가 「§30의6에 따른 과세특례를 적용받은 증여재산」인가 — 가업승계 선택 + 엔진과 같은 적격 판정(증여자·중복 적용 배제·
 * 연령·영위 10년). 미적격이면 엔진이 일반 증여세로 계산하므로 15년이 아니다(결과 카드는 엔진 echo `specialTreatmentEligible`).
 * `exclusionPriors`는 §30의6⑦ 판정용 — 동시증여 합집합(`giftFormSpecialExclusionPriors`, 엔진과 같은 값).
 */
export function giftInstallmentFamilyBusinessSpecial(
  slice: SpecialSlice,
  exclusionPriors: ReadonlyArray<SpecialExclusionPrior>,
): boolean {
  if (slice.specialTreatment !== "family_business" || !slice.giftDate) return false;
  const donor = buildSpecialTreatmentDonorFacts(slice);
  if (!donor) return false;
  return isSpecialTreatmentEligible(
    buildSpecialTreatmentFacts({ ...slice, specialTreatment: "family_business" }),
    slice.giftDate,
    donor,
    exclusionPriors,
  );
}

/**
 * 희망 기간 상한 — §71②2호 (§30의6 특례 적격 + 2024.1.1. 이후 신고기한 내 신청 15년, 그 밖 5년).
 * 국세기본법 §5① 연장은 `giftMaxYears`가 반영한다(결과 카드·엔진과 같은 판정).
 */
export function giftInstallmentMaxYearsFor(
  slice: Pick<GiftInstallmentSlice, "statutoryDeadline"> &
    Partial<Pick<GiftInstallmentSlice, "installmentPermitDate">> &
    SpecialSlice,
  exclusionPriors: ReadonlyArray<SpecialExclusionPrior>,
): number {
  const filing = giftInstallmentFilingDeadline(slice);
  return giftMaxYears(
    filing ? parseISO(filing) : localTodayAsUtc(),
    giftInstallmentFamilyBusinessSpecial(slice, exclusionPriors),
    slice.installmentPermitDate && isRealIsoDate(slice.installmentPermitDate)
      ? parseISO(slice.installmentPermitDate)
      : undefined,
  );
}

/** 4단계 연부연납 입력 오류 (없으면 null) — 화면 선택지와 같은 상한 */
export function giftInstallmentError(
  slice: GiftInstallmentSlice,
  exclusionPriors: ReadonlyArray<SpecialExclusionPrior>,
): string | null {
  // 기한 후 신고는 분납이 없어 남은 분납 토글을 보지 않는다(⑤와 같은 판정)
  const splitRequested = slice.splitPaymentEnabled && slice.filingStatus !== "late";
  if (splitRequested && slice.installmentEnabled) {
    return "연부연납(§71)과 분납(§70②)은 동시에 신청할 수 없습니다. 하나만 선택하세요.";
  }
  // 분납 신설(2001.1.1.) 전 신고기한분 — 분납 카드·엔진 cashDeferred와 같은 술어
  if (splitRequested && isSplitPaymentBeforeEnactment(giftInstallmentFilingDeadline(slice))) {
    return "분납(§70②)은 2001. 1. 1. 전 신고기한분에는 제도가 없어 신청할 수 없습니다 — 분납 신청을 끄세요.";
  }
  if (!slice.installmentEnabled) return null;
  const years = parseInt(slice.installmentYears, 10);
  const maxYears = giftInstallmentMaxYearsFor(slice, exclusionPriors);
  if (!Number.isFinite(years) || years < 1 || years > maxYears) {
    return maxYears === 15
      ? "연부연납 희망 기간은 1~15년(가업승계 과세특례 증여재산, §71②2호가)으로 입력하세요."
      : "연부연납 희망 기간은 1~5년(§71②2호)으로 입력하세요.";
  }
  if (slice.installmentPermitDate) {
    if (!isRealIsoDate(slice.installmentPermitDate)) {
      return "연부연납 허가일을 올바른 날짜로 입력하세요.";
    }
    if (slice.giftDate && slice.installmentPermitDate <= slice.giftDate) {
      return "연부연납 허가일은 증여일 이후여야 합니다.";
    }
  }
  const rate = parseFloat(slice.installmentFutureRate);
  if (!Number.isFinite(rate) || rate < 0) {
    return "연부연납 미래 회차 가산율은 0 이상으로 입력하세요.";
  }
  return null;
}
