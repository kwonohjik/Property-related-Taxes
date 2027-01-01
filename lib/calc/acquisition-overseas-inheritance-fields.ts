/**
 * 외국 주소 피상속인·상속인 입력 — ④ 변환 (⑤ OverseasInheritanceToggles와 같은 노출 조건)
 * 상속이 아니면 폼에 남은 값은 보내지 않는다.
 */
import type { FormState } from "@/components/calc/acquisition/shared";
import type { AcquisitionTaxInput } from "@/lib/tax-engine/types/acquisition.types";

export const isInheritanceCause = (cause: string) => cause === "inheritance" || cause === "inheritance_farmland";

export function overseasInheritanceBody(form: FormState): Pick<AcquisitionTaxInput, "hasOverseasHeir" | "hasOverseasDecedent"> {
  if (!isInheritanceCause(form.acquisitionCause)) return {};
  return {
    ...(form.hasOverseasHeir ? { hasOverseasHeir: true } : {}),
    ...(form.hasOverseasDecedent ? { hasOverseasDecedent: true } : {}),
  };
}
