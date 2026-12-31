/**
 * 겸용주택 §89①3호 **주택 수 제외**(조특법 §99의4·§98의9 · 보유 감면주택) — `transfer-tax-mixed-use-exemption.ts`에서 분리(800줄 정책 · 로직 무변경).
 */
import { resolveMixedHouseCountExclusionDate } from "./one-house/gift-household-basis";
import { new994MergeOrderOf, verifiedSpecialAct15Exclusions } from "./transfer-tax-house-exclusion-step";
import { resolveHouseCountExclusion, resolveSpecialHouseExclusions } from "./transfer-reductions";
import type { New994Result, Unsold989Result, SpecialHouseExclusionResolution } from "./transfer-reductions";
import type { HouseCountExclusionDetail } from "./transfer-reductions/unsold-98-9";
import type { MixedUseAssetInput } from "./types/transfer-mixed-use.types";

export function resolveMixedSpecialActHouseCount(asset: MixedUseAssetInput, transferDate: Date) {
  /**
   * §89①3호 **주택수 제외** — 겸용 경로만 이 축을 건너뛰고 있었다 (D4-02).
   *
   * §99의4①·§98의9①은 「그 주택을 해당 1세대의 소유주택이 **아닌 것으로 보아** 소득세법
   * §89①3호를 적용한다」로 **양도자산의 종류를 제한하지 않는다** — 겸용주택 양도에도 적용된다.
   * 보유 감면주택(§98의2④ 등)·상속주택(§155②③)도 같은 층위다.
   *
   * 판정은 일반 경로와 **같은 정본 함수**를 쓴다. 「판정을 쪼개지 않는다」 — 위 §154① 요건과
   * 같은 규약이다. 주택 수가 미전달이면 종전 동작(호출부 판정을 그대로 신뢰)을 유지한다.
   */
  let houseCountExclusionApplied = 0;
  // E-14a — 그중 15호·13호 포섭이 해석으로 확인된 조특법 제외(보유 감면주택·§99의4·§98의9 — 단건과 같은 leaf)
  let verifiedSpecial: ReturnType<typeof verifiedSpecialAct15Exclusions> = {
    specialActVerified15Count: 0,
    specialActVerified15Basis: [],
  };
  let mixedNew994Detail: New994Result | undefined;
  let mixedUnsold989Detail: Unsold989Result | undefined;
  let mixedHouseCountExclusionDetails: HouseCountExclusionDetail[] | undefined;
  let mixedSpecialHouseExclusionDetail: SpecialHouseExclusionResolution | undefined;
  // PR-3(§155④⑤ 합가 전 구성 — `knownHouseExclusionHouseIds`)가 빼고 셀 행 id 재료 — houseId가
  // 있는 적용 건만 아래 `collectKnownHouseExclusionIds`가 거른다.
  let hceAppliedForMerge: HouseCountExclusionDetail[] = [];
  let specialEntriesForMerge: SpecialHouseExclusionResolution["entries"] = [];
  if (asset.householdHousingCountForExclusion !== undefined) {
    const hce = resolveHouseCountExclusion(asset.reductions ?? [], {
      // D4-05 — 단건(`resolveHceGeneralHouseAcquisitionDate`)과 같은 우선순위: 동일세대 상속 개시일 → 증여 세대 통산 → 건물 취득일(V-4).
      generalHouseAcquisitionDate: resolveMixedHouseCountExclusionDate(asset),
      transferDate,
      // §99의4 D5 합가 맥락 — 일반 경로와 **같은 함수**(`new994MergeOrderOf`). 겸용 명부(`multiHouse.houses`)에도 `mergeOrigin`이 실린다.
      mergeOrder: new994MergeOrderOf({
        marriageMerge: asset.multiHouse?.marriageMerge,
        parentalCareMerge: asset.multiHouse?.parentalCareMerge,
        houses: asset.multiHouse?.houses,
      }),
    });
    const special = resolveSpecialHouseExclusions(asset.specialHouseExclusions, transferDate);
    mixedNew994Detail = hce.new994Detail;
    mixedUnsold989Detail = hce.unsold989Detail;
    mixedHouseCountExclusionDetails = hce.details.length > 0 ? hce.details : undefined;
    mixedSpecialHouseExclusionDetail = special.entries.length > 0 ? special : undefined;
    houseCountExclusionApplied = hce.appliedList.length + special.excludedCount;
    verifiedSpecial = verifiedSpecialAct15Exclusions(special, hce.appliedList);
    hceAppliedForMerge = hce.appliedList;
    specialEntriesForMerge = special.entries;
  }
  return {
    houseCountExclusionApplied,
    verifiedSpecial,
    mixedNew994Detail,
    mixedUnsold989Detail,
    mixedHouseCountExclusionDetails,
    mixedSpecialHouseExclusionDetail,
    hceAppliedForMerge,
    specialEntriesForMerge,
  };
}
