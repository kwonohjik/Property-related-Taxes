/**
 * 증여세 특례(조특법 §30의5 창업자금 · §30의6 가업승계) 요건 사실 — 폼 → 엔진 creditInput (단일 소스)
 *
 * ④ buildGiftTaxInput·⑧(가업자산상당액 총자산 차단·연부연납 §71②2호 15년 상한)이 같은 변환을 쓴다(3중 패턴).
 * 수증자 만 나이는 수증자 주민등록번호로 증여일 현재 나이를 알 수 있으면 그 값, 없으면 직접 입력한 숫자.
 * 동시증여 추가 건은 호출부가 증여일을 첫 번째 건의 것으로 바꿔 넘긴다(④·⑧ 같은 규약).
 */
import { parseDecimal } from "@/lib/calc/number-parse";
import { residentAgeAt } from "@/lib/calc/gift-donee-minor";
import { specialTreatmentMarriedQuestionApplies } from "@/lib/tax-engine/special-treatment-eras";
import type { SpecialTreatmentRequirementFacts } from "@/lib/tax-engine/gift-special-stream";
import type { SpecialTreatmentDonorFacts } from "@/lib/tax-engine/gift-special-donor-gate";
import { specialTreatmentDonorIssue } from "@/lib/tax-engine/gift-special-donor-gate";
import type { GiftDonorRelation } from "@/lib/tax-engine/types/inheritance-gift.types";
import { specialExclusionPriorsUnion } from "@/lib/tax-engine/gift-special-exclusion-gate";
import { specialTreatmentExclusionIssue } from "@/lib/tax-engine/gift-special-exclusion-gate";
import type { SpecialExclusionPrior } from "@/lib/tax-engine/gift-special-exclusion-gate";

interface SpecialTreatmentFormSlice {
  giftDate: string;
  doneeResidentNumber?: string;
  specialTreatment: "" | "startup" | "family_business";
  startupInvestmentCompleted?: boolean;
  familyBusinessYears?: string;
  specialTreatmentDoneeAge?: string;
  specialTreatmentDonorAge?: string;
  specialTreatmentDoneeMarried?: boolean;
}

/** 빈칸은 undefined(미입력) — 만 나이는 정수만 받는다(소수는 ⑫ int가 막으므로 그대로 넘긴다) */
function parseAge(text: string | undefined): number | undefined {
  return (text ?? "").trim() === "" ? undefined : parseDecimal(text);
}

/** 수증자 만 나이 — 주민번호(증여일 기준) 우선, 판정 불가면 직접 입력값 */
export function resolveSpecialTreatmentDoneeAge(
  form: Pick<SpecialTreatmentFormSlice, "giftDate" | "doneeResidentNumber" | "specialTreatmentDoneeAge">,
): number | undefined {
  return residentAgeAt(form.doneeResidentNumber, form.giftDate) ?? parseAge(form.specialTreatmentDoneeAge);
}

/**
 * 특례 요건 사실 — 특례를 고르지 않았으면 모두 undefined. 고른 특례에 쓰지 않는 칸은 걷어낸다
 * (창업자금 투자 완료는 창업자금만, 영위기간은 가업승계만, 혼인은 2008.1.1. 전 창업자금 + 30세 미만·나이 미상만).
 */
export function buildSpecialTreatmentFacts(form: SpecialTreatmentFormSlice): SpecialTreatmentRequirementFacts {
  const type = form.specialTreatment || undefined;
  if (!type) return { specialTreatment: undefined };
  const doneeAge = resolveSpecialTreatmentDoneeAge(form);
  return {
    specialTreatment: type,
    // G-M7: startupInvestmentCompleted — startup 선택 시에만 전달
    startupInvestmentCompleted: type === "startup" ? form.startupInvestmentCompleted : undefined,
    // §30의6① 가업 영위기간 — family_business 선택 + 입력 시에만 전달.
    // 빈값 → undefined → 엔진 기본 10년(300억 한도, 2027.7.1. 이후 증여분은 특례 없음). 10 미만 명시 입력(0 포함)은 그대로 전달 → 엔진이 특례 불가 판정(일반 스트림 폴백)
    familyBusinessYears:
      type === "family_business" && (form.familyBusinessYears ?? "") !== ""
        ? parseDecimal(form.familyBusinessYears)
        : undefined,
    specialTreatmentDoneeAge: doneeAge,
    specialTreatmentDonorAge: parseAge(form.specialTreatmentDonorAge),
    specialTreatmentDoneeMarried:
      form.giftDate && specialTreatmentMarriedQuestionApplies(type, form.giftDate, doneeAge)
        ? form.specialTreatmentDoneeMarried === true
        : undefined,
  };
}

/**
 * 특례 증여자 요건 사실(조특법 §30의5①·§30의6①) — ④ buildGiftTaxInput이 보내는 donor·isSubstituteGift와 같은 값.
 * §57① 단서는 조부모일 때만 읽는다(④는 그 밖이면 걷어낸다 — 3중 패턴). 증여자 미선택("")이면 null —
 * 엔진에 도달하지 않는 입력이라 다른 ⑧ 검사가 먼저 막는다(호출부는 특례 미적격으로 본다).
 */
export function buildSpecialTreatmentDonorFacts(form: {
  donor?: GiftDonorRelation | "";
  isSubstituteGift?: boolean;
}): SpecialTreatmentDonorFacts | null {
  if (!form.donor) return null;
  return { donor: form.donor, isSubstituteGift: form.donor === "grandparent" ? form.isSubstituteGift === true : undefined };
}

/** ⑤ 특례 선택 아래 amber 안내 — 엔진 경고와 같은 문구(값은 바꾸지 않는다). 충족·특례 미선택·증여자 미선택이면 null */
export function specialTreatmentDonorNotice(form: {
  specialTreatment: "" | "startup" | "family_business";
  giftDate: string;
  donor?: GiftDonorRelation | "";
  isSubstituteGift?: boolean;
}): string | null {
  const donor = buildSpecialTreatmentDonorFacts(form);
  if (!form.specialTreatment || !donor) return null;
  return specialTreatmentDonorIssue(form.specialTreatment, donor.donor, donor.isSubstituteGift, form.giftDate)?.warning ?? null;
}

/**
 * §30의5⑭·§30의6⑦ 중복 적용 배제 판정용 사전증여 — 주 건과 동시증여 추가 건 목록의 특례 행 합집합(엔진 gift-simultaneous.ts가
 * ④ 입력으로 만드는 것과 같은 값). ⑤·⑧이 주 건·추가 건 어느 쪽을 판정하든 같은 목록을 쓴다(사용자 결정 2026-12-10).
 */
export function giftFormSpecialExclusionPriors(form: {
  priorGifts: ReadonlyArray<SpecialExclusionPrior>;
  simultaneousGiftForms?: ReadonlyArray<{ priorGifts: ReadonlyArray<SpecialExclusionPrior> }>;
}): SpecialExclusionPrior[] {
  return specialExclusionPriorsUnion([form.priorGifts, ...(form.simultaneousGiftForms ?? []).map((s) => s.priorGifts)]);
}

/**
 * ⑤ 본 증여 특례 선택 아래 amber 안내 — §30의5⑭·§30의6⑦ 다른 유형 특례 기록이 있어 이 특례가 서지 않으면 엔진 경고와 같은 판정·문구
 * (`specialTreatmentExclusionIssue` — 막지 않고 일반 증여세로 계산). 특례 미선택·배제 없음이면 null.
 * @param exclusionPriors `giftFormSpecialExclusionPriors(주 건 form)` — 동시증여 추가 건도 같은 합집합
 */
export function specialTreatmentExclusionNotice(
  form: { specialTreatment: "" | "startup" | "family_business"; giftDate: string },
  exclusionPriors: ReadonlyArray<SpecialExclusionPrior>,
): string | null {
  if (!form.specialTreatment) return null;
  const issue = specialTreatmentExclusionIssue(form.specialTreatment, exclusionPriors, form.giftDate);
  return issue ? `이미 다른 특례를 받은 수증자 — 이 특례는 적용되지 않아 일반 증여세로 계산합니다. ${issue.warning}` : null;
}
