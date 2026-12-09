/**
 * §118 본문 정밀 재산정 (recompute 모드) — property-tax.ts 800줄 정책 분리.
 *
 * 세부담상한(§122) 기준 "직전 연도 세액상당액"을 직전연도 세율(역사 세율표)로 재산정.
 * 비주택 중 건축물·선박·항공기·종합합산토지를 이 함수가 재산정한다. 선박·항공기는 시행령 §118에 계산방법이 없어
 * (1호 토지·2호 주택 및 건축물만) 건축물 방법(2호 가목 — 직전 과세표준 × 직전 세율)을 따른다 — 상한이 걸리면 명문 없음 고지(`applyTaxCap`). 별도합산 선택(필지 판정·이관분)은
 * 분류별 재산정이 필요해 `property-land-split-tax.ts`(`applyLandSplitCap`)가 직전 과세표준을 분류 가액 비율로
 * 나눠 처리한다(PSA-E4·U2) — 이 함수의 `land` 분기는 종합합산만 다룬다. 분리과세 단독(한도 안)은 recompute 대상이 아니고,
 * 공장·목장 한도 초과분이 종합합산으로 넘어간 필지는 `applyLandSplitCap`이 분리과세분·이관분을 분류별로 재산정한다(PSE-E4).
 */

import { applyRate } from "./tax-utils";
import { calcBuildingTax } from "./property-tax";
import { calculateComprehensiveAggregateTax } from "./property-tax-comprehensive-aggregate";
import { getPropertyRateSet } from "./data/property-rate-history";
import type { PropertyTaxInput } from "./types/property.types";

/**
 * 직전연도 세액상당액 재산정 (지방세법 시행령 §118 1호·2호 가목 본문 — 선박·항공기는 §118 명문 없음, 건축물 방법을 따름).
 * 직전 과세표준 × 직전연도 세율(역사 세율표 priorYear 세트).
 */
export function recomputePriorYearTax(
  input: PropertyTaxInput,
  priorTaxBase: number,
  priorYear: number,
): number {
  const rs = getPropertyRateSet(priorYear);
  switch (input.objectType) {
    case "building":
      return calcBuildingTax(priorTaxBase, input.buildingType, rs).tax;
    case "vessel":
      return applyRate(priorTaxBase, input.vesselType === "luxury" ? rs.vesselLuxury : rs.vesselAircraft);
    case "aircraft":
      return applyRate(priorTaxBase, rs.vesselAircraft);
    case "land":
      if (input.landTaxType === "comprehensive_aggregate") {
        return calculateComprehensiveAggregateTax(priorTaxBase, rs);
      }
      return input.previousYearTax ?? 0; // 별도합산·분리 미지원 → direct
    default:
      return input.previousYearTax ?? 0;
  }
}

/**
 * 세부담상한 기준 직전 세액 결정.
 * recompute 모드(taxCapMode==="recompute" + previousYearTaxBase) → 재산정, 아니면 previousYearTax(direct).
 */
export function resolveBasisTax(
  input: PropertyTaxInput,
  priorYear: number,
): number | undefined {
  if (input.taxCapMode === "recompute" && input.previousYearTaxBase != null) {
    return recomputePriorYearTax(input, input.previousYearTaxBase, priorYear);
  }
  return input.previousYearTax;
}

/**
 * recompute 모드 직전연도 단일세율 (결과 echo recomputeDetail.appliedRate용).
 * 건축물=buildingType별, 선박·항공기=vesselAircraft, 누진 토지(종합합산 등)=undefined.
 */
export function recomputePriorYearAppliedRate(
  input: PropertyTaxInput,
  priorYear: number,
): number | undefined {
  const rs = getPropertyRateSet(priorYear);
  switch (input.objectType) {
    case "building":
      return calcBuildingTax(0, input.buildingType, rs).appliedRate;
    case "vessel":
      return input.vesselType === "luxury" ? rs.vesselLuxury : rs.vesselAircraft;
    case "aircraft":
      return rs.vesselAircraft;
    default:
      return undefined; // land(종합합산 누진 등) — 단일세율 없음
  }
}
