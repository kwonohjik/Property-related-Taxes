/**
 * anchor: 농지·목장용지 「도시지역」에서 **개발제한구역** 제외 — 영 §168의8④ · §168의10④ · §168의14③1의2호 단서
 *
 * 「소득세법 시행령」 §168의8④·§168의10④: 법 §104의3①1호나목·3호가목 「도시지역(대통령령으로 정하는 지역은 제외한다)」의
 * 「대통령령으로 정하는 지역」은 「국토의 계획 및 이용에 관한 법률」에 따른 **녹지지역 및 개발제한구역**이다.
 * §168의14③1의2호 단서(농지·임야·목장용지): 「양도 당시 … 도시지역(녹지지역 및 개발제한구역은 제외한다) 안의 토지는 제외한다」.
 *
 * 개발제한구역은 용도지역이 아니라 용도구역이라 `ZoneType`이 아닌 별도 boolean(`isDevelopmentRestrictionZone`)으로 받는다.
 * 미입력(undefined)·false는 종전과 같이 용도지역만으로 도시지역을 판정한다.
 */
import { describe, it, expect } from "vitest";
import { judgeFarmland } from "@/lib/tax-engine/non-business-land/farmland";
import { judgePasture } from "@/lib/tax-engine/non-business-land/pasture";
import { checkUnconditionalExemption } from "@/lib/tax-engine/non-business-land/unconditional-exemption";
import { isUrbanForFarmland, isUrbanForPasture } from "@/lib/tax-engine/non-business-land/urban-area";
import type { LandCategoryGroup, NonBusinessLandInput, ZoneType } from "@/lib/tax-engine/non-business-land/types";
import { DEFAULT_NON_BUSINESS_LAND_RULES } from "@/lib/tax-engine/non-business-land/types";

const d = (iso: string) => new Date(iso);
const URBAN_ZONES: ZoneType[] = ["residential", "exclusive_residential", "general_residential", "semi_residential", "commercial", "industrial"];
const NON_URBAN_ZONES: ZoneType[] = ["green", "conservation_green", "management", "agriculture_forest", "natural_env"];

/** 재촌·자경 전 기간 + 편입일(2017.1.1.)로부터 3년 유예가 양도일(2024.1.1.)에 이미 지난 농지. */
function farm(zoneType: ZoneType, gb?: boolean): NonBusinessLandInput {
  return {
    landType: "farmland",
    landArea: 1000,
    zoneType,
    isDevelopmentRestrictionZone: gb,
    acquisitionDate: d("2015-01-01"),
    transferDate: d("2024-01-01"),
    urbanIncorporationDate: d("2017-01-01"),
    farmingSelf: true,
    landLocation: { sigunguCode: "11680" },
    ownerLocation: { sigunguCode: "11680" },
    ownerProfile: {
      residenceHistories: [
        { sidoName: "서울", sigunguName: "강남구", sigunguCode: "11680", startDate: d("2015-01-01"), endDate: d("2024-01-01"), hasResidentRegistration: true },
      ],
    },
    businessUsePeriods: [{ startDate: d("2015-01-02"), endDate: d("2024-01-01"), usageType: "자경" }],
    gracePeriods: [],
  } as NonBusinessLandInput;
}

/** 축산업 영위 전 기간 + 기준면적 이내 + 편입일(2017.1.1.) 3년 유예 경과 목장. */
function ranch(zoneType: ZoneType, gb?: boolean): NonBusinessLandInput {
  return {
    landType: "pasture",
    landArea: 100,
    zoneType,
    isDevelopmentRestrictionZone: gb,
    acquisitionDate: d("2015-01-01"),
    transferDate: d("2024-01-01"),
    urbanIncorporationDate: d("2017-01-01"),
    landLocation: { sigunguCode: "11680" },
    businessUsePeriods: [],
    gracePeriods: [],
    pasture: { isLivestockOperator: true, standardArea: 1000 }, // 기준면적을 직접 입력 — 이 anchor는 지역 판정만 본다
  } as NonBusinessLandInput;
}

describe("[GB-1] 도시지역 판정 leaf — 개발제한구역이면 용도지역과 무관하게 도시지역 아님", () => {
  it.each(URBAN_ZONES)("농지 %s: 개발제한구역 안 → 도시지역 아님 / 아님·미입력 → 도시지역", (z) => {
    expect(isUrbanForFarmland(z, true)).toBe(false);
    expect(isUrbanForFarmland(z, false)).toBe(true);
    expect(isUrbanForFarmland(z, undefined)).toBe(true);
  });
  it.each(URBAN_ZONES)("목장 %s: 개발제한구역 안 → 도시지역 아님 / 아님·미입력 → 도시지역", (z) => {
    const t = d("2024-01-01");
    expect(isUrbanForPasture(z, t, true)).toBe(false);
    expect(isUrbanForPasture(z, t, false)).toBe(true);
    expect(isUrbanForPasture(z, t, undefined)).toBe(true);
  });
  it.each(NON_URBAN_ZONES)("%s: 개발제한구역 값과 무관하게 도시지역 아님 (불변)", (z) => {
    for (const gb of [true, false, undefined]) {
      expect(isUrbanForFarmland(z, gb)).toBe(false);
      expect(isUrbanForPasture(z, d("2024-01-01"), gb)).toBe(false);
    }
  });
});

describe("[GB-2] 농지 판정 — 개발제한구역 안이면 편입유예 경과여도 도시지역 밖 농지", () => {
  it("긍정 짝: 일반주거 + 미입력 → 비사업용(편입유예 외) — 이 입력이 유예 분기에 닿는다는 확인", () => {
    const r = judgeFarmland(farm("general_residential"), DEFAULT_NON_BUSINESS_LAND_RULES);
    expect(r.isBusiness).toBe(false);
    expect(r.reason).toContain("편입유예 외");
  });
  it("일반주거 + 개발제한구역 아님(false) → 위와 같다", () => {
    const r = judgeFarmland(farm("general_residential", false), DEFAULT_NON_BUSINESS_LAND_RULES);
    expect(r.isBusiness).toBe(false);
  });
  it("일반주거 + 개발제한구역 안 → 사업용 · 도시지역 밖 단계 · 편입유예 미판정", () => {
    const r = judgeFarmland(farm("general_residential", true), DEFAULT_NON_BUSINESS_LAND_RULES);
    expect(r.isBusiness).toBe(true);
    expect(r.reason).toContain("도시지역 밖");
    const step = r.steps.find((s) => s.id === "region_urban_outside");
    expect(step?.status).toBe("PASS");
    expect(step?.detail).toContain("개발제한구역");
    expect(r.steps.some((s) => s.id === "region_grace_requirement" || s.id === "region_grace")).toBe(false);
  });
  it("편입일이 없어도 개발제한구역 안이면 사업용 (도시지역 판정을 하지 않는다)", () => {
    const r = judgeFarmland({ ...farm("general_residential", true), urbanIncorporationDate: undefined }, DEFAULT_NON_BUSINESS_LAND_RULES);
    expect(r.isBusiness).toBe(true);
  });
  it("녹지 + 개발제한구역 안·아님 → 사업용 불변", () => {
    for (const gb of [true, false]) expect(judgeFarmland(farm("green", gb), DEFAULT_NON_BUSINESS_LAND_RULES).isBusiness).toBe(true);
  });
});

describe("[GB-3] 목장 판정 — 개발제한구역 안이면 도시지역 밖 목장용지", () => {
  it("긍정 짝: 일반주거 + 미입력 → 비사업용(도시지역 內 + 편입유예 외)", () => {
    const r = judgePasture(ranch("general_residential"), DEFAULT_NON_BUSINESS_LAND_RULES);
    expect(r.isBusiness).toBe(false);
    expect(r.reason).toContain("편입유예");
  });
  it("일반주거 + 개발제한구역 안 → 사업용 · 도시지역 밖 단계", () => {
    const r = judgePasture(ranch("general_residential", true), DEFAULT_NON_BUSINESS_LAND_RULES);
    expect(r.isBusiness).toBe(true);
    const step = r.steps.find((s) => s.id === "pasture_urban");
    expect(step?.status).toBe("PASS");
    expect(step?.detail).toContain("개발제한구역");
  });
  it("녹지 + 개발제한구역 값과 무관 → 사업용 불변", () => {
    for (const gb of [true, false, undefined]) expect(judgePasture(ranch("green", gb), DEFAULT_NON_BUSINESS_LAND_RULES).isBusiness).toBe(true);
  });
});

describe("[GB-4] 무조건 의제 — 영 §168의14③1의2호 단서 (농지·임야·목장용지)", () => {
  const ancestor = (landType: NonBusinessLandInput["landType"], gb?: boolean): NonBusinessLandInput =>
    ({ ...farm("general_residential", gb), landType, unconditionalExemption: { isAncestor8YearFarming: true } }) as NonBusinessLandInput;
  it.each<[NonBusinessLandInput["landType"], LandCategoryGroup]>([
    ["farmland", "farmland"],
    ["forest", "forest"],
    ["pasture", "pasture"],
  ])("%s: 일반주거 + 직계존속 8년 — 개발제한구역 아님·미입력 → 의제 제외 / 안 → 의제 성립", (lt, group) => {
    expect(checkUnconditionalExemption(ancestor(lt), group).isExempt).toBe(false);
    expect(checkUnconditionalExemption(ancestor(lt, false), group).isExempt).toBe(false);
    const r = checkUnconditionalExemption(ancestor(lt, true), group);
    expect(r.isExempt).toBe(true);
    expect(r.reason).toBe("ancestor_8year_farming");
  });

  it("③4호 나목(도시지역 농지 상속 5년): 일반주거 → 의제 성립, 개발제한구역 안 → 법 ①1호나목 농지가 아니라 의제 불성립", () => {
    const inh = (gb?: boolean) =>
      ({ ...farm("general_residential", gb), unconditionalExemption: { inheritanceDate: d("2020-06-01") } }) as NonBusinessLandInput;
    expect(checkUnconditionalExemption(inh(), "farmland").reason).toBe("jongjoong_or_inherit_urban_farmland");
    expect(checkUnconditionalExemption(inh(true), "farmland").isExempt).toBe(false);
  });

  it("종중 2005.12.31. 이전 취득: 어느 쪽이든 의제 성립 — 도시지역이면 ③4호 가목, 개발제한구역 안이면 §168의8③6호", () => {
    const jj = (gb?: boolean) =>
      ({ ...farm("general_residential", gb), unconditionalExemption: { isJongjoongOwned: true, jongjoongAcquisitionDate: d("2000-01-01") } }) as NonBusinessLandInput;
    const urban = checkUnconditionalExemption(jj(), "farmland");
    const gbIn = checkUnconditionalExemption(jj(true), "farmland");
    expect(urban.isExempt).toBe(true);
    expect(gbIn.isExempt).toBe(true);
    expect(urban.reason).toBe("jongjoong_or_inherit_urban_farmland");
    expect(gbIn.reason).not.toBe("jongjoong_or_inherit_urban_farmland");
  });
});
