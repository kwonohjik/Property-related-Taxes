/**
 * 회원권(시설물이용권) 폼 → 파생값. ④·⑤·⑦이 같은 값을 보도록 한 곳에서 정한다.
 */
import type { StockTransferFormData } from "@/lib/stores/calc-wizard-stock-store";
import { isFacilityRight } from "@/lib/tax-engine/stock-transfer/stock-facility-right";
import { isFacilityRightShare } from "@/lib/tax-engine/stock-transfer/stock-facility-right";
import { isFacilityCarryoverCase } from "./stock-facility-right-issues";

export type FacilityCause = "purchase" | "inheritance" | "gift" | "carryover_gift";

export function isFacilityRightForm(form: Pick<StockTransferFormData, "marketType" | "otherAssetKind">): boolean {
  return isFacilityRight(form);
}

/** 화면에서 고른 취득 원인 — 증여는 하나로 묻고, 이월과세 여부는 관계·날짜로 정한다 */
export function facilitySelectedCause(form: StockTransferFormData): "purchase" | "inheritance" | "gift" {
  const c = form.acquisitionCause;
  if (c === "inheritance") return "inheritance";
  return c === "gift" || c === "carryover_gift" ? "gift" : "purchase";
}

/** 엔진에 보내는 취득 원인 */
export function facilityCause(form: StockTransferFormData): FacilityCause {
  const selected = facilitySelectedCause(form);
  if (selected !== "gift") return selected;
  return isFacilityCarryoverCase({
    donorRelation: form.donorRelation,
    donorDeceased: form.donorDeceased,
    giftDate: form.acquisitionDate,
    transferDate: form.transferDate,
  })
    ? "carryover_gift"
    : "gift";
}

/** 추계 방식을 고를 수 없는 경우(상속·증여는 평가액, 주주회원권은 실지거래가액)는 실지거래가액이다 */
export function facilityAcquisitionMode(form: StockTransferFormData): StockTransferFormData["acquisitionMode"] {
  if (isFacilityRightShare(form) || facilitySelectedCause(form) !== "purchase") return "actual";
  return form.acquisitionMode || "actual";
}

/** 증여자 취득가액 산정 방식 */
export function facilityDonorMethod(form: StockTransferFormData): StockTransferFormData["donorAcquisitionMethod"] {
  return isFacilityRightShare(form) ? "actual" : form.donorAcquisitionMethod || "actual";
}
