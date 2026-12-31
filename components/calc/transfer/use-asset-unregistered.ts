import { useCalcWizardStore } from "@/lib/stores/calc-wizard-store";
import type { AssetForm } from "@/lib/stores/calc-wizard-store";

/**
 * 이 자산의 §104③ 미등기 여부 — 개산공제 미리보기 율(0.3%)용.
 * 첫 자산은 폼-전역 값, 나머지는 자산 값(④와 같은 층위). 일반건물은 토지·건물을 따로 고른다.
 */
export function useAssetUnregistered(asset: AssetForm, part: "land" | "building" = "land"): boolean {
  const primaryId = useCalcWizardStore((s) => s.formData.assets[0]?.assetId);
  const formLevel = useCalcWizardStore((s) => s.formData.isUnregistered);
  if (asset.assetKind === "general_building") {
    return part === "building" ? asset.gbBuildingUnregistered : asset.gbLandUnregistered;
  }
  return asset.assetId === primaryId ? formLevel : asset.isUnregistered;
}
