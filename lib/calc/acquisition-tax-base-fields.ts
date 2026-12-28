/**
 * 과세표준 입력의 노출 술어·④ 변환·⑧ 검증 (⑤ 카드와 같은 술어)
 * - 차량·기계장비(「지방세법」 §10의5①·영 §18의3): 시가인정액·특수관계인 칸을 쓰지 않고, 시가표준액보다 적은 신고가액의 예외 사유를 묻는다
 * - 특수관계인 칸은 부동산(토지·건축물)에만 — 부당행위계산(영 §18의2) 대상
 * - 주택의 부속토지만 취득(영 §11의3·§18의2 괄호): 저가 거래 차액을 전체 주택으로 환산한다(2026.6.1. 이후)
 * 화면에서 숨긴 칸에 남은 값은 보내지 않는다.
 */
import type { FormState } from "@/components/calc/acquisition/shared";
import { isGiftLikeCause } from "@/lib/calc/acquisition-cause-group";
import { isOnerousCause } from "@/lib/calc/acquisition-cause-group";
import { parseAmount } from "@/lib/calc/number-parse";
import { isFamilySale } from "@/lib/tax-engine/acquisition-family-sale";
import { convertsToWhole } from "@/lib/tax-engine/acquisition-low-price";
import { isRealtyProperty } from "@/lib/tax-engine/acquisition-non-realty-rate";
import { houseLandOnlyIssue } from "@/lib/tax-engine/acquisition-low-price";
import { determineAcquisitionTiming } from "@/lib/tax-engine/acquisition-timing";
import { isVehicleOrMachinery } from "@/lib/tax-engine/acquisition-vehicle-tax-base";
import { isVehiclePriceException } from "@/lib/tax-engine/acquisition-vehicle-tax-base";
import { vehicleTaxBaseIssue } from "@/lib/tax-engine/acquisition-vehicle-tax-base";
import { inheritedVehicleExemptBody } from "@/lib/calc/acquisition-inherited-vehicle-fields";
import { validateInheritedVehicleExempt } from "@/lib/calc/acquisition-inherited-vehicle-fields";

const isInstallment = (form: FormState) => form.acquisitionCause === "purchase" && form.isInstallmentAcquisition === true;

/** 차량·기계장비 — 무상취득도 시가표준액이라 시가인정액 칸을 두지 않는다 */
export function usesMarketValueInput(form: FormState): boolean {
  if (!isVehicleOrMachinery(form.propertyType)) return true;
  return isFamilySale(form); // 배우자·직계존비속 매매의 저가 거래 판정(영 §11의3)은 시가인정액을 본다
}

/** 특수관계인 부당행위계산(영 §18의2 — 「부동산을 취득한 경우」)을 물을 수 있는가 */
export function relatedPartyVisible(form: FormState): boolean {
  return !isGiftLikeCause(form.acquisitionCause) && !isFamilySale(form) && isRealtyProperty(form.propertyType);
}

/** 시가표준액보다 적은 신고가액의 예외 사유 — 결과가 달라지는 경우(신고가액 < 시가표준액)에만 묻는다. 경매·공매는 취득 원인으로 판정 */
export function vehiclePriceExceptionVisible(form: FormState): boolean {
  if (!isVehicleOrMachinery(form.propertyType) || !isOnerousCause(form.acquisitionCause)) return false;
  if (form.acquisitionCause === "auction" || isInstallment(form)) return false;
  const price = parseAmount(form.reportedPrice);
  return price > 0 && price < parseAmount(form.standardValue);
}

/** 주택의 부속토지만 취득했는지 — 저가 거래를 판정하는 유상취득이고 취득일(잔금일·등기일 중 빠른 날)이 환산 시행 이후일 때만 */
export function houseLandOnlyVisible(form: FormState): boolean {
  if (!["housing", "land"].includes(form.propertyType) || !isOnerousCause(form.acquisitionCause) || isInstallment(form)) return false;
  if (!isFamilySale(form) && !form.isRelatedParty) return false;
  return convertsToWhole(
    determineAcquisitionTiming({
      acquisitionCause: form.acquisitionCause as Parameters<typeof determineAcquisitionTiming>[0]["acquisitionCause"],
      balancePaymentDate: form.balancePaymentDate || undefined,
      registrationDate: form.registrationDate || undefined,
    }).acquisitionDate,
  );
}

/** 증여 중과의 3억 판정(영 §28의6①)에 부속토지만인지 — 주택의 증여·기부·부담부증여·배우자·직계 매매 */
export function giftHouseLandVisible(form: FormState): boolean {
  if (form.propertyType !== "housing" || isInstallment(form)) return false;
  return isGiftLikeCause(form.acquisitionCause) || isFamilySale(form);
}

/** 「토지 (주택 외)」를 고른 무상취득 — 주택의 부속토지면 「주택」을 골라야 한다는 안내(§13의2① 괄호) */
export function giftLandNoticeVisible(form: FormState): boolean {
  return form.propertyType === "land" && isGiftLikeCause(form.acquisitionCause);
}

/** ④ body — 보이는 칸의 값만. 전체 주택 시가표준액은 기존 칸(wholeHouseStandardValue)을 함께 쓴다 */
export function taxBaseBody(form: FormState): Record<string, unknown> {
  const body: Record<string, unknown> = { ...inheritedVehicleExemptBody(form) };
  if (vehiclePriceExceptionVisible(form) && isVehiclePriceException(form.vehiclePriceException)) {
    body.vehiclePriceException = form.vehiclePriceException;
  }
  if ((houseLandOnlyVisible(form) || giftHouseLandVisible(form)) && form.isHouseLandOnly) body.isHouseLandOnly = true;
  return body;
}

/** ⑧ — ⑫와 같은 술어 */
export function validateTaxBaseFields(form: FormState): string | null {
  const standardValue = parseAmount(form.standardValue);
  return (
    validateInheritedVehicleExempt(form) ??
    vehicleTaxBaseIssue({ propertyType: form.propertyType, acquisitionCause: form.acquisitionCause, standardValue }) ??
    houseLandOnlyIssue({
      isHouseLandOnly: houseLandOnlyVisible(form) && form.isHouseLandOnly,
      standardValue,
      wholeHouseStandardValue: parseAmount(form.wholeHouseStandardValue),
    })
  );
}
