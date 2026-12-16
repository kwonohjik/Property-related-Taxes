/**
 * 겸용주택 「건물의 구분(1동/1구)」 필수 판정 — 「지방세법」 §106②1호·2호 (계획서 `docs/02-design/features/mixed-use-nbl-building-unit-106-2.plan.md` §5-2).
 *
 * 판정은 **이 leaf 하나**다 — ⑤(`MixedUseAreaInputs`)·⑧(`transfer-tax-validate-mixed-area.ts`)·⑫(`transfer-tax-schema-mixed-unit-refine.ts`)·엔진 가드가 같은 함수를 부른다
 * (`mixed-use-metro-required.ts`와 같은 모양 — «⑧ 통과 ↔ ⑫ 400» 모순이 없다).
 *
 * 묻는 때: 주거용 면적이 전체의 100분의 50 이상(1구라면 건물 전체가 주택이 되는 구간)이고, **어느 해석(1동 안분 · 1구 전체)에서든 배율 초과가 있을 때**.
 * ⚠️ «두 초과 면적이 다를 때»로 좁히지 않는다 — 면적이 같아도 옮기는 양도차익 몫(상가 토지분 × 초과 비율)이 달라질 수 있다(초과 면적 ≠ 초과 비율).
 * ⚠️ 1동 쪽을 `max(안분, 전체)`로 두지 않는다 — 주거 > 비주거에서 «OH-17이면 전체»라는 상위집합을 잡으면 질문이 사라지는데, 비과세가 아니면 1동은 안분이라 결과가 갈린다
 *    (비과세·12억 이하·주거>비주거(OH-17)는 클라이언트가 알 수 없어 과다 질문이 남고, 그때 이 값은 쓰이지 않는다 — 계획서 Q-3).
 * 주거 50% 미만이면 묻지 않는다(1구여도 종전 — 계획서 Q-2 안 B).
 *
 * 수도권 여부가 미선택이면 두 배율(수도권·그 밖) 중 하나라도 초과가 있으면 묻는다 — 화면 순서는 건물 구분 → 수도권 → 용도지역이라 수도권 판정이 이 값을 기다리지 않게 한다.
 */
import { TaxCalculationError, TaxErrorCode } from "./tax-errors";
import { areaTimes, isAreaAtMost, judgeAreaLimit } from "./area-limit";
import { computeDerivedAreas } from "./mixed-use-derived-areas";
import { getHousingMultiplier } from "./non-business-land/urban-area";
import type { ZoneType } from "./non-business-land/types";
import { mixedCommercialSiteExcessPossibleOnDong, type MixedCommercialSiteSource } from "./mixed-use-commercial-site-required";

/** 이 leaf가 읽는 입력 — 상가 판정 입력(`commercialBuildingBaseArea`·`commercialUnapprovedBuilding`)을 함께 받는다(Q-G). */
type MixedMetroSource = MixedCommercialSiteSource;

/** 라벨(「자산 1」·「겸용주택」)을 뗀 본문 — ⑧은 자기 라벨을, 엔진·⑫는 「겸용주택」을 앞에 붙인다. */
export const MIXED_BUILDING_UNIT_REQUIRED_DETAIL =
  "건물의 구분(1동·1구)을 선택하세요 — 「지방세법」 §106②가 1동의 건물은 주거용 부분만, 1구의 건물은 주거용 면적이 50% 이상이면 건물 전체를 주택으로 보아 배율 초과 부수토지(비사업용 토지)가 달라집니다 (「소득세법」 §104의3①5호).";

export const MIXED_BUILDING_UNIT_REQUIRED_MESSAGE = `겸용주택: ${MIXED_BUILDING_UNIT_REQUIRED_DETAIL}`;

/** 1구(주거 ≥ 50%)로 건물 전체를 주택으로 보는 계산과 주택 부분 증축은 한 자산 안에서 배율 한도가 둘이 되어 함께 계산하지 않는다(계획서 V-9) — ⑧·⑫·엔진 같은 문구. */
export const MIXED_UNIT_GU_EXTENSION_DETAIL =
  "1구의 건물(주거용 면적 50% 이상)과 주택 부분 증축은 함께 계산하지 않습니다 — 증축 입력을 끄거나 건물의 구분을 바꾸세요.";

/** 두 배율 후보 — 수도권 여부가 미선택이면 둘 다(어느 쪽이든 초과가 있으면 «영향 있음»). */
function candidateMultipliers(a: MixedMetroSource, transferDate?: Date): number[] {
  const zone = (a.zoneType ?? "residential") as ZoneType;
  return a.isMetropolitanArea === undefined
    ? [getHousingMultiplier(zone, true, transferDate).multiplier, getHousingMultiplier(zone, false, transferDate).multiplier]
    : [getHousingMultiplier(zone, a.isMetropolitanArea, transferDate).multiplier];
}

function derivedOf(a: MixedMetroSource) {
  return computeDerivedAreas({
    residentialFloorArea: a.residentialFloorArea,
    nonResidentialFloorArea: a.nonResidentialFloorArea,
    buildingFootprintArea: a.buildingFootprintArea,
    totalLandArea: a.totalLandArea,
    ...(a.residentialLandAreaOverride !== undefined ? { residentialLandAreaOverride: a.residentialLandAreaOverride } : {}),
    ...(a.commercialLandAreaOverride !== undefined ? { commercialLandAreaOverride: a.commercialLandAreaOverride } : {}),
    ...(a.residentialFootprintOverride !== undefined ? { residentialFootprintOverride: a.residentialFootprintOverride } : {}),
  });
}

/**
 * 1구의 건물이면 전체 토지 기준 배율 초과가 있는가 — «건물의 구분» 칸이 세액에 닿는 조건 중 하나이고, 증축과 함께 쓸 수 없는 조합(`assertUnitGuWithoutExtension`)의 발동 조건이다.
 * 주거 50% 미만이면 1구여도 종전이라 false.
 */
export function mixedUnitGuHasWholeExcess(a: MixedMetroSource, transferDate?: Date): boolean {
  if (!isAreaAtMost(a.nonResidentialFloorArea, a.residentialFloorArea)) return false;
  return candidateMultipliers(a, transferDate).some((m) => judgeAreaLimit(a.totalLandArea, areaTimes(a.buildingFootprintArea, m)).excess > 0);
}

/**
 * 「건물의 구분」이 결과에 닿을 수 있는가 — 칸을 **보이고**(⑤) ④가 키를 **싣는** 조건. 선택 여부와 무관하다.
 * 주거 ≥ 비주거 && 어느 해석(1동 안분 · 1구 전체)에서든 배율 초과가 있다.
 */
export function mixedBuildingUnitMatters(a: MixedMetroSource, transferDate?: Date): boolean {
  if (!isAreaAtMost(a.nonResidentialFloorArea, a.residentialFloorArea)) return false;
  const derived = derivedOf(a);
  return (
    candidateMultipliers(a, transferDate).some(
      (m) =>
        judgeAreaLimit(derived.residentialLandArea, areaTimes(derived.residentialFootprintArea, m)).excess > 0 ||
        judgeAreaLimit(a.totalLandArea, areaTimes(a.buildingFootprintArea, m)).excess > 0,
    ) ||
    // 계획서 Q-G — 1동이면 상가 부수토지가 «건축물 부속토지»로 남아 바닥면적 × §101② 배율을 넘는 몫이 비사업용으로 가는데, 1구면 흡수돼 달라진다(바닥면적을 입력한 뒤에야 알 수 있다).
    mixedCommercialSiteExcessPossibleOnDong(a)
  );
}

/** 필수 — 영향이 있는데 고르지 않았다. */
export function isMixedBuildingUnitSelectionRequired(a: MixedMetroSource, transferDate?: Date): boolean {
  return a.buildingUnit === undefined && mixedBuildingUnitMatters(a, transferDate);
}

/** 엔진 진입 가드 — ⑧·⑫가 먼저 막으므로 API 직접·내부 호출 방어용이다(미선택을 «1동»으로 두고 계산하지 않는다 — 자동 안분 fallback 금지). */
export function assertMixedBuildingUnitSelected(a: MixedMetroSource, transferDate: Date): void {
  if (isMixedBuildingUnitSelectionRequired(a, transferDate)) {
    throw new TaxCalculationError(TaxErrorCode.INVALID_INPUT, MIXED_BUILDING_UNIT_REQUIRED_MESSAGE);
  }
}
