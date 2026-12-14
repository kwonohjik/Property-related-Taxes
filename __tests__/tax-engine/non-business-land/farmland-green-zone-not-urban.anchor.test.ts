/**
 * 농지 「도시지역」에서 녹지 제외 anchor — 집행기준 104의3-168의8-1 각주 1)
 * 「국토의 계획 및 이용에 관한 법률에 따른 녹지지역 및 개발제한구역은 제외함」.
 *
 * 녹지지역 농지는 도시지역 편입유예 판정(Step 3-2-1)에 들어가지 않고 「도시지역 밖 농지」로 사업용이다.
 * 같은 입력에서 용도지역만 주거지역으로 바꾸면 편입유예 경과로 비사업용이 되므로,
 * 짝(긍정·부정)으로 녹지 제외가 결과를 가른다는 것을 고정한다.
 *
 * 개발제한구역은 용도지역이 아니라 용도구역이라 `ZoneType`에 없다 — 별도 입력으로 받는다(`development-restriction-zone-not-urban.anchor.test.ts`).
 */
import { describe, it, expect } from "vitest";
import { judgeFarmland } from "@/lib/tax-engine/non-business-land/farmland";
import { isUrbanForFarmland } from "@/lib/tax-engine/non-business-land/urban-area";
import type { NonBusinessLandInput, ZoneType } from "@/lib/tax-engine/non-business-land/types";
import { DEFAULT_NON_BUSINESS_LAND_RULES } from "@/lib/tax-engine/non-business-land/types";

const d = (iso: string) => new Date(iso);

/** 재촌·자경 전 기간 + 편입일(2017.1.1.)로부터 3년 유예가 양도일(2024.1.1.)에 이미 지난 입력. */
function graceExpired(zoneType: ZoneType): NonBusinessLandInput {
  return {
    landType: "farmland",
    landArea: 1000,
    zoneType,
    acquisitionDate: d("2015-01-01"),
    transferDate: d("2024-01-01"),
    urbanIncorporationDate: d("2017-01-01"),
    farmingSelf: true,
    landLocation: { sigunguCode: "11680" },
    ownerLocation: { sigunguCode: "11680" },
    ownerProfile: {
      residenceHistories: [
        {
          sidoName: "서울",
          sigunguName: "강남구",
          sigunguCode: "11680",
          startDate: d("2015-01-01"),
          endDate: d("2024-01-01"),
          hasResidentRegistration: true,
        },
      ],
    },
    businessUsePeriods: [{ startDate: d("2015-01-02"), endDate: d("2024-01-01"), usageType: "자경" }],
    gracePeriods: [],
  };
}

describe("[GREEN-1] 농지 도시지역 판정 leaf — 주·상·공만 도시지역", () => {
  it.each<ZoneType>(["green", "conservation_green", "management", "agriculture_forest", "natural_env"])(
    "%s → 도시지역 아님",
    (zone) => {
      expect(isUrbanForFarmland(zone, undefined)).toBe(false);
    },
  );

  // 긍정 짝 — 위 부정이 「전부 false를 돌려주는 함수」라서 통과한 것이 아님을 보인다.
  it.each<ZoneType>(["residential", "exclusive_residential", "general_residential", "semi_residential", "commercial", "industrial"])(
    "%s → 도시지역",
    (zone) => {
      expect(isUrbanForFarmland(zone, undefined)).toBe(true);
    },
  );
});

describe("[GREEN-2] 농지 판정 — 녹지는 편입유예 경과여도 사업용 (재촌·자경 충족)", () => {
  it("긍정 짝: 일반주거 + 편입 3년 경과 → 비사업용 (편입유예 외) — 이 입력이 유예 분기에 닿는다는 확인", () => {
    const r = judgeFarmland(graceExpired("general_residential"), DEFAULT_NON_BUSINESS_LAND_RULES);
    expect(r.isBusiness).toBe(false);
    expect(r.reason).toContain("편입유예 외");
  });

  it.each<ZoneType>(["green", "conservation_green"])("%s + 같은 입력 → 도시지역 밖 농지로 사업용", (zone) => {
    const r = judgeFarmland(graceExpired(zone), DEFAULT_NON_BUSINESS_LAND_RULES);
    expect(r.isBusiness).toBe(true);
    expect(r.reason).toContain("도시지역 밖");
    expect(r.steps.some((s) => s.id === "region_urban_outside" && s.status === "PASS")).toBe(true);
    expect(r.reason).not.toContain("편입유예");
  });
});
