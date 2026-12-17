/**
 * 겸용주택 상가 부수토지 판정(「지방세법 시행령」 §101①2호·②) — 폼 → 엔진 판정 입력 변환 단일 소스.
 *
 * ⑤(`MixedUseCommercialSiteInputs` 노출)·④(`buildMixedUsePayload` 전송)·⑧(`validateMixedUseAreas`)가 **같은 변환**을 쓴다(`mixed-building-unit-facts.ts`와 같은 모양).
 * 판정 자체는 엔진 leaf(`mixed-use-commercial-site-required.ts`)다 — ⑫·엔진 가드도 같은 함수를 부른다.
 */
import {
  allocatedCommercialBaseArea,
  isMixedCommercialBaseAreaRequired,
  isMixedCommercialStdPriceRequired,
  isMixedCommercialZoneRequired,
  judgeMixedCommercialStdPrice,
  mixedCommercialSiteJudged,
  mixedCommercialStdPriceMatters,
} from "@/lib/tax-engine/mixed-use-commercial-site-required";
import { areaTimes, judgeAreaLimit } from "@/lib/tax-engine/area-limit";
import { getZoneAreaMultiplier } from "@/lib/tax-engine/local-tax-zone-multiplier";
import { computeDerivedAreas } from "@/lib/tax-engine/mixed-use-derived-areas";
import { mixedBuildingUnitMatters } from "@/lib/tax-engine/mixed-use-building-unit-required";
import { toOptionalDate } from "@/lib/api/date-coerce";
import { parseAmount } from "@/lib/calc/number-parse";
import { mixedMetroSourceOfAsset } from "./mixed-building-unit-facts";
import type { AssetForm } from "@/lib/stores/calc-wizard-asset";

/**
 * 엔진이 받게 될 입력 — «건물의 구분»은 칸이 보일 때만 ④가 싣는다(`mixedBuildingUnitPayload`). 숨겨진 칸에 남은 `gu`는 전송되지 않아 엔진에서는 미제공이므로,
 * 상가 판정 술어도 **보이는 구분만** 읽는다(안 그러면 ④가 «1구라 판정 안 함»이라 바닥면적을 안 싣는데 엔진은 판정 경로로 읽어 막는다 — ④ ↔ 엔진 불일치).
 */
function siteSourceOfAsset(asset: AssetForm, transferDate: string | undefined) {
  const src = mixedMetroSourceOfAsset(asset);
  const visibleUnit = mixedBuildingUnitMatters(src, toOptionalDate(transferDate)) ? src.buildingUnit : undefined;
  const { buildingUnit: _hidden, ...rest } = src;
  void _hidden;
  return { ...rest, ...(visibleUnit !== undefined ? { buildingUnit: visibleUnit } : {}) };
}

/** ⑤ 칸 노출 · ④ 키 전송 — 이 경로에서 상가 부수토지를 건축물 부속토지로 판정하는가(선택 여부와 무관). */
export function mixedCommercialSiteJudgedOfAsset(asset: AssetForm, transferDate: string | undefined): boolean {
  return asset.isMixedUseHouse === true && mixedCommercialSiteJudged(siteSourceOfAsset(asset, transferDate));
}

/** ⑧ — 판정에 바닥면적이 필요한데 입력하지 않았다(허가·사용승인 미이행이면 묻지 않는다). */
export function mixedCommercialBaseRequiredOfAsset(asset: AssetForm, transferDate: string | undefined): boolean {
  return isMixedCommercialBaseAreaRequired(siteSourceOfAsset(asset, transferDate));
}

/** ⑤ 칸 노출 · ④ 키 전송 — 상가 건물 시가표준액(§101①2호 나목)이 판정을 가를 수 있는가(상가 부수토지 > 상가 몫 바닥면적). */
export function mixedCommercialStdPriceMattersOfAsset(asset: AssetForm, transferDate: string | undefined): boolean {
  return asset.isMixedUseHouse === true && mixedCommercialStdPriceMatters(siteSourceOfAsset(asset, transferDate));
}

/** ⑧ — 판정에 상가 건물 시가표준액이 필요한데 입력하지 않았다. */
export function mixedCommercialStdRequiredOfAsset(asset: AssetForm, transferDate: string | undefined): boolean {
  return isMixedCommercialStdPriceRequired(siteSourceOfAsset(asset, transferDate));
}

/** ⑧ — 바닥면적이 있고 최소 배율(3배)로도 한도를 넘을 수 있는데 용도지역이 §101② 표에 없다. */
export function mixedCommercialZoneRequiredOfAsset(asset: AssetForm, transferDate: string | undefined): boolean {
  return isMixedCommercialZoneRequired(siteSourceOfAsset(asset, transferDate));
}

/**
 * ④ — 칸이 보이는 조건(`mixedCommercialSiteJudgedOfAsset`)과 같을 때만 키를 싣는다. 숨겨진 칸에 남은 이전 값이 몰래 전송되지 않게 한다(stale 방지).
 * 허가·사용승인 미이행이 켜져 있으면 그것만 싣는다(바닥면적은 엔진이 읽지 않는다). 미입력은 키를 싣지 않는다 — 필수면 ⑧·⑫가 먼저 막는다.
 */
export function mixedCommercialSitePayload(
  asset: AssetForm,
  transferDate: string | undefined,
): { commercialBuildingBaseArea?: number; commercialUnapprovedBuilding?: boolean; commercialBuildingLocalStdPrice?: number } {
  if (!mixedCommercialSiteJudgedOfAsset(asset, transferDate)) return {};
  if (asset.mixedCommercialUnapproved === true) return { commercialUnapprovedBuilding: true };
  const base = parseFloat(asset.mixedCommercialBaseArea ?? "");
  if (!(base > 0)) return {};
  // §101①2호 나목 — 칸이 보일 때(`mixedCommercialStdPriceMattersOfAsset`)만 싣는다. 지분과 무관한 물건 전체 값(비교 상대인 개별공시지가·면적도 100% 값).
  const std = parseAmount(asset.mixedCommercialLocalStdPrice ?? "");
  return {
    commercialBuildingBaseArea: base,
    ...(std > 0 && mixedCommercialStdPriceMattersOfAsset(asset, transferDate) ? { commercialBuildingLocalStdPrice: std } : {}),
  };
}

/**
 * ⑤ 미리보기 — 상가 몫 바닥면적(건물 전체 × 비주거 연면적비) · 적용 배율 · 인정 기준면적 · 초과. 엔진(`resolveMixedCommercialSite`)과 같은 식·같은 면적 유틸이다.
 * 용도지역이 §101② 표에 없으면 배율 이하는 `undefined`(미리보기를 그리지 않는다).
 */
export function mixedCommercialSitePreviewOfAsset(asset: AssetForm):
  | {
      allocatedBaseArea: number; landArea: number; multiplier?: number; allowedLandArea?: number; excessArea?: number; excessRatioPercent?: number;
      /** §101①2호 나목 — 상가 건물 시가표준액을 입력했을 때만. `below`면 배율 1(용도지역 없이 미리보기를 그린다). */
      stdPriceTest?: { buildingStdPrice: number; landStdPrice: number; below: boolean };
    }
  | undefined {
  const base = parseFloat(asset.mixedCommercialBaseArea ?? "");
  if (!(base > 0) || asset.mixedCommercialUnapproved === true) return undefined;
  const src = mixedMetroSourceOfAsset(asset);
  const allocatedBaseArea = allocatedCommercialBaseArea(src, base);
  const landArea = computeDerivedAreas({
    residentialFloorArea: src.residentialFloorArea,
    nonResidentialFloorArea: src.nonResidentialFloorArea,
    buildingFootprintArea: src.buildingFootprintArea,
    totalLandArea: src.totalLandArea,
    ...(src.residentialLandAreaOverride !== undefined ? { residentialLandAreaOverride: src.residentialLandAreaOverride } : {}),
    ...(src.commercialLandAreaOverride !== undefined ? { commercialLandAreaOverride: src.commercialLandAreaOverride } : {}),
    ...(src.residentialFootprintOverride !== undefined ? { residentialFootprintOverride: src.residentialFootprintOverride } : {}),
  }).commercialLandArea;
  // 엔진(`resolveMixedCommercialSite`)과 같은 판정 — 나목 미달이면 배율 1(용도지역을 읽지 않는다)
  // ④와 같은 조건 — 상가 부수토지가 상가 몫 바닥면적 이하이면 칸이 숨고 값도 전송되지 않는다(남은 이전 값으로 배율을 1로 그리지 않는다).
  const stdPriceTest = landArea > allocatedBaseArea ? judgeMixedCommercialStdPrice(src, landArea) : undefined;
  const test = stdPriceTest ? { stdPriceTest } : {};
  const zone = stdPriceTest?.below ? { multiplier: 1 } : (asset.mixedZoneType ?? "").trim() ? getZoneAreaMultiplier(asset.mixedZoneType) : undefined;
  if (!zone) return { allocatedBaseArea, landArea, ...test };
  const allowedLandArea = areaTimes(allocatedBaseArea, zone.multiplier);
  const { excess } = judgeAreaLimit(landArea, allowedLandArea);
  return { allocatedBaseArea, landArea, multiplier: zone.multiplier, allowedLandArea, excessArea: excess, excessRatioPercent: landArea > 0 ? (excess / landArea) * 100 : 0, ...test };
}
