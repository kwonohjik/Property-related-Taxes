/**
 * MHS2612-MS-05 (P-07-f) — 양도 주택의 정비구역·사업시행구역 「모름」(9호 단서 3상태) + 12호 가목 4) 괄호(도시형 생활주택인 아파트).
 *
 * | # | 주장 |
 * |---|---|
 * | Z1 | 2주택 · 양도 주택 9천만 · `redevelopmentZoneUnknown` → 9호 배제 없음 · 중과 · 경고 1건(§167의10①9호 단서) |
 * | Z2 | 같은 시료 미전송(undefined) → 종전 그대로 `low_price_two_house`(「정비구역 아님」) · 경고 없음 |
 * | Z3 | 같은 시료 `isRedevelopmentZone: true` → 중과(「예」) · 「모름」 경고 없음 · `isRedevelopmentZone: false` → 배제(「아니오」) |
 * | Z4 | 주택 1 + 조합원입주권 1 세대 → 근거는 §167의11①9호 단서 |
 * | Z5 | 1억 + 1원(범위 밖) · 양도 당시 기준시가 0(기존 「판정 불가」 경고) → 「모름」 경고 없음 |
 * | Z6 | 배제 확정(사원용 10년 이상)이면 「모름」 경고 없음 · 비조정 양도는 9호 전에 반환 |
 * | G1~G4 | 12호 가목 4) — 아파트이면 불성립 · 도시형 생활주택인 아파트는 아파트에서 제외(성립) |
 * | N1 | `formatSmallNewHouseDetail` — 준공일·준공 후 미분양을 근거 문구에 더한다 |
 */
import { describe, it, expect } from "vitest";
import { determineMultiHouseSurcharge } from "@/lib/tax-engine/multi-house-surcharge";
import type { HouseInfo } from "@/lib/tax-engine/multi-house-surcharge";
import { formatSmallNewHouseDetail, isSmallNewHouseSpecial } from "@/lib/tax-engine/multi-house-surcharge-12ho";
import { MULTI_HOUSE } from "@/lib/tax-engine/legal-codes/transfer";
import { defaultRules, mockRegulatedHistory, suspensionNone, makeHouse, makeInput } from "../_helpers/multi-house-mock";

const GANGNAM = "11680";
const SEOCHO = "11650";
const ZONE_WARN = "정비구역·사업시행구역에 소재하는지 확인되지 않아";
const TD = "2026-08-01"; // 한시배제 창(~2026-05-09) 밖

const selling = (over: Partial<HouseInfo> = {}): HouseInfo =>
  makeHouse("sell", { regionCode: GANGNAM, acquisitionDate: new Date("2015-01-01"), officialPrice: 90_000_000, ...over });
const other = (): HouseInfo =>
  makeHouse("h2", { regionCode: SEOCHO, acquisitionDate: new Date("2016-01-01"), officialPrice: 500_000_000 });
const presale = () => ({
  id: "p1",
  type: "presale_right" as const,
  acquisitionDate: new Date("2022-03-01"),
  region: "capital" as const,
  regionCriteria: "REGION" as const,
  rightValue: 500_000_000,
});

const run = (houses: HouseInfo[], over: Parameters<typeof makeInput>[1] = {}) =>
  determineMultiHouseSurcharge(
    makeInput(houses, { sellingHouseId: "sell", transferDate: new Date(TD), ...over }),
    defaultRules,
    mockRegulatedHistory,
    suspensionNone,
    true,
  );
const zoneWarns = (r: { warnings: string[] }) => r.warnings.filter((w) => w.includes(ZONE_WARN));

describe("MS-05 엔진 — 9호 단서 「모름」", () => {
  it("[Z1] 「모름」 → 9호 배제 없음 · 중과 · 경고 1건(§167의10①9호 단서)", () => {
    const r = run([selling({ redevelopmentZoneUnknown: true }), other()]);
    expect(r.exclusionReasons.map((e) => e.type)).not.toContain("low_price_two_house");
    expect(r.surchargeApplicable).toBe(true);
    expect(zoneWarns(r)).toHaveLength(1);
    expect(zoneWarns(r)[0]).toContain(`${MULTI_HOUSE.TWO_HOUSE_SMALL_HOUSE} 단서`);
  });

  it("[Z2] 미전송(undefined)은 종전 그대로 「정비구역 아님」 — 9호 배제 · 경고 없음", () => {
    const r = run([selling(), other()]);
    expect(r.exclusionReasons.map((e) => e.type)).toContain("low_price_two_house");
    expect(r.surchargeApplicable).toBe(false);
    expect(zoneWarns(r)).toEqual([]);
  });

  it("[Z3] 「예」(true) → 중과 · 경고 없음 / 「아니오」(false) → 배제", () => {
    const yes = run([selling({ isRedevelopmentZone: true }), other()]);
    expect(yes.surchargeApplicable).toBe(true);
    expect(zoneWarns(yes)).toEqual([]);
    const no = run([selling({ isRedevelopmentZone: false }), other()]);
    expect(no.exclusionReasons.map((e) => e.type)).toContain("low_price_two_house");
  });

  it("[Z4] 주택 1 + 조합원입주권 1 세대 — 근거는 §167의11①9호 단서", () => {
    const r = run([selling({ redevelopmentZoneUnknown: true })], { presaleRights: [presale()] });
    expect(r.effectiveHouseCount).toBe(2);
    expect(r.surchargeApplicable).toBe(true);
    expect(zoneWarns(r)).toHaveLength(1);
    expect(zoneWarns(r)[0]).toContain(`${MULTI_HOUSE.HOUSE_RIGHT_ONE_EACH_SMALL_HOUSE} 단서`);
    expect(zoneWarns(r)[0]).not.toContain(MULTI_HOUSE.TWO_HOUSE_SMALL_HOUSE);
  });

  it("[Z5] 1억 + 1원은 범위 밖 · 기준시가 0은 기존 「판정 불가」 경고만", () => {
    const over = run([selling({ redevelopmentZoneUnknown: true, officialPrice: 100_000_001 }), other()]);
    expect(zoneWarns(over)).toEqual([]);
    const edge = run([selling({ redevelopmentZoneUnknown: true, officialPrice: 100_000_000 }), other()]);
    expect(zoneWarns(edge)).toHaveLength(1);
    const zero = run([selling({ redevelopmentZoneUnknown: true, officialPrice: 0 }), other()]);
    expect(zoneWarns(zero)).toEqual([]);
    expect(zero.warnings.some((w) => w.includes("양도 당시 기준시가가 입력되지 않아"))).toBe(true);
  });

  it("[Z6] 배제 확정(사원용 10년 이상)이면 「모름」 경고 없음", () => {
    const r = run([selling({ redevelopmentZoneUnknown: true, isEmployeeHousing: true, freeProvisionYears: 12 }), other()]);
    expect(r.surchargeApplicable).toBe(false);
    expect(zoneWarns(r)).toEqual([]);
  });
});

describe("MS-05 엔진 — 12호 가목 4) 괄호(도시형 생활주택인 아파트)", () => {
  const small = (over: Partial<HouseInfo> = {}): HouseInfo =>
    makeHouse("nh", {
      regionCode: GANGNAM,
      acquisitionDate: new Date("2024-06-01"),
      completionDate: new Date("2024-03-01"),
      acquisitionPrice: 500_000_000,
      exclusiveArea: 50,
      isApartment: false,
      isCapitalArea: true,
      ...over,
    });
  const td = new Date("2026-07-01");

  it("[G1] 아파트 아님 → 성립", () => expect(isSmallNewHouseSpecial(small(), td)).toBe(true));
  it("[G2] 아파트(도시형 생활주택 아님) → 불성립", () => {
    expect(isSmallNewHouseSpecial(small({ isApartment: true }), td)).toBe(false);
    expect(isSmallNewHouseSpecial(small({ isApartment: true, isUrbanLifeHousingApartment: false }), td)).toBe(false);
  });
  it("[G3] 도시형 생활주택인 아파트 → 아파트에서 제외되어 성립", () => {
    expect(isSmallNewHouseSpecial(small({ isApartment: true, isUrbanLifeHousingApartment: true }), td)).toBe(true);
  });
  it("[G4] 아파트 아님 + 도시형 표지(모순 입력)도 성립 — 괄호는 아파트일 때만 읽는다", () => {
    expect(isSmallNewHouseSpecial(small({ isApartment: false, isUrbanLifeHousingApartment: true }), td)).toBe(true);
  });
});

describe("MS-05 엔진 — 양도 주택 12호 나목(수도권 밖 준공 후 미분양, P-07-V10 첫 실측)", () => {
  // 양도 주택이 수도권 밖이면서 양도일 현재 조정대상지역인 구성은 코드 판정으로는 만들 수 없다(비수도권 조정대상지역 없음) —
  // 법정동코드 없이 `isRegulatedFallback`(조정 토글)로 엔진 backstop 경로를 직접 본다.
  const unsold = (over: Partial<HouseInfo> = {}): HouseInfo =>
    makeHouse("sell", {
      region: "non_capital",
      isCapitalArea: false,
      acquisitionDate: new Date("2025-03-01"),
      acquisitionPrice: 500_000_000,
      exclusiveArea: 85,
      isUnsoldNewHouse: true,
      isApartment: true,
      ...over,
    });
  const runFallback = (selling: HouseInfo) =>
    determineMultiHouseSurcharge(
      makeInput([selling, other(), makeHouse("h3", { regionCode: GANGNAM, acquisitionDate: new Date("2016-01-01") })], { sellingHouseId: "sell", transferDate: new Date(TD) }),
      defaultRules,
      mockRegulatedHistory,
      suspensionNone,
      true,
    );

  it("[V10-1] 나목 성립(85㎡ · 6억 이하 · 미분양) → 양도 주택이 주택 수에서 빠진다(small_new_house) · detail에 준공 후 미분양", () => {
    const r = runFallback(unsold());
    expect(r.excludedHouses.map((e) => e.reason)).toContain("small_new_house");
    expect(r.excludedHouses.find((e) => e.reason === "small_new_house")?.detail).toBe(
      "소형 신축/미분양 특례 (전용 85㎡, 취득가 500,000,000, 준공 후 미분양)",
    );
  });
  it("[V10-2] 나목 경계 — 86㎡·미분양 아님은 불성립", () => {
    expect(runFallback(unsold({ exclusiveArea: 86 })).excludedHouses.map((e) => e.reason)).not.toContain("small_new_house");
    expect(runFallback(unsold({ isUnsoldNewHouse: false })).excludedHouses.map((e) => e.reason)).not.toContain("small_new_house");
  });
});

describe("MS-05 formatSmallNewHouseDetail — 준공일·준공 후 미분양", () => {
  it("[N1] 준공일 · 준공 후 미분양을 근거 문구에 더한다(없으면 생략)", () => {
    expect(formatSmallNewHouseDetail({ exclusiveArea: 59, acquisitionPrice: 500_000_000 })).toBe(
      "소형 신축/미분양 특례 (전용 59㎡, 취득가 500,000,000)",
    );
    expect(
      formatSmallNewHouseDetail({ exclusiveArea: 59, acquisitionPrice: 500_000_000, completionDate: new Date("2024-03-01") }),
    ).toBe("소형 신축/미분양 특례 (전용 59㎡, 취득가 500,000,000, 준공일 2024-03-01)");
    expect(
      formatSmallNewHouseDetail({ exclusiveArea: 85, acquisitionPrice: 500_000_000, isUnsoldNewHouse: true }),
    ).toBe("소형 신축/미분양 특례 (전용 85㎡, 취득가 500,000,000, 준공 후 미분양)");
  });
});
