/** 감면대상이 자산의 일부로 한정된 근거(`partWise`)를 적용한 감면 유형으로 고른다 — 엔진 집계와 화면이 함께 쓴다(타입만 읽는 leaf). */
import type { ReductionPartWise } from "./public-expropriation-reduction";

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
