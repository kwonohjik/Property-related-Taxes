/**
 * 겸용주택 「건물의 구분(1동/1구)」 — 폼 → 엔진 판정 입력 변환 단일 소스 (「지방세법」 §106②).
 *
 * ⑤(`MixedUseAreaInputs` 노출)·④(`buildMixedUsePayload` 전송)·⑧(`validateMixedUseAreas`)·유예 입력 게이트(`appurtenant-excess-facts`)가 **같은 변환**을 쓴다 —
 * 빈 칸 = 자동 안분 / "0" = 적법한 0 (`mixedUseAreaInputs` three-state). 판정 자체는 엔진 leaf(`mixed-use-building-unit-required.ts`)다.
 */
import { toOptionalDate } from "@/lib/api/date-coerce";
import {
  isMixedBuildingUnitSelectionRequired,
  mixedBuildingUnitMatters,
  mixedUnitGuHasWholeExcess,
} from "@/lib/tax-engine/mixed-use-building-unit-required";
import type { MixedCommercialSiteSource } from "@/lib/tax-engine/mixed-use-commercial-site-required";
import type { AssetForm } from "@/lib/stores/calc-wizard-asset";
import { parseAmount } from "@/lib/calc/number-parse";
import { mixedTransferLandPricePerSqm } from "./mixed-use-std-fallback";

/** 겸용 폼 → 엔진 면적 판정 입력(③ three-state). */
export function mixedMetroSourceOfAsset(asset: AssetForm): MixedCommercialSiteSource {
  const num = (v: string | undefined) => parseFloat(v ?? "") || 0;
  const override = (v: string | undefined) => ((v ?? "").trim() !== "" ? parseFloat(v!) || 0 : undefined);
  const land = override(asset.mixedResidentialLandAreaOverride);
  const commercialLand = override(asset.mixedCommercialLandAreaOverride);
  const footprint = override(asset.mixedResidentialFootprintOverride);
  return {
    residentialFloorArea: num(asset.residentialFloorArea),
    nonResidentialFloorArea: num(asset.nonResidentialFloorArea),
    buildingFootprintArea: num(asset.buildingFootprintArea),
    totalLandArea: num(asset.mixedUseTotalLandArea),
    ...(land !== undefined ? { residentialLandAreaOverride: land } : {}),
    ...(commercialLand !== undefined ? { commercialLandAreaOverride: commercialLand } : {}),
    ...(footprint !== undefined ? { residentialFootprintOverride: footprint } : {}),
    ...((asset.mixedZoneType ?? "").trim() ? { zoneType: asset.mixedZoneType } : {}),
    isMetropolitanArea: asset.mixedIsMetropolitanArea,
    ...(asset.mixedBuildingUnit !== undefined ? { buildingUnit: asset.mixedBuildingUnit } : {}),
    ...(parseFloat(asset.mixedCommercialBaseArea ?? "") > 0 ? { commercialBuildingBaseArea: parseFloat(asset.mixedCommercialBaseArea) } : {}),
    ...(asset.mixedCommercialUnapproved === true ? { commercialUnapprovedBuilding: true } : {}),
    // §101①2호 나목 — 상가 건물 시가표준액(양수만) · 비교할 양도시 개별공시지가(④와 같은 PHD 폴백 — `mixedTransferLandPricePerSqm`)
    ...(parseAmount(asset.mixedCommercialLocalStdPrice ?? "") > 0 ? { commercialBuildingLocalStdPrice: parseAmount(asset.mixedCommercialLocalStdPrice) } : {}),
    transferStandardPrice: { landPricePerSqm: mixedTransferLandPricePerSqm(asset) },
  };
}

/** ⑤ 칸 노출 · ④ 키 전송 — 이 칸이 세액에 닿을 수 있는가(선택 여부와 무관). */
export function mixedBuildingUnitMattersOfAsset(asset: AssetForm, transferDate: string | undefined): boolean {
  return asset.isMixedUseHouse === true && mixedBuildingUnitMatters(mixedMetroSourceOfAsset(asset), toOptionalDate(transferDate));
}

/** ⑧ — 영향이 있는데 고르지 않았다. */
export function mixedBuildingUnitRequiredOfAsset(asset: AssetForm, transferDate: string | undefined): boolean {
  return isMixedBuildingUnitSelectionRequired(mixedMetroSourceOfAsset(asset), toOptionalDate(transferDate));
}

/** ⑧ — 1구 + 전체 토지 기준 초과가 있다(증축과 함께 쓸 수 없는 조합의 한쪽 조건). */
export function mixedUnitGuHasWholeExcessOfAsset(asset: AssetForm, transferDate: string | undefined): boolean {
  return asset.mixedBuildingUnit === "gu" && mixedUnitGuHasWholeExcess(mixedMetroSourceOfAsset(asset), toOptionalDate(transferDate));
}

/**
 * ④ — 칸이 보이는 조건(`mixedBuildingUnitMattersOfAsset`)과 같을 때만 키를 싣는다. 숨겨진 칸에 남은 이전 선택이 증축 충돌 같은 규칙을 몰래 켜지 못하게 한다(stale 방지).
 * 미선택(`undefined`)은 키를 싣지 않는다 — 필수인데 비었으면 ⑧·⑫가 먼저 막는다.
 */
export function mixedBuildingUnitPayload(asset: AssetForm, transferDate: string | undefined): { buildingUnit?: "dong" | "gu" } {
  if (asset.mixedBuildingUnit === undefined) return {};
  return mixedBuildingUnitMattersOfAsset(asset, transferDate) ? { buildingUnit: asset.mixedBuildingUnit } : {};
}
