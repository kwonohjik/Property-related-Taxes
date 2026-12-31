/** 법인 합병·분할 취득(§11⑤) — 화면 노출·④·⑧·사이드바가 같이 쓰는 폼 판정 */
import {
  isMergerDivisionAcquisition,
  isMergerRateInForce,
  mergerDivisionInputIssue,
  mergerDivisionStandardRate,
} from "@/lib/tax-engine/acquisition-merger-division";
import { isRealtyProperty } from "@/lib/tax-engine/acquisition-non-realty-rate";
import { formAcquisitionDateAnyProperty } from "@/lib/calc/acquisition-form-date";
import type { FormState } from "@/components/calc/acquisition/shared";

/** 토글 노출 — 법인의 부동산 「매매」 */
export function mergerToggleVisible(form: FormState): boolean {
  return (
    (form.acquiredBy === "corporation" || form.acquiredBy === "nonprofit") &&
    form.acquisitionCause === "purchase" &&
    isRealtyProperty(form.propertyType)
  );
}

/** 사이드바 — §11⑤ 세율이 적용되는 입력이면 그 표준세율 */
export function formMergerRate(form: FormState): number | null {
  if (!isMergerDivisionAcquisition(form) || !isMergerRateInForce(formAcquisitionDateAnyProperty(form))) return null;
  return mergerDivisionStandardRate(form.propertyType);
}

export function formMergerDivisionIssue(form: FormState): string | null {
  // 날짜는 관계있는 입력일 때만 구한다(④ 본문 조립)
  if (form.specialRateType !== "corp_merger" && !(mergerToggleVisible(form) && form.isMergerOrDivision)) return null;
  return mergerDivisionInputIssue({
    ...form,
    isMergerOrDivision: mergerToggleVisible(form) && form.isMergerOrDivision,
    acquisitionDate: formAcquisitionDateAnyProperty(form),
    isInstallment: form.isInstallmentAcquisition,
  })?.message ?? null;
}
