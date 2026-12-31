/** 감면대상이 자산의 일부로 한정된 근거(`partWise`)를 적용한 감면 유형으로 고른다 — 엔진 집계와 화면이 함께 쓴다(타입만 읽는 leaf). */
import type { ReductionPartWise } from "./public-expropriation-reduction";
import type { SplitPartKey } from "./transfer-tax-split-part-key";

type Detail = { isEligible?: boolean; partWise?: ReductionPartWise } | undefined;
export interface ReductionPartWiseSource {
  publicExpropriationDetail?: Detail;
  replacementLandDetail?: Detail;
  gbDesignatedLandDetail?: Detail;
  unsold992Detail?: Detail;
}

export function reductionPartWiseOf(reductionType: string | undefined, source: ReductionPartWiseSource): ReductionPartWise | undefined {
  switch (reductionType) {
    case "public_expropriation":
      return source.publicExpropriationDetail?.partWise;
    case "replacement_land_comp":
      return source.replacementLandDetail?.partWise;
    case "gb_designated_land":
      return source.gbDesignatedLandDetail?.partWise;
    case "unsold_99_2":
      return source.unsold992Detail?.partWise;
    default:
      return undefined;
  }
}

/** 감면소득이 생긴 파트 종류. */
export const reducedPartKindsOf = (partWise: Pick<ReductionPartWise, "eligiblePart" | "parcels">): readonly SplitPartKey[] =>
  partWise.parcels
    ? partWise.parcels.eligibleKeys
    : partWise.eligiblePart === "land" ? ["land", "non_business_land"] : ["building"];

/**
 * 감면소득을 파트에 나눌 근거가 없는 자산인가(Q-①b) — 감면 파트가 확정되지 않았거나, 감면율이 파트마다 정해지지 않은 채 감면 파트가 둘 이상이다.
 * 그런 자산은 §103② 파트 순서를 고르지 않는다. 다건 배분 단위(`expandSplitBasicUnits`)와 단건 순서 후보가 함께 쓴다 — 한쪽만 고르면 단건과 다건이 갈린다.
 */
export function keepsDefaultPartOrder(
  hasReduction: boolean,
  partWise: ReductionPartWise | undefined,
  unitKeys: readonly SplitPartKey[],
): boolean {
  if (!partWise) return hasReduction;
  if (partWise.parcels?.tiers) return false;
  const reduced = reducedPartKindsOf(partWise);
  return unitKeys.filter((k) => reduced.includes(k)).length > 1;
}
