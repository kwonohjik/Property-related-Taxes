/**
 * 공동상속주택 소수지분 술어·근거 — MHS2612-COINH.
 *
 * 영 §167의3②2호 「공동상속주택 : 상속지분이 가장 큰 상속인의 소유로 하여 주택수를 계산」 — 소수지분 상속인은 그 주택을
 * 소유한 것으로 보지 않는다. 주택 수 불산입(`countEffectiveHouses`)과 양도 주택 자체의 중과 비적용(`computeMultiHouseSurcharge`
 * Step 4.6)이 **같은 술어**를 써야 「주택 수에서는 빠졌는데 중과는 남는」 어긋남이 생기지 않는다.
 */
import { CO_INHERITED_SELF } from "./legal-codes";
import { isHeirInheritedHouse } from "./transfer-inheritance-exclusion";
import type { HouseInfo } from "./types/multi-house-surcharge.types";

type CoInheritedFacts = Pick<
  HouseInfo,
  "isInherited" | "nonHeirBequest" | "isCoInherited" | "isLargestCoInheritedShareholder" | "coInheritedShareStatusUnconfirmed"
>;

/** 지위를 「모름」으로 답했다 — 지위 값이 비어 있을 때만 의미(답이 있으면 그 답이 우선) */
export function isCoInheritedShareStatusUnconfirmed(h: CoInheritedFacts): boolean {
  return (
    isHeirInheritedHouse(h) &&
    h.isCoInherited === true &&
    h.isLargestCoInheritedShareholder === undefined &&
    h.coInheritedShareStatusUnconfirmed === true
  );
}

/**
 * 공동상속주택 소수지분(영 §167의3②2호상 소유자로 보지 않는 상속인) — 값이 없으면 소수지분(기존 계약), 「모름」 표지는 제외.
 * 수유자·상속 아님·공동상속 아님은 해당하지 않는다.
 */
export function isCoInheritedMinorShare(h: CoInheritedFacts): boolean {
  return (
    isHeirInheritedHouse(h) &&
    h.isCoInherited === true &&
    h.isLargestCoInheritedShareholder !== true &&
    !isCoInheritedShareStatusUnconfirmed(h)
  );
}

/** 세대 구성(권리 수 × 유효 수)별 근거 — 형제 `selfExclusionBasis`와 같은 축 규약(V-12: 다른 주택 0 · 권리 2도 「각 1」 행) */
export function coInheritedSelfBasis(hh: { effectiveHouseCount: number; countedRightCount: number }): string {
  const threePlus = hh.effectiveHouseCount >= 3;
  if (hh.countedRightCount > 0) {
    return threePlus ? CO_INHERITED_SELF.HOUSE_RIGHT_3PLUS_BASIS : CO_INHERITED_SELF.HOUSE_RIGHT_ONE_EACH_BASIS;
  }
  return threePlus ? CO_INHERITED_SELF.THREE_HOUSE_BASIS : CO_INHERITED_SELF.TWO_HOUSE_BASIS;
}
