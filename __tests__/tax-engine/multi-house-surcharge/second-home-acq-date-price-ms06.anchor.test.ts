/**
 * MHS2612-MS-06 (P-07-e) — 인구감소지역 세컨드홈(영 §167의3①12호 다·라목) 가액 한도는 「해당 주택 취득일 현재」 기준시가다.
 * 종전 엔진은 양도일 현재 공시가격(`officialPrice`)으로 한도를 판정했다.
 *
 * 「모름 = 혜택 불성립 + 확인 필요」 — 취득일 현재 칸이 비면 산입하고, 중과가 남는 경로(Step 6 `!isExcluded`)에서만 경고한다.
 *
 * | # | 강화 양도일 공시 / 취득일 현재 | 기대 |
 * |---|---|---|
 * | 1 | 4.1억 / 3.9억 | 불산입(한도 안) → 주택 수 2 |
 * | 2 | 3.9억 / 비움 | 산입 → 주택 수 3 + 경고 |
 * | 3 | 3.9억 / 4.1억 | 산입 → 주택 수 3 |
 * | 4 | — / 정확히 4억 | 불산입(「초과하지 않을 것」) · 4억+1원 산입 |
 * | 6 | 양도 주택 자신 · 비조정 양도 · 취득일 현재 비움 | 산입 · 경고 없음 |
 * | 6b | 비조정 양도 + 다른 행 세컨드홈 후보 · 비움 | 산입 · 경고 없음 |
 * | 6c | 조정 양도 + 비움 + 양도 주택 4호 배제 확정 | 경고 없음 |
 * | 6d | 양도 주택 자신이 후보 · 조정 · 중과 잔존 | 산입 · 「이 화면은 …」 경고 |
 * | 7 | 같은 시·군·구에 취득 전 보유 주택(2호 불충족) + 취득일 현재 비움 | 산입 · 2호 문구만, 확인 필요 경고 없음(결론이 2호로 확정) |
 * | 7b | 같은 시·군·구 보유 주택 없음 + 비움 | 산입 · 확인 필요 경고 1건(#2와 같음) |
 */
import { describe, it, expect, vi } from "vitest";
// 가상 — 강릉시(51150)가 조정대상지역(6d: 양도 주택 자신이 세컨드홈 + 조정지역 시료).
vi.mock("@/lib/tax-engine/data/regulated-areas", async (importOriginal) => {
  const actual = await importOriginal<typeof import("@/lib/tax-engine/data/regulated-areas")>();
  return {
    ...actual,
    isRegulatedByBjdCode: (code: string, date: string, inDistrict?: boolean) =>
      code.startsWith("51150")
        ? { isRegulated: true, confidence: "high" as const, basis: "가상 지정(테스트)" }
        : actual.isRegulatedByBjdCode(code, date, inDistrict),
  };
});
import { determineMultiHouseSurcharge, type HouseInfo } from "@/lib/tax-engine/multi-house-surcharge";
import { defaultRules, mockRegulatedHistory, suspensionNone, makeHouse, makeInput } from "../_helpers/multi-house-mock";

const GANGNAM = "11680";
const SEOCHO = "11650";
const GANGHWA = "28710"; // 인천 강화군 — 인구감소지역(수도권 접경)
const GANGNEUNG = "51150"; // 강릉시 — 인구감소관심지역
const TD = new Date("2026-12-01");
const WARN_OTHER = "취득일 현재 기준시가가 입력되지 않아";
const WARN_SELF = "이 화면은 취득일 현재 기준시가를 받지 않아";

const regulated = {
  ...mockRegulatedHistory,
  regions: [...mockRegulatedHistory.regions, { code: GANGNEUNG, name: "강릉(가상)", designations: [{ designatedDate: "2025-01-01", releasedDate: null }] }],
};

const gangnam = () => makeHouse("gn", { regionCode: GANGNAM, acquisitionDate: new Date("2015-01-01"), officialPrice: 500_000_000 });
const seocho = () => makeHouse("sc", { regionCode: SEOCHO, acquisitionDate: new Date("2016-01-01"), officialPrice: 500_000_000 });
const ganghwa = (officialPrice: number, acq?: number) =>
  makeHouse("gh", {
    regionCode: GANGHWA,
    isPopulationDeclineArea: true,
    populationAreaType: "decline",
    isCapitalArea: true,
    acquisitionDate: new Date("2026-03-01"),
    officialPrice,
    ...(acq !== undefined ? { acquisitionOfficialPrice: acq } : {}),
  });

const run = (houses: HouseInfo[], selling = "gn", transferDate = TD) =>
  determineMultiHouseSurcharge(makeInput(houses, { sellingHouseId: selling, transferDate }), defaultRules, regulated, suspensionNone, true);
const warns = (r: { warnings: string[] }, s: string) => r.warnings.filter((w) => w.includes(s));

describe("MHS2612-MS-06 다·라목 가액 기준일 = 취득일 현재", () => {
  it("[#1] 양도일 공시 4.1억 / 취득일 현재 3.9억 → 불산입 (주택 수 2)", () => {
    const r = run([gangnam(), seocho(), ganghwa(410_000_000, 390_000_000)]);
    expect(r.effectiveHouseCount).toBe(2);
    expect(r.excludedHouses.map((e) => e.reason)).toContain("population_decline_second_home");
    expect(warns(r, WARN_OTHER)).toHaveLength(0);
  });

  it("[#2] 양도일 공시 3.9억 / 취득일 현재 비움 → 산입 (주택 수 3) + 확인 필요", () => {
    const r = run([gangnam(), seocho(), ganghwa(390_000_000)]);
    expect(r.effectiveHouseCount).toBe(3);
    expect(r.excludedHouses.map((e) => e.reason)).not.toContain("population_decline_second_home");
    expect(warns(r, WARN_OTHER)).toHaveLength(1);
  });

  it("[#3] 양도일 공시 3.9억 / 취득일 현재 4.1억 → 산입 (주택 수 3)", () => {
    const r = run([gangnam(), seocho(), ganghwa(390_000_000, 410_000_000)]);
    expect(r.effectiveHouseCount).toBe(3);
  });

  it("[#4] 취득일 현재 정확히 4억 → 불산입 / 4억+1원 → 산입", () => {
    expect(run([gangnam(), seocho(), ganghwa(900_000_000, 400_000_000)]).effectiveHouseCount).toBe(2);
    expect(run([gangnam(), seocho(), ganghwa(390_000_000, 400_000_001)]).effectiveHouseCount).toBe(3);
  });

  it("[#6] 양도 주택 자신 · 비조정 양도 · 비움 → 산입, 경고 없음 (Step 4 조기 반환)", () => {
    const r = run([gangnam(), seocho(), ganghwa(390_000_000)], "gh");
    expect(r.effectiveHouseCount).toBe(3);
    expect(r.warnings.filter((w) => w.includes("취득일 현재 기준시가"))).toHaveLength(0);
  });

  it("[#6b] 비조정 양도 + 다른 행 후보 · 비움 → 경고 없음", () => {
    const nonReg = makeHouse("nr", { regionCode: "47130", acquisitionDate: new Date("2014-01-01"), officialPrice: 500_000_000 });
    const r = run([nonReg, seocho(), ganghwa(390_000_000)], "nr");
    expect(warns(r, WARN_OTHER)).toHaveLength(0);
  });

  it("[#6c] 조정 양도 + 비움 + 양도 주택 4호 배제 확정 → 경고 없음", () => {
    const emp = { ...gangnam(), isEmployeeHousing: true, employeeHousingInUse: true, freeProvisionYears: 12 } as HouseInfo;
    const r = run([emp, seocho(), ganghwa(390_000_000)]);
    expect(r.surchargeApplicable).toBe(false);
    expect(warns(r, WARN_OTHER)).toHaveLength(0);
  });

  it("[#6d] 양도 주택 자신이 후보 · 조정 · 비움 → 산입 + 안전망 경고", () => {
    const self = makeHouse("sh", {
      regionCode: GANGNEUNG, isPopulationDeclineArea: true, populationAreaType: "interest",
      acquisitionDate: new Date("2026-01-15"), officialPrice: 300_000_000,
    });
    const o = [makeHouse("o0", { regionCode: SEOCHO, acquisitionDate: new Date("2010-01-01") }), makeHouse("o1", { regionCode: "11710", acquisitionDate: new Date("2011-01-01") })];
    const r = run([self, ...o], "sh", new Date("2026-11-10"));
    expect(r.surchargeApplicable).toBe(true);
    expect(r.exclusionReasons.some((e) => e.type === "population_decline_second_home")).toBe(false);
    expect(warns(r, WARN_SELF)).toHaveLength(1);
  });

  // MHS2612-MS-06 — 2호(같은 시·군·구)로 불충족이 확정된 행은 가액을 몰라도 결론이 같다 → 「판정 못함」 경고를 붙이지 않는다.
  it("[#7] 같은 시·군·구 취득 전 보유 주택 + 취득일 현재 비움 → 산입 · 2호 문구만, 확인 필요 경고 없음", () => {
    const prior = makeHouse("gp", { regionCode: GANGHWA, acquisitionDate: new Date("2020-05-01"), officialPrice: 200_000_000 });
    const r = run([gangnam(), seocho(), prior, ganghwa(390_000_000)]);
    expect(r.effectiveHouseCount).toBe(4);
    expect(warns(r, "다·라목 2호")).toHaveLength(1);
    expect(warns(r, WARN_OTHER)).toHaveLength(0);
  });

  it("[#7b] 같은 시·군·구 보유 주택 없음 + 비움 → 확인 필요 경고 1건 (#7의 짝)", () => {
    const r = run([gangnam(), seocho(), ganghwa(390_000_000)]);
    expect(warns(r, "다·라목 2호")).toHaveLength(0);
    expect(warns(r, WARN_OTHER)).toHaveLength(1);
  });
});
