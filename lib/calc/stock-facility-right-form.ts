/**
 * 회원권(시설물이용권) 폼 → 파생값. ④·⑤·⑦이 같은 값을 보도록 한 곳에서 정한다.
 */
import type { StockTransferFormData } from "@/lib/stores/calc-wizard-stock-store";
import { isFacilityRight } from "@/lib/tax-engine/stock-transfer/stock-facility-right";
import { isFacilityRightShare } from "@/lib/tax-engine/stock-transfer/stock-facility-right";
import { parseIntOrZero } from "./stock-transfer-tax-api-parse";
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

/**
 * 시장 종류에서 회원권을 고르거나(true) 다른 시장으로 바꿀 때(false) 함께 바꾸는 값.
 *
 * 매수·매도 건은 회원권에 없으므로 비운다(남기면 양도일·이력 제목이 그 건을 읽는다). 버릴 건이 있으면
 * 화면이 먼저 확인을 받는다.
 */
export function facilityMarketPatch(form: StockTransferFormData, toFacility: boolean): Partial<StockTransferFormData> {
  if (!toFacility) return { otherAssetKind: "" };
  return {
    marketType: "other_asset",
    otherAssetKind: form.otherAssetKind || "facility_right",
    acquisitionCause: facilitySelectedCause(form),
    transferPriceMode: "actual",
    transferActualInputMode: "total",
    acquisitionActualInputMode: "total",
    lotsMode: "single",
    acquisitionLots: [],
    transferLots: [],
    specificMatchings: [],
  };
}

/** ⑥ 사이드바 — 계산 전에 입력값만으로 정해지는 취득가액·필요경비(0 제외). 환산·이월과세 비교는 결과가 나온 뒤에만 */
export function facilitySummaryRows(form: StockTransferFormData): Array<{ label: string; value: number }> {
  if (facilityCause(form) === "carryover_gift") return [];
  const mode = facilityAcquisitionMode(form);
  const rows: Array<{ label: string; value: number }> = [];
  if (mode === "actual") {
    rows.push({ label: "취득가액", value: parseIntOrZero(form.acquisitionTotalPrice) });
    rows.push({ label: "필요경비", value: parseIntOrZero(form.actualExpenses) });
  } else if (mode === "sale_case") {
    rows.push({ label: "취득가액", value: parseIntOrZero(form.acquisitionMarketSamplePrice) });
  }
  return rows.filter((r) => r.value > 0);
}
