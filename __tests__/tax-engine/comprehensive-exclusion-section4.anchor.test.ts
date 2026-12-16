/**
 * anchor — 종부령 §4① 사원용주택등 합산배제 (사원용 1호 · 미분양 3호 · 등록문화유산 8호 · 노인복지 12호 · 종교단체 6호 삭제).
 * 법령 근거: 영 §4①(시행 2021.2.17.·2022.8.2.·2023.2.28.·2025.2.28.·2026.2.27. 시행본) · 규칙 §2의3·§4 (KoreanLaw MCP 조회 2026-12-16).
 * 엔진: lib/tax-engine/comprehensive-exclusion-other.ts · 화면 파이프라인: comprehensive.route.section4.anchor.test.ts
 */
import { describe, it, expect } from "vitest";
import { validateOtherExclusion, applyAggregationExclusion } from "@/lib/tax-engine/comprehensive-exclusion";
import { COMPREHENSIVE_EXCL as E } from "@/lib/tax-engine/legal-codes";
import type { ExclusionType, OtherExclusionInput, PropertyForExclusion } from "@/lib/tax-engine/types/comprehensive.types";

const D = (s: string) => new Date(`${s}T00:00:00.000Z`);
const prop = (type: ExclusionType, over: Partial<PropertyForExclusion> = {}): PropertyForExclusion => ({
  propertyId: "p",
  assessedValue: 500_000_000,
  area: 100,
  location: "metro",
  exclusionType: type,
  ...over,
});
const run = (type: ExclusionType, info: OtherExclusionInput, asmt: string, over: Partial<PropertyForExclusion> = {}) =>
  validateOtherExclusion(prop(type, over), type, info, D(asmt));

describe("사원용 주택 — 영 §4①1호 · 규칙 §2의3", () => {
  const ok: OtherExclusionInput = { isProvidedToEmployee: true, employeeDepositWon: 0, employeeExcludedRelation: false };
  const emp = (info: OtherExclusionInput, asmt: string, over: Partial<PropertyForExclusion> = {}) => run("employee_housing", info, asmt, over);

  it("E1 국민주택규모(85㎡)를 넘어도 공시가격 6억 이하면 성립 (「이거나」)", () => {
    const r = emp(ok, "2025-06-01", { area: 100, assessedValue: 500_000_000 });
    expect(r.isExcluded).toBe(true);
    expect(r.reason).toBe(E.EMPLOYEE_HOUSING);
  });
  it("E2 85㎡ 초과 + 공시가격 6억 초과 → 불성립", () => {
    const r = emp(ok, "2025-06-01", { area: 100, assessedValue: 700_000_000 });
    expect(r.isExcluded).toBe(false);
    expect(r.failReasons).toContain(E.EMPLOYEE_SIZE_PRICE_EXCEEDED);
  });
  it("E3 공시가격이 9억이어도 85㎡ 이하면 성립 (면적만 충족)", () => {
    expect(emp(ok, "2025-06-01", { area: 85, assessedValue: 900_000_000 }).isExcluded).toBe(true);
  });
  it("E4 경계 — 공시가격 정확히 6억은 성립, 6억+1원은 불성립 (85㎡ 초과일 때)", () => {
    expect(emp(ok, "2025-06-01", { area: 100, assessedValue: 600_000_000 }).isExcluded).toBe(true);
    expect(emp(ok, "2025-06-01", { area: 100, assessedValue: 600_000_001 }).isExcluded).toBe(false);
  });
  it("E5 상한은 2021·2022 과세기준일 3억 → 2023부터 6억 (영 제33266호)", () => {
    const over3 = { area: 100, assessedValue: 400_000_000 };
    expect(emp(ok, "2022-06-01", over3).isExcluded).toBe(false);
    expect(emp(ok, "2023-06-01", over3).isExcluded).toBe(true);
    expect(emp(ok, "2022-06-01", { area: 100, assessedValue: 300_000_000 }).isExcluded).toBe(true);
  });
  it("E6 저가 — 보증금이 공시가격의 10% 이하면 성립, 1원 넘으면 불성립 (규칙 §2의3)", () => {
    expect(emp({ ...ok, employeeDepositWon: 50_000_000 }, "2025-06-01").isExcluded).toBe(true);
    const r = emp({ ...ok, employeeDepositWon: 50_000_001 }, "2025-06-01");
    expect(r.isExcluded).toBe(false);
    expect(r.failReasons).toContain(E.EMPLOYEE_NOT_LOW_PRICE);
  });
  it("E7 「모름」은 불성립 + 확인 필요 — 보증금·제외 대상 여부가 비면 각각 사유", () => {
    const r = emp({ isProvidedToEmployee: true }, "2025-06-01");
    expect(r.isExcluded).toBe(false);
    expect(r.failReasons).toEqual([E.EMPLOYEE_DEPOSIT_UNKNOWN, E.EMPLOYEE_RELATION_UNKNOWN]);
  });
  it("E8 제외 대상 종업원(친족·과점주주 등)에게 제공하면 불성립 (단서)", () => {
    const r = emp({ ...ok, employeeExcludedRelation: true }, "2025-06-01");
    expect(r.isExcluded).toBe(false);
    expect(r.reason).toBe(E.EMPLOYEE_EXCLUDED_RELATION);
  });
  it("E9 과세기준일 현재 제공하지 않으면 불성립", () => {
    expect(emp({ ...ok, isProvidedToEmployee: false }, "2025-06-01").reason).toBe(E.EMPLOYEE_NOT_PROVIDED);
  });
  it("E10 면적을 모르면(없음) 면적은 충족으로 세지 않는다 — 공시가격이 상한 이하일 때만 성립", () => {
    expect(emp(ok, "2025-06-01", { area: undefined as unknown as number, assessedValue: 500_000_000 }).isExcluded).toBe(true);
    expect(emp(ok, "2025-06-01", { area: undefined as unknown as number, assessedValue: 900_000_000 }).isExcluded).toBe(false);
  });
});

describe("미분양주택 — 영 §4①3호 · 규칙 §4 (재산세 최초 성립일부터 5년 · 2025 경과조치 6·7년)", () => {
  const base: OtherExclusionInput = { unsoldApprovalKind: "housing_act_15", unsoldBusinessRegistered: true, unsoldBuiltAndOwned: true };
  const unsold = (first: string, asmt: string, extra: OtherExclusionInput = {}) =>
    run("unsold_housing", { ...base, unsoldFirstPropertyTaxDate: D(first), ...extra }, asmt);
  const ok = (first: string, asmt: string) => unsold(first, asmt).isExcluded;

  it("U1 2024 이전은 5년만 — 5주년 당일까지 성립, 그 다음 날 불성립(경계는 확인 필요)", () => {
    expect(ok("2019-06-01", "2024-06-01")).toBe(true);
    expect(unsold("2018-06-01", "2024-06-01").reason).toBe(E.UNSOLD_PERIOD_EXPIRED);
  });
  it("U2 2025 과세기준일 현재 5년 경과·7년 미경과(2019.6.1.) → 7년 — 2026까지 성립, 2027 불성립", () => {
    expect(ok("2019-06-01", "2025-06-01")).toBe(true);
    expect(ok("2019-06-01", "2026-06-01")).toBe(true);
    expect(ok("2019-06-01", "2027-06-01")).toBe(false);
  });
  it("U3 2025 과세기준일 현재 4년 경과·5년 미경과(2020.6.1.) → 6년 — 2026까지 성립, 2027 불성립", () => {
    expect(ok("2020-06-01", "2025-06-01")).toBe(true);
    expect(ok("2020-06-01", "2026-06-01")).toBe(true);
    expect(ok("2020-06-01", "2027-06-01")).toBe(false);
  });
  it("U4 2025 과세기준일 현재 4년 미경과(2021.6.1.)는 경과조치 없이 5년 — 2026 성립, 2027 불성립", () => {
    expect(ok("2021-06-01", "2026-06-01")).toBe(true);
    expect(ok("2021-06-01", "2027-06-01")).toBe(false);
  });
  it("U5 2025 과세기준일 현재 이미 7년 넘게 지난 주택(2017.6.1.)은 경과조치 밖 — 5년 만료", () => {
    expect(unsold("2017-06-01", "2025-06-01").reason).toBe(E.UNSOLD_PERIOD_EXPIRED);
  });
  it("U6 재산세 최초 성립이 2005.1.1. 전이면 불성립", () => {
    expect(unsold("2004-12-31", "2025-06-01").reason).toBe(E.UNSOLD_FIRST_TAX_BEFORE_2005);
    expect(ok("2005-01-01", "2005-06-01")).toBe(true);
  });
  it("U7 사업자등록 없음 · 건축하여 소유하는 미분양 아님은 각각 불성립 사유", () => {
    const r = unsold("2023-06-01", "2025-06-01", { unsoldBusinessRegistered: false, unsoldBuiltAndOwned: false });
    expect(r.failReasons).toEqual([E.UNSOLD_NO_BUSINESS_REGISTRATION, E.UNSOLD_NOT_BUILT_OWNED]);
  });
  it("U8 「모름」 — 값이 비면 불성립 + 확인 필요 사유 1건", () => {
    const r = run("unsold_housing", {}, "2025-06-01");
    expect(r.isExcluded).toBe(false);
    expect(r.failReasons).toEqual([E.UNSOLD_FACTS_UNKNOWN]);
  });
  it("U9 2021~2022 건축허가자 단서 — 주택법 §54 비공급·타인 거주 1년 이상이면 제외, 2023부터는 단서 없음", () => {
    const permit: OtherExclusionInput = { unsoldApprovalKind: "building_act_11", unsoldOccupiedOver1yNotSupplied: true };
    const r = unsold("2021-06-01", "2022-06-01", permit);
    expect(r.failReasons).toContain(E.UNSOLD_PERMIT_OCCUPIED_PRE_2022);
    expect(unsold("2021-06-01", "2023-06-01", permit).isExcluded).toBe(true);
    // 사업계획승인자에는 단서가 없다
    expect(unsold("2021-06-01", "2022-06-01", { unsoldOccupiedOver1yNotSupplied: true }).isExcluded).toBe(true);
    // 건축허가자인데 단서 칸을 모르면 불성립 + 확인 필요
    expect(unsold("2021-06-01", "2022-06-01", { unsoldApprovalKind: "building_act_11" }).failReasons).toContain(E.UNSOLD_FACTS_UNKNOWN);
  });
  it("U10 developer_unsold는 같은 §4①3호 — unsold_housing과 같은 판정", () => {
    const info = { ...base, unsoldFirstPropertyTaxDate: D("2023-06-01") };
    expect(run("developer_unsold", info, "2025-06-01")).toEqual(run("unsold_housing", info, "2025-06-01"));
  });
});

describe("등록문화유산 8호 · 노인복지주택 12호 · 종교단체 6호(삭제)", () => {
  it("H 등록 사실을 확인했을 때만 성립 — 아니오·모름은 불성립", () => {
    expect(run("cultural_heritage", { heritageRegistered: true }, "2025-06-01").reason).toBe(E.CULTURAL_HERITAGE);
    expect(run("cultural_heritage", { heritageRegistered: false }, "2025-06-01").reason).toBe(E.HERITAGE_NOT_REGISTERED);
    expect(run("cultural_heritage", {}, "2025-06-01").reason).toBe(E.HERITAGE_UNKNOWN);
  });
  it("S 설치자 소유를 확인했을 때만 성립", () => {
    expect(run("senior_welfare", { seniorHousingInstaller: true }, "2025-06-01").reason).toBe(E.SENIOR_WELFARE_HOUSING);
    expect(run("senior_welfare", { seniorHousingInstaller: false }, "2025-06-01").reason).toBe(E.SENIOR_NOT_INSTALLER);
    expect(run("senior_welfare", {}, "2025-06-01").reason).toBe(E.SENIOR_UNKNOWN);
  });
  it("R 종교단체(§4①6호)는 2012.2.2. 삭제 — 어떤 입력으로도 불성립", () => {
    const r = run("religious", { heritageRegistered: true }, "2025-06-01");
    expect(r.isExcluded).toBe(false);
    expect(r.reason).toBe(E.RELIGIOUS_HOUSING_REPEALED);
  });
  it("호 번호 인용이 현행 영 §4①과 같다 (사원용 1호 · 미분양 3호 · 어린이집 4호 · 문화유산 8호 · 노인복지 12호)", () => {
    expect(E.EMPLOYEE_HOUSING).toContain("§4①1호");
    expect(E.UNSOLD_HOUSING).toContain("§4①3호");
    expect(E.DAYCARE_HOUSING).toContain("§4①4호");
    expect(E.CULTURAL_HERITAGE).toContain("§4①8호");
    expect(E.SENIOR_WELFARE_HOUSING).toContain("§4①12호");
  });
});

describe("일괄 판정 — otherInfo가 있으면 요건대로 성립한다", () => {
  it("문화유산 주택 1채 — 확인하면 합산배제, 합산배제 금액이 공시가격과 같다", () => {
    const r = applyAggregationExclusion(
      [{ ...prop("cultural_heritage"), otherInfo: { heritageRegistered: true } }],
      D("2025-06-01"),
    );
    expect(r.excludedCount).toBe(1);
    expect(r.totalExcludedValue).toBe(500_000_000);
  });
});
