/**
 * 사용할 수 없는 차량의 상속 비과세(「지방세법」 §9⑦) 입력 — 노출 술어·④ 변환·⑧ 검증 (⑤ 카드와 같은 술어)
 * 화면에서 숨긴 칸에 남은 값은 보내지 않는다.
 */
import type { FormState } from "@/components/calc/acquisition/shared";
import { inheritedVehicleExemptIssue } from "@/lib/tax-engine/acquisition-inherited-vehicle-exempt";
import { inheritedVehicleExemptOptions } from "@/lib/tax-engine/acquisition-inherited-vehicle-exempt";
import { judgeInheritedVehicleExempt } from "@/lib/tax-engine/acquisition-inherited-vehicle-exempt";
import { acquisitionTimingToday } from "@/lib/tax-engine/acquisition-timing";
import { overseasInheritanceBody } from "@/lib/calc/acquisition-overseas-inheritance-fields";
import type { AcquisitionTaxInput } from "@/lib/tax-engine/types/acquisition.types";

type ExemptFields = Pick<AcquisitionTaxInput, "inheritedVehicleExempt" | "vehicleDeregistrationDate">;

/** 화면에 보이는 선택지 중 고른 사유 */
export function selectedInheritedVehicleExempt(form: FormState) {
  return inheritedVehicleExemptOptions(form).find((o) => o === form.inheritedVehicleExempt);
}

export function inheritedVehicleExemptBody(form: FormState): ExemptFields {
  const reason = selectedInheritedVehicleExempt(form);
  if (!reason) return {};
  if (reason !== "scrapped_after") return { inheritedVehicleExempt: reason };
  return {
    inheritedVehicleExempt: reason,
    ...(form.vehicleDeregistrationDate ? { vehicleDeregistrationDate: form.vehicleDeregistrationDate } : {}),
  };
}

const engineInput = (form: FormState) => ({
  propertyType: form.propertyType as AcquisitionTaxInput["propertyType"],
  acquisitionCause: form.acquisitionCause as AcquisitionTaxInput["acquisitionCause"],
  nonRealtyKind: form.nonRealtyKind as AcquisitionTaxInput["nonRealtyKind"],
  balancePaymentDate: form.balancePaymentDate || undefined,
  ...inheritedVehicleExemptBody(form),
  ...overseasInheritanceBody(form),
});

/** 지금 입력으로 비과세인가 — 시가표준액을 요구하지 않고 예상 세율을 보이지 않는다. 값이 빠져 판정할 수 없으면 아니다 */
export function isInheritedVehicleExemptForm(form: FormState): boolean {
  const input = engineInput(form);
  return !inheritedVehicleExemptIssue(input) && judgeInheritedVehicleExempt(input, acquisitionTimingToday())?.isExempt === true;
}

export function validateInheritedVehicleExempt(form: FormState): string | null {
  return inheritedVehicleExemptIssue(engineInput(form));
}
