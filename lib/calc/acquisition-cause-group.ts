/**
 * 취득세 화면 — 취득 원인 묶음 · 취득일 후보 입력 여부 (leaf)
 *
 * 취득일(§20)을 정하는 날짜 칸은 원인 묶음마다 다르다(`acquisition-timing.ts`와 같은 묶음).
 * ⑧이 「취득일로 결과가 갈리는 입력(별장 폐지 등)」을 막을 때 이 판정을 쓴다.
 * (계획: docs/00-pm/acquisition-residual-values.plan.md)
 */
import type { FormState } from "@/components/calc/acquisition/shared";

const ONEROUS_CAUSES = ["purchase", "exchange", "auction", "in_kind_investment"];
const INHERITANCE_CAUSES = ["inheritance", "inheritance_farmland"];
const GIFT_LIKE_CAUSES = ["gift", "burdened_gift", "donation"];
const ORIGINAL_CAUSES = ["new_construction", "extension", "reconstruction", "reclamation"];

export const isOnerousCause = (cause: string) => ONEROUS_CAUSES.includes(cause);
export const isInheritanceCause = (cause: string) => INHERITANCE_CAUSES.includes(cause);
export const isGiftLikeCause = (cause: string) => GIFT_LIKE_CAUSES.includes(cause);
export const isOriginalCause = (cause: string) => ORIGINAL_CAUSES.includes(cause);

const filled = (v: string | undefined) => !!v && v.trim() !== "";

/**
 * 화면에 보이는 칸 중 §20 취득일을 정할 날짜가 하나라도 입력됐는가.
 * 비면 엔진은 오늘을 임시 취득일로 쓴다 — 날짜로 결과가 갈리는 입력이면 ⑧이 막아야 한다.
 */
export function hasAcquisitionDateInput(form: FormState): boolean {
  const cause = form.acquisitionCause;
  if (cause === "deemed_major_shareholder") return filled(form.deemedMajorShareholderDate);
  if (cause === "deemed_land_category") return filled(form.deemedLandChangeDate) || filled(form.deemedLandRegistrationDate);
  if (cause === "deemed_renovation") return filled(form.deemedRenovationDate) || filled(form.deemedRenovationActualUsageDate);
  if (isOnerousCause(cause)) {
    if (cause === "purchase" && form.isInstallmentAcquisition) {
      return (form.installments ?? []).some((p) => filled(p.paymentDate));
    }
    return filled(form.balancePaymentDate) || filled(form.registrationDate);
  }
  if (isInheritanceCause(cause)) return filled(form.balancePaymentDate);
  if (isGiftLikeCause(cause)) return filled(form.contractDate);
  if (isOriginalCause(cause)) return filled(form.usageApprovalDate) || filled(form.actualUsageDate);
  return false;
}
