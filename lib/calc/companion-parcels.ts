/**
 * 함께 양도 둘째 이후 자산(지분 분할의 둘째 지분 포함)의 다필지 토지 — ④ 전송 규칙.
 * 계획서: docs/00-pm/companion-multi-parcel-support.plan.md
 *
 * 첫 자산(`transfer-tax-api.ts` `parcelModeActive`)과 같은 규칙이다 — 같은 묶음은 자산 순서를 바꿔도 세액이 같아야 한다.
 */
import type { AssetForm } from "@/lib/stores/calc-wizard-asset";
import { isMultiParcelLand } from "./multi-parcel-sec163-9";
import { multiParcelIgnoresAssetSec163_9 } from "./multi-parcel-sec163-9";
import { multiParcelSec163_9Proviso1Asset } from "./multi-parcel-sec163-9";
import { buildParcelsPayload } from "./transfer-tax-api-parcels";
import { representativeParcelAcquisitionDate } from "./transfer-tax-api-parcels";

/**
 * 다필지면 필지 칸이 대신하는 자산 단위 칸을 비운다 — 토글을 켜기 전에 넣은 값이 남아 있어도 싣지 않는다(다필지가 아니면 그대로).
 * 취득일은 필지에서 정한다(A10 — 가장 이른 실효 취득일). 자산 칸의 값을 그대로 보내면 세율 구간이 틀어진다
 * (실측: 자산 칸 2025-10-01 · 필지 2015·2010 → 189,210,000 vs 156,740,000).
 */
export function parcelNormalizedAsset(asset: AssetForm): AssetForm {
  if (!isMultiParcelLand(asset)) return asset;
  return {
    ...asset,
    acquisitionDate: representativeParcelAcquisitionDate(asset.parcels),
    fixedAcquisitionPrice: "",
    useEstimatedAcquisition: false,
    isAppraisalAcquisition: false,
    isSalesCaseAcquisition: false,
    standardPriceAtAcq: "",
    directExpenses: "",
    capitalExpenditure: "",
    transferExpense: "",
  };
}

/** ⑬ `parcels` — 첫 자산과 같은 빌더·같은 인자. 다필지가 아니면 키를 싣지 않는다. */
export function companionParcelsPayload(asset: AssetForm, fractional: boolean, ratio: number) {
  if (!isMultiParcelLand(asset)) return {};
  return {
    parcels: buildParcelsPayload(asset.parcels, fractional, ratio, multiParcelSec163_9Proviso1Asset(asset), multiParcelIgnoresAssetSec163_9(asset)),
  };
}

/**
 * 주택부수토지 카드 × 다필지는 지원하지 않는다(Q-1 a) — 정착면적 배율로 이내·초과 두 항목을 나눌 때 필지 목록이 양쪽에 통째로 복제돼
 * 취득가액이 두 번 쓰인다(실측: 25,555,000이어야 하는데 7,865,000). ⑧·⑫ 공용 문구 · ⑤ 안내.
 */
export const PARCEL_APPURTENANT_UNSUPPORTED_MESSAGE =
  "주택과 함께 양도하는 주택부수토지는 여러 필지로 나눠 계산하지 않습니다 — 정착면적 배율 이내·초과분을 필지별로 나누지 못합니다. 「여러 필지를 각각 다른 시기에 취득」을 끄고, 필지마다 주택부수토지 자산을 따로 추가하세요(면적·양도가액·취득가액을 필지별로 입력).";
