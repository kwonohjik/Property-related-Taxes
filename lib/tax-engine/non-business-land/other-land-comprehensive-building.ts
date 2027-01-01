/**
 * 기타토지 «종합합산 선언 + 건축물 있음» 고지 — 판정·세액은 바꾸지 않는다(사용자 결정 2027-01-01).
 *
 * 법 §104의3①4호 나목은 별도합산 «대상이 되는» 토지를 묻는다. 실제로 종합합산으로 부과됐더라도 건축물 부속토지이면 나목에 해당할 수 있다(대구고법 2019누2443 — 법인세 사안).
 * 그렇다고 바닥면적 × 배율 이내를 자동으로 별도합산으로 보지는 않는다 — 면적 범위 안이라는 사실만으로 부속토지가 되지 않고 이용현황으로 정한다(서울행정법원 2012구합30967).
 * 계산기는 이용현황을 모르므로 선언대로 판정하고, 해당하면 「별도합산」으로 바꾸라고 알린다(그 선언은 엔진이 배율로 나눈다 — Step 0.6).
 *
 * 붙이지 않는 경우: §101① 단서 토글 켜짐(별도합산 제외 확정) · 공장 입력(공장 경로가 한도로 판정) · 2% 미달(바닥면적분을 이미 나눈다 — 두 선언의 결과가 같다) · 결과가 전량 사업용.
 */
import { NBL_COMPREHENSIVE_WITH_BUILDING_NOTICE } from "../nbl-confirm-notices";
import { isBareLand } from "./other-land-helpers";
import type { CategoryJudgeResult, NonBusinessLandInput } from "./types";

export function withComprehensiveBuildingNotice(result: CategoryJudgeResult, input: NonBusinessLandInput): CategoryJudgeResult {
  const o = input.otherLand;
  if (!o || result.isBusiness) return result;
  if (o.propertyTaxType !== "comprehensive" || !o.hasBuilding || o.unapprovedBuilding || o.factory || isBareLand(input)) return result;
  return { ...result, warnings: [...(result.warnings ?? []), NBL_COMPREHENSIVE_WITH_BUILDING_NOTICE] };
}
