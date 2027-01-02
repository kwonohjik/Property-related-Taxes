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
import { determineAcquisitionTiming } from "@/lib/tax-engine/acquisition-timing";
import { isVehicleOrMachinery } from "@/lib/tax-engine/acquisition-vehicle-tax-base";
import { isVehiclePriceException } from "@/lib/tax-engine/acquisition-vehicle-tax-base";
import { vehicleTaxBaseIssue } from "@/lib/tax-engine/acquisition-vehicle-tax-base";
import { isHousingShareBasisInForce } from "@/lib/tax-engine/acquisition-housing-rate-era";
import { isHouseLandBuildingOwnerInForce } from "@/lib/tax-engine/acquisition-house-land-rate";
import { wholeHouseShare } from "@/lib/tax-engine/acquisition-reduction-whole-value";
import type { WholeHouseShare } from "@/lib/tax-engine/acquisition-reduction-whole-value";
import { inheritedVehicleExemptBody } from "@/lib/calc/acquisition-inherited-vehicle-fields";
import { validateInheritedVehicleExempt } from "@/lib/calc/acquisition-inherited-vehicle-fields";
import { overseasInheritanceBody } from "@/lib/calc/acquisition-overseas-inheritance-fields";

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

/** §20 취득일 — 잔금일·등기접수일(④를 다시 부르지 않는다: ④가 이 파일을 쓴다) */
const timingDate = (form: FormState) =>
  determineAcquisitionTiming({
    acquisitionCause: form.acquisitionCause as Parameters<typeof determineAcquisitionTiming>[0]["acquisitionCause"],
    balancePaymentDate: form.balancePaymentDate || undefined,
    registrationDate: form.registrationDate || undefined,
  }).acquisitionDate;

/** 주택의 부속토지만 취득했는지 — 저가 거래를 판정하는 유상취득이고 취득일(잔금일·등기일 중 빠른 날)이 환산 시행 이후일 때만 */
export function houseLandOnlyVisible(form: FormState): boolean {
  if (!["housing", "land"].includes(form.propertyType) || !isOnerousCause(form.acquisitionCause) || isInstallment(form)) return false;
  if (!isFamilySale(form) && !form.isRelatedParty) return false;
  return convertsToWhole(timingDate(form));
}

/**
 * 부속토지만 유상취득 — 세율 구간을 전체 주택 가액으로 판정한다(§11①8호 후단 산식 · 2015.7.24.~).
 * 부담부증여는 채무분이 유상이다. 연부도 포함한다.
 */
export function houseLandRateVisible(form: FormState): boolean {
  if (form.propertyType !== "housing" || !(isOnerousCause(form.acquisitionCause) || form.acquisitionCause === "burdened_gift")) return false;
  return isHousingShareBasisInForce(timingDate(form));
}

/** 건물 소유자 예외(§11④ · 2016.1.1.~)를 물을 수 있는가 */
export function houseLandBuildingOwnerVisible(form: FormState): boolean {
  return houseLandRateVisible(form) && isHouseLandBuildingOwnerInForce(timingDate(form));
}

/** 부속토지만 선택이 화면에 있고 켜져 있는가 — ④⑧·사이드바 공용 */
export function houseLandOnlySelected(form: FormState): boolean {
  return form.isHouseLandOnly && (houseLandOnlyVisible(form) || giftHouseLandVisible(form) || houseLandRateVisible(form));
}

/** 감면 가액 요건에 넘기는 값 — 부속토지만이면 두 시가표준액, 아니면 지분율 */
export function formWholeHouseShare(form: FormState): WholeHouseShare {
  return wholeHouseShare({
    propertyType: form.propertyType,
    isHouseLandOnly: houseLandOnlySelected(form),
    standardValue: parseAmount(form.standardValue),
    wholeHouseStandardValue: parseAmount(form.wholeHouseStandardValue),
    acquisitionOwnershipShare: parseFloat(form.acquisitionOwnershipShare),
  });
}

/** 증여 중과의 3억 판정(영 §28의6①)에 부속토지만인지 — 주택의 증여·기부·부담부증여·배우자·직계 매매 */
export function giftHouseLandVisible(form: FormState): boolean {
  if (form.propertyType !== "housing" || isInstallment(form)) return false;
  return isGiftLikeCause(form.acquisitionCause) || isFamilySale(form);
}

/** 「토지 (주택 외)」를 고른 유상·무상취득 — 주택의 부속토지면 「주택」을 골라야 한다는 안내(§11①8호·§13의2① 괄호) */
export function landHouseNoticeVisible(form: FormState): boolean {
  return form.propertyType === "land" && (isGiftLikeCause(form.acquisitionCause) || isOnerousCause(form.acquisitionCause));
}

/** ④ body — 보이는 칸의 값만. 전체 주택 시가표준액은 기존 칸(wholeHouseStandardValue)을 함께 쓴다 */
export function taxBaseBody(form: FormState): Record<string, unknown> {
  const body: Record<string, unknown> = { ...inheritedVehicleExemptBody(form), ...overseasInheritanceBody(form) };
  if (vehiclePriceExceptionVisible(form) && isVehiclePriceException(form.vehiclePriceException)) {
    body.vehiclePriceException = form.vehiclePriceException;
  }
  if (houseLandOnlySelected(form)) {
    body.isHouseLandOnly = true;
    if (form.isHouseLandBuildingOwner && houseLandBuildingOwnerVisible(form)) body.isHouseLandBuildingOwner = true;
  }
  return body;
}

/** ⑧ — ⑫와 같은 술어 */
export function validateTaxBaseFields(form: FormState): string | null {
  return (
    validateInheritedVehicleExempt(form) ??
    vehicleTaxBaseIssue({ propertyType: form.propertyType, acquisitionCause: form.acquisitionCause, standardValue: parseAmount(form.standardValue) })
  );
}
