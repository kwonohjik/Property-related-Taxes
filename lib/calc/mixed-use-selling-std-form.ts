/**
 * 겸용주택 양도 주택의 **9호(1억) 판정 기준시가** — 폼 값에서 엔진과 같은 값을 만든다 (⑤ 노출 · ④ 전송 · ⑧ 필수의 단일 가액 leaf).
 *
 * 엔진은 `mixedSellingStdPrice`(주택 연면적 > 주택 외 부분이면 건물 전체, 아니면 주택분 — 집행기준 104-167의10-6 · 소령 §154③)로 이 값을 직접 만든다.
 * 질문 범위(`sellingRedevZoneFactInScope`)가 같은 가액을 봐야 칸이 «엔진이 9호를 보는 때»에만 열린다. 엔진 leaf를 그대로 불러
 * 가액 식을 복제하지 않는다 — 폼 값 해석(면적 `parseFloat` · 부수토지 override three-state · 단가 PHD 대체)만 `buildMixedUsePayload`와 같게 한다.
 * 두 해석이 갈라지지 않는지는 anchor(`mixed-use-selling-redev-zone-question`)의 클라 ↔ 엔진 일치 케이스가 지킨다.
 */
import { parseAmount } from "@/lib/calc/number-parse";
import { computeDerivedAreas } from "@/lib/tax-engine/mixed-use-derived-areas";
import { mixedSellingStdPrice, type MixedSellingStdPrice } from "@/lib/tax-engine/mixed-use-surcharge-std-price";
import type { AssetForm } from "@/lib/stores/calc-wizard-asset";

/** 빈 칸 = 미지정(undefined), 0 = 지정(three-state) — `buildMixedUsePayload`의 override 해석과 같다 */
const override = (v: string | undefined): number | undefined => ((v ?? "").trim() !== "" ? parseFloat(v as string) || 0 : undefined);

export function mixedSellingStdPriceOfForm(asset: AssetForm): MixedSellingStdPrice | undefined {
  const residentialFloorArea = parseFloat(asset.residentialFloorArea) || 0;
  const nonResidentialFloorArea = parseFloat(asset.nonResidentialFloorArea) || 0;
  const derived = computeDerivedAreas({
    residentialFloorArea,
    nonResidentialFloorArea,
    buildingFootprintArea: parseFloat(asset.buildingFootprintArea) || 0,
    totalLandArea: parseFloat(asset.mixedUseTotalLandArea) || 0,
    residentialLandAreaOverride: override(asset.mixedResidentialLandAreaOverride),
    commercialLandAreaOverride: override(asset.mixedCommercialLandAreaOverride),
    residentialFootprintOverride: override(asset.mixedResidentialFootprintOverride),
  });
  return mixedSellingStdPrice(
    {
      residentialFloorArea,
      nonResidentialFloorArea,
      transferStandardPrice: {
        housingPrice: parseAmount(asset.mixedTransferHousingPrice) || 0,
        commercialBuildingPrice: parseAmount(asset.mixedTransferCommercialBuildingPrice) || 0,
        landPricePerSqm: parseAmount(asset.mixedTransferLandPricePerSqm) || parseAmount(asset.phdLandPricePerSqmAtTransfer) || 0,
      },
    },
    derived,
  );
}
