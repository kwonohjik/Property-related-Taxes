/**
 * anchor — 겸용 파트 카드의 «취득일» 표시: 토지 파트 카드는 토지 취득일이다.
 *
 * 신고서 양식·상세 명세서는 카드별 취득일을 `getAcqDateForCard`로 읽는다. 겸용 토지 파트 카드 id 집합(`MIXED_USE_LAND_CARD_IDS`)에 새로 생긴 카드
 * (`mu-comm-land-excess` — OH-17 1동 한도 초과분 · `mu-comm-land-ext` — 증축 증가분)가 빠져 있어, 토지·건물 취득일이 다르면 두 카드만 **건물 취득일**을 표시했다
 * (엔진은 토지 취득일로 계산한다 — `mixed-use-part-cards.ts`가 두 카드에 `landAcqDate`를 싣는다). 취득일이 같은 시료에서는 드러나지 않았다.
 *
 * 기대값은 입력한 날짜 문자열 그대로다(독립 근거 — 엔진 호출 없음).
 */
import { describe, it, expect } from "vitest";
import { getAcqDateForCard } from "@/components/calc/results/transfer/FilingFormTableDateHelpers";
import { makeDefaultAsset } from "@/lib/stores/calc-wizard-asset-factory";
import { MIXED_USE_PART_IDS } from "@/app/api/calc/transfer/mixed-use-part-cards";

const asset = {
  ...makeDefaultAsset(1),
  isMixedUseHouse: true,
  assetKind: "housing" as const,
  acquisitionDate: "2023-09-01", // 건물 취득일
  landAcquisitionDate: "2015-03-01", // 토지 취득일
};

describe("겸용 파트 카드 취득일 — 토지 파트는 토지 취득일, 건물 파트는 건물 취득일", () => {
  const LAND = [
    MIXED_USE_PART_IDS.housingLand,
    MIXED_USE_PART_IDS.commercialLand,
    MIXED_USE_PART_IDS.nonBusinessLand,
    MIXED_USE_PART_IDS.commercialLandExcess,
    MIXED_USE_PART_IDS.commercialLandExtension,
    MIXED_USE_PART_IDS.housingLandUsageChange, // SR1225-136
  ];
  it.each(LAND)("%s#primary → 토지 취득일", (id) => {
    expect(getAcqDateForCard(asset, `${id}#primary`)).toBe("2015-03-01");
  });
  const BUILDINGS = [MIXED_USE_PART_IDS.housingBuilding, MIXED_USE_PART_IDS.commercialBuilding, MIXED_USE_PART_IDS.housingBuildingUsageChange];
  it.each(BUILDINGS)("%s#primary → 건물 취득일", (id) => {
    expect(getAcqDateForCard(asset, `${id}#primary`)).toBe("2023-09-01");
  });
  it("모든 토지 파트 카드 id를 열거한다(새 카드가 생기면 이 목록과 MIXED_USE_PART_IDS를 함께 본다) — 건물 3종 외 전부 토지", () => {
    const buildings = new Set<string>(BUILDINGS);
    const landIds = Object.values(MIXED_USE_PART_IDS).filter((id) => !buildings.has(id));
    expect([...landIds].sort()).toEqual([...LAND].sort());
  });
});
