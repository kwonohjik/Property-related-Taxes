/**
 * anchor — 종부령 §4①4호 어린이집용 주택 · ③ 의무운영기간 충족 간주.
 * 법령 근거: 영 §4(시행 2021.2.17.·2022.2.15.·2026.2.27. 시행본 — KoreanLaw MCP 실독 2026-12-16). 시행규칙 §3(부득이한 사유)은 2006.7.13. 삭제.
 */
import { describe, it, expect } from "vitest";
import { validateOtherExclusion } from "@/lib/tax-engine/comprehensive-exclusion";
import { daycareKindAsked, daycareOperatedFiveYears } from "@/lib/tax-engine/comprehensive-exclusion-daycare";
import { COMPREHENSIVE_EXCL as E } from "@/lib/tax-engine/legal-codes";
import type { OtherExclusionInput, PropertyForExclusion } from "@/lib/tax-engine/types/comprehensive.types";

const D = (s: string) => new Date(`${s}T00:00:00.000Z`);
const prop: PropertyForExclusion = { propertyId: "p", assessedValue: 500_000_000, area: 80, location: "metro", exclusionType: "daycare_housing" };
const ok: OtherExclusionInput = { daycareKind: "licensed_non_public", daycareHouseholdOperated: true, daycareOperatingNow: true, daycareNumberDate: D("2015-06-01") };
const run = (info: OtherExclusionInput, asmt: string) => validateOtherExclusion(prop, "daycare_housing", info, D(asmt));

describe("어린이집용 주택 — 고유번호 부여 후 5년 이상 계속 운영", () => {
  it("D1 요건을 모두 갖추면 성립", () => {
    const r = run(ok, "2025-06-01");
    expect(r.isExcluded).toBe(true);
    expect(r.reason).toBe(E.DAYCARE_HOUSING);
  });
  it("D2 5년 경계 — 5주년 당일까지는 미충족, 다음 날부터 충족(확인 필요 읽기)", () => {
    const info = { ...ok, daycareNumberDate: D("2020-06-01"), daycareDeemedReason: false };
    expect(run(info, "2025-06-01").failReasons).toContain(E.DAYCARE_PERIOD_SHORT);
    expect(daycareOperatedFiveYears(D("2020-06-01"), D("2025-06-02"))).toBe(true);
    expect(daycareOperatedFiveYears(D("2020-06-01"), D("2025-06-01"))).toBe(false);
  });
  it("D3 5년이 안 찼어도 ③ 충족 간주 사유(사망·수용·천재지변 등)가 있으면 성립", () => {
    const info = { ...ok, daycareNumberDate: D("2023-06-01"), daycareDeemedReason: true };
    expect(run(info, "2025-06-01").isExcluded).toBe(true);
  });
  it("D4 5년이 안 찼는데 간주 사유를 모르면 불성립 + 확인 필요", () => {
    const r = run({ ...ok, daycareNumberDate: D("2023-06-01") }, "2025-06-01");
    expect(r.isExcluded).toBe(false);
    expect(r.failReasons).toEqual([E.DAYCARE_FACTS_UNKNOWN]);
  });
  it("D5 5년을 채웠으면 간주 사유 값은 보지 않는다", () => {
    expect(run({ ...ok, daycareDeemedReason: false }, "2025-06-01").isExcluded).toBe(true);
  });
  it("D6 세대원이 받은 어린이집이 아니거나 현재 운영하지 않으면 각각 불성립", () => {
    const r = run({ ...ok, daycareHouseholdOperated: false, daycareOperatingNow: false }, "2025-06-01");
    expect(r.failReasons).toEqual([E.DAYCARE_NOT_HOUSEHOLD, E.DAYCARE_NOT_OPERATING]);
  });
  it("D7 「모름」은 불성립 + 확인 필요 1건 — 종전엔 인가증·사용 두 칸만 보고 성립했다", () => {
    const r = run({}, "2025-06-01");
    expect(r.isExcluded).toBe(false);
    expect(r.failReasons).toEqual([E.DAYCARE_FACTS_UNKNOWN]);
  });
  it("D8 어린이집 구분(가목/나목)은 2022.2.15. 이후 과세기준일에만 묻는다 — 2021은 가정어린이집 인가뿐", () => {
    expect(daycareKindAsked(D("2021-06-01"))).toBe(false);
    expect(daycareKindAsked(D("2022-06-01"))).toBe(true);
    const noKind: OtherExclusionInput = { ...ok, daycareKind: undefined };
    expect(run(noKind, "2021-06-01").isExcluded).toBe(true);
    expect(run(noKind, "2022-06-01").failReasons).toEqual([E.DAYCARE_FACTS_UNKNOWN]);
  });
});
