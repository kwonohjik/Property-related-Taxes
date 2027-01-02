/**
 * 2028.1.1. 이후 양도의 **자산종류** — 주택(§95② 장기거주 표) ↔ 주택이 아닌 토지·건물(§95③ 보유기간 표).
 *
 * 「주택(이에 딸린 토지 포함)」인가만 가른다. 배제 자산(미등기·분양권·중과 등)은 각 경로가 먼저 걸러 여기 오지 않는다.
 * 2027년까지는 이 분류가 공제율에 쓰이지 않는다.
 */
import type { TransferTaxInput } from "./types/transfer.types";
import { landOnlyBuildingOwnerOtherHousehold } from "./land-only-owner-household";

export type LthdAssetClass = "house" | "non_house";

export function resolveLthdAssetClass(
  input: Pick<
    TransferTaxInput,
    "propertyType" | "oneHouseUnitRole" | "landNature" | "selfOwns" | "buildingOwnerSameHousehold" | "redevelopment"
  >,
): LthdAssetClass {
  switch (input.propertyType) {
    // Q-8 — 건물이 타인 소유인 토지만 본인: 건물주가 다른 세대면 보유기간 표(③), 같은 세대면 거주기간 표(②).
    case "housing":
    case "redevelopment_apt":
      return landOnlyBuildingOwnerOtherHousehold(input) ? "non_house" : "house";
    case "mixed-use-house":
      // 겸용은 파트 단위로 가른다(겸용 엔진이 직접 넘긴다) — 여기 오면 주택으로 본다.
      return "house";
    case "land":
      return input.oneHouseUnitRole === "appurtenant_land" || input.landNature === "appurtenant_to_housing" ? "house" : "non_house";
    case "building":
    case "commercial_building":
    case "general_building":
    case "general_building_unit":
    case "presale_right":
      return "non_house";
    case "right_to_move_in":
      return input.redevelopment?.originalAssetType === "land" ? "non_house" : "house";
  }
}

/** Q-8 — 건물이 타인 소유인 토지에 거주기간 표를 적용한 사실(같은 세대). 2028.1.1. 이후 양도에서만 고지한다. */
export const LTHD_LAND_ONLY_SAME_HOUSEHOLD_NOTICE =
  "건물이 타인 소유인 토지이고 건물 소유자가 같은 세대라 주택에 딸린 토지로 보아 거주기간 표를 적용했습니다(「소득세법」 §95② — 이 경우를 정한 명문·해석례가 확인되지 않아 확인 필요).";
