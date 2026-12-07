/**
 * MHS2612-P11D (P-11-d · D-13 · 검토 P-11-L01) — 전용면적 미입력을 0㎡로 읽어 12호 가·나목이 성립하던 결함.
 *
 * 「모름 = 혜택 불성립 + 확인 필요」. 면적이 없으면(없음·0) 특례를 적용하지 않고 주택 수에 산입하며, 명부 행에는
 * 확인 필요 경고를 단다. 면적이 있고 요건을 못 채운 경우(61㎡)는 확인 필요 대상이 아니다.
 *
 * | # | 주장 |
 * |---|---|
 * | MA-1 | 서초 소형 신축 행 면적 미입력 · 2026-06-01 → 산입(eff=2) · 중과 2주택 · 경고 1건 |
 * | MA-2 | 같은 시료 · 2025-06-01 → 한시 유예(가목 아닌 유예) · 경고 1건 |
 * | MA-3 | 59㎡ → 특례 성립(주택 수 제외) · 경고 없음 |
 * | MA-4 | 61㎡ → 산입 · 중과 · 경고 없음 |
 * | MA-5 | 양도 주택 자체가 면적 없는 소형 신축 → backstop 배제 없음 · 경고 1건 |
 * | MA-8 | `calculateTransferTax`(fallback 세율) — 면적 미입력 세액·장특·유형 = 61㎡와 같고 59㎡와 다르다 |
 * | MA-9 | 면적 미입력 + 12호 다목 세컨드홈 배제가 겹침 → 산입이 아니므로 경고 없음 |
 * | MA-7 | 나목 경계 — 면적 미입력이면 불성립 · 85㎡ 성립 · 86㎡ 불성립 |
 */
import { describe, it, expect } from "vitest";
import { determineMultiHouseSurcharge } from "@/lib/tax-engine/multi-house-surcharge";
import { isSmallNewHouseSpecial } from "@/lib/tax-engine/multi-house-surcharge";
import type { HouseInfo } from "@/lib/tax-engine/multi-house-surcharge";
import { isSmallNewHouseAreaMissing } from "@/lib/tax-engine/multi-house-surcharge-12ho";
import { calculateTransferTax } from "@/lib/tax-engine/transfer-tax";
import { loadFallbackTransferRates } from "@/lib/db/tax-rates";
import { baseTransferInput } from "../_helpers/mock-rates";
import { defaultRules, mockRegulatedHistory, suspensionNone, suspensionActive, makeHouse, makeInput } from "../_helpers/multi-house-mock";

const GANGNAM = "11680";
const SEOCHO = "11650";
const WARN = "전용면적이 없어 소형 신축·준공 후 미분양 특례";

const seoCho = (area: number | undefined): HouseInfo =>
  makeHouse("sc", {
    regionCode: SEOCHO,
    acquisitionDate: new Date("2024-03-01"),
    completionDate: new Date("2024-03-01"),
    acquisitionPrice: 500_000_000,
    isApartment: false,
    exclusiveArea: area,
    isCapitalArea: true,
  });
const gangnam = (): HouseInfo =>
  makeHouse("gn", { regionCode: GANGNAM, acquisitionDate: new Date("2015-01-01"), acquisitionPrice: 300_000_000 });

const run = (houses: HouseInfo[], transferDate: string, selling = "gn", suspended = false) =>
  determineMultiHouseSurcharge(
    makeInput(houses, { sellingHouseId: selling, transferDate: new Date(transferDate) }),
    defaultRules,
    mockRegulatedHistory,
    suspended ? suspensionActive : suspensionNone,
    true,
  );
const areaWarns = (r: { warnings: string[] }) => r.warnings.filter((w) => w.includes(WARN));

describe("P-11-d 명부 행 전용면적 미입력 × 12호 가·나목", () => {
  it("[MA-1] 면적 미입력 · 2026-06-01 → 서초 행 산입(eff=2) · 중과 · 경고 1건", () => {
    const r = run([gangnam(), seoCho(undefined)], "2026-06-01");
    expect(r.effectiveHouseCount).toBe(2);
    expect(r.excludedHouses.map((e) => e.reason)).not.toContain("small_new_house");
    expect(r.surchargeApplicable).toBe(true);
    expect(areaWarns(r)).toHaveLength(1);
  });

  it("[MA-1b] 면적 0도 미입력으로 본다", () => {
    const r = run([gangnam(), seoCho(0)], "2026-06-01");
    expect(r.effectiveHouseCount).toBe(2);
    expect(areaWarns(r)).toHaveLength(1);
  });

  it("[MA-2] 면적 미입력 · 2025-06-01(한시 유예 활성) → 중과 아님(유예) · 경고 1건 · 주택 수 2", () => {
    const r = run([gangnam(), seoCho(undefined)], "2025-06-01", "gn", true);
    expect(r.effectiveHouseCount).toBe(2);
    expect(r.isSurchargeSuspended).toBe(true);
    expect(areaWarns(r)).toHaveLength(1);
  });

  it("[MA-3] 대조 59㎡ → 특례 성립 · 주택 수 1 · 경고 없음", () => {
    const r = run([gangnam(), seoCho(59)], "2026-06-01");
    expect(r.effectiveHouseCount).toBe(1);
    expect(r.surchargeApplicable).toBe(false);
    expect(areaWarns(r)).toEqual([]);
  });

  it("[MA-4] 대조 61㎡ → 산입 · 중과 · 경고 없음(면적이 있고 요건을 못 채움)", () => {
    const r = run([gangnam(), seoCho(61)], "2026-06-01");
    expect(r.effectiveHouseCount).toBe(2);
    expect(r.surchargeApplicable).toBe(true);
    expect(areaWarns(r)).toEqual([]);
  });

  it("[MA-5] 양도 주택 자체가 면적 없는 소형 신축 → 12호 배제 없음 · 주택 수 산입 · 경고 1건", () => {
    const selling = { ...seoCho(undefined), id: "sc" };
    const others = [gangnam(), makeHouse("o2", { regionCode: "11710", acquisitionDate: new Date("2016-01-01") })];
    const r = run([selling, ...others], "2026-06-01", "sc");
    expect(r.exclusionReasons.map((e) => e.type)).not.toContain("small_new_house");
    expect(r.effectiveHouseCount).toBe(3);
    expect(areaWarns(r)).toHaveLength(1);
  });

  it("[MA-7] 나목 경계 — 비수도권 준공 후 미분양: 미입력 불성립 · 85㎡ 성립 · 86㎡ 불성립", () => {
    const unsold = (area: number | undefined) =>
      makeHouse("u", {
        acquisitionDate: new Date("2025-03-01"),
        acquisitionPrice: 500_000_000,
        isApartment: true,
        isCapitalArea: false,
        region: "non_capital",
        isUnsoldNewHouse: true,
        exclusiveArea: area,
      });
    const td = new Date("2026-06-01");
    expect(isSmallNewHouseSpecial(unsold(undefined), td)).toBe(false);
    expect(isSmallNewHouseSpecial(unsold(85), td)).toBe(true);
    expect(isSmallNewHouseSpecial(unsold(86), td)).toBe(false);
    expect(isSmallNewHouseAreaMissing(unsold(undefined), td)).toBe(true);
    expect(isSmallNewHouseAreaMissing(unsold(86), td)).toBe(false);
  });

  // MHS2612-P11D — 세액 anchor: 강남 양도(2010-06-01 취득·15억·취득가 3억) + 서초 명부 행(2024-03-01 취득·준공·5억·비아파트)
  describe("[MA-8] calculateTransferTax(fallback 세율)", () => {
    const sell = {
      id: "gn", acquisitionDate: new Date("2010-06-01"), officialPrice: 900_000_000, region: "capital", regionCode: "1168010100",
      isInherited: false, isLongTermRental: false, isApartment: true, isOfficetel: false, isUnsoldHousing: false,
    };
    const tax = (area: number | undefined, td: string) => {
      const sc = {
        id: "sc", acquisitionDate: new Date("2024-03-01"), completionDate: new Date("2024-03-01"), acquisitionPrice: 500_000_000,
        officialPrice: 900_000_000, region: "capital", regionCode: "1165010100", isInherited: false, isLongTermRental: false,
        isApartment: false, isOfficetel: false, isUnsoldHousing: false, exclusiveArea: area,
      };
      const i = baseTransferInput({
        transferPrice: 1_500_000_000, acquisitionPrice: 300_000_000, acquisitionDate: new Date("2010-06-01"), transferDate: new Date(td),
        isRegulatedArea: true, isOneHousehold: false, householdHousingCount: 2, sellingHouseId: "gn", houses: [sell, sc],
      } as never);
      const r = calculateTransferTax(i, loadFallbackTransferRates(i.transferDate));
      const ev = r.multiHouseSurchargeEvaluation;
      return { totalTax: r.totalTax, ltd: r.longTermHoldingDeduction, type: ev?.surchargeType, eff: ev?.effectiveHouseCount, suspended: ev?.isSurchargeSuspended };
    };

    it("2026-06-01 — 미입력 = 61㎡ = 중과 2주택·장특 0·520,228,500 / 59㎡ = 중과 없음 347,391,000", () => {
      const missing = tax(undefined, "2026-06-01");
      expect(missing).toEqual({ totalTax: 520_228_500, ltd: 0, type: "multi_house_2", eff: 2, suspended: false });
      expect(missing).toEqual(tax(61, "2026-06-01"));
      expect(tax(59, "2026-06-01")).toEqual({ totalTax: 347_391_000, ltd: 360_000_000, type: "none", eff: 1, suspended: false });
    });

    it("2025-06-01(한시 유예) — 미입력 = 61㎡: 유예 · 세액 347,391,000 불변", () => {
      const missing = tax(undefined, "2025-06-01");
      expect(missing.suspended).toBe(true);
      expect(missing.totalTax).toBe(347_391_000);
      expect(missing).toEqual(tax(61, "2025-06-01"));
    });
  });

  it("[MA-9] 면적 미입력 + 비수도권 인구감소지역 세컨드홈(다목) 배제 → 산입이 아니므로 면적 경고 없음", () => {
    const pd = makeHouse("pd", {
      regionCode: "51770",
      region: "non_capital",
      isCapitalArea: false,
      isPopulationDeclineArea: true,
      populationAreaType: "decline",
      acquisitionDate: new Date("2026-03-01"),
      completionDate: new Date("2026-02-01"),
      acquisitionPrice: 200_000_000,
      officialPrice: 350_000_000,
      acquisitionOfficialPrice: 350_000_000, // MHS2612-MS-06
      isApartment: false,
      exclusiveArea: undefined,
    });
    const r = run([gangnam(), pd], "2026-06-01");
    expect(isSmallNewHouseAreaMissing(pd, new Date("2026-06-01"))).toBe(true);
    expect(r.excludedHouses.map((e) => e.reason)).toContain("population_decline_second_home");
    expect(areaWarns(r)).toEqual([]);
  });
});
