/**
 * anchor — MHS2612-MS-23 · 소득세법 시행령 §167의3④ 사원용주택(4호) 의제는 「양도일 현재 무상 제공 중」일 때만.
 *
 * 종전 엔진은 무상 제공 기간 < 10년이면 제공 상태를 묻지 않고 ④ 의제를 줬다(제공을 그만둔 주택도 10호 배제 → 세액 과소).
 * 「모름」(상태 없음) = 혜택 불성립이다. 10년 이상 경로는 그대로(O-18 기본안).
 */
import { describe, it, expect } from "vitest";
import { determineMultiHouseSurcharge } from "@/lib/tax-engine/multi-house-surcharge";
import { defaultRules, mockRegulatedHistory, suspensionNone, makeHouse, makeInput } from "../_helpers/multi-house-mock";

const TD = new Date("2024-06-01");
type Over = Parameters<typeof makeHouse>[1];
function run(other: Over) {
  const houses = [makeHouse("h1", { regionCode: "11680" }), makeHouse("h2", other)];
  return determineMultiHouseSurcharge(
    makeInput(houses, { sellingHouseId: "h1", transferDate: TD }),
    defaultRules,
    mockRegulatedHistory,
    suspensionNone,
    true,
  );
}

describe("MHS2612-MS-23 사원용 ④ 의제 — 양도일 현재 무상 제공 중", () => {
  it("MS23-E1 3년 · 제공 중 → ④ 의제(배제)", () => {
    const r = run({ isEmployeeHousing: true, freeProvisionYears: 3, employeeHousingInUse: true });
    expect(r.surchargeApplicable).toBe(false);
    expect(r.warnings.some((w) => /§167의3⑤/.test(w))).toBe(true);
  });
  it("MS23-E2 3년 · 상태 없음(모름) → 불성립(중과 유지)", () => {
    expect(run({ isEmployeeHousing: true, freeProvisionYears: 3 }).surchargeApplicable).toBe(true);
  });
  it("MS23-E3 3년 · 제공 중 아님(false) → 불성립", () => {
    expect(run({ isEmployeeHousing: true, freeProvisionYears: 3, employeeHousingInUse: false }).surchargeApplicable).toBe(true);
  });
  it("MS23-E4 12년 · 상태 없음 → 10년 이상 경로 그대로 배제(O-18)", () => {
    expect(run({ isEmployeeHousing: true, freeProvisionYears: 12 }).surchargeApplicable).toBe(false);
  });
  it("MS23-E5 정확히 10년 · 상태 없음 → 10년 이상 경로", () => {
    expect(run({ isEmployeeHousing: true, freeProvisionYears: 10 }).surchargeApplicable).toBe(false);
  });
  it("MS23-E6 9.99년 · 제공 중 → ④ 의제 + 사유 문구에 「양도일 현재 무상 제공 중」", () => {
    const r = run({ isEmployeeHousing: true, freeProvisionYears: 9.99, employeeHousingInUse: true });
    expect(r.surchargeApplicable).toBe(false);
    expect(r.exclusionReasons.some((e) => e.detail.includes("양도일 현재 무상 제공 중"))).toBe(true);
  });
  it("MS23-E7 어린이집 대조 — 3년 · 사용 중 → 배제 / 종료(6개월 지남) → 중과 (같은 규약, 사원용만 바뀐 것)", () => {
    expect(run({ isDayCareCenter: true, dayCareOperationYears: 3, dayCareInUse: true }).surchargeApplicable).toBe(false);
    expect(run({ isDayCareCenter: true, dayCareOperationYears: 3, dayCareEndDate: new Date("2020-01-01") }).surchargeApplicable).toBe(true);
  });
});
