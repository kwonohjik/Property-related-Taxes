/**
 * 부부 공동명의 1주택자 특례(법 §10의2) 결과 경고 — 집행기준 10의2-5의2-1.
 *
 * - 납세의무자 문구: 시행령 §5의2③ 2026.2.27. 개정(부칙 제6조) → 2026년분부터 「합의」, 2025년분까지 「지분율이 높은 사람」.
 * - 특례 대상 일반주택 지분율 < 100% → 배우자 지분 누락 경고(§5의2⑥⑦). 계산은 바꾸지 않는다.
 *   실측(2026-12-16): 2025·20억·1955생·2010 취득 → 지분율 없음 321,600 / 50% 0원.
 */
import { describe, it, expect } from "vitest";
import { calculateComprehensiveTax } from "@/lib/tax-engine/comprehensive-tax";
import type { ComprehensiveTaxInput } from "@/lib/tax-engine/types/comprehensive.types";

type Prop = ComprehensiveTaxInput["properties"][number];

function run(year: number, properties: Prop[]) {
  return calculateComprehensiveTax({
    assessmentYear: year,
    isOneHouseOwner: false,
    isJointOwnershipSpecialCase: true,
    birthDate: new Date("1955-01-01"),
    acquisitionDate: new Date("2010-01-01"),
    properties,
  });
}

const main = (ownershipRatio?: number): Prop => ({
  propertyId: "p1",
  assessedValue: 2_000_000_000,
  exclusionType: "none",
  ownershipRatio,
});

const partialWarnings = (w: string[]) => w.filter((m) => m.includes("배우자 지분이 빠진 채"));

describe("§10의2 부부 공동명의 특례 경고", () => {
  it("2025년분: 납세의무자 = 지분율이 높은 사람 · 지분율 미입력이면 지분 경고 없음 · 세액 321,600 그대로", () => {
    const r = run(2025, [main()]);
    expect(r.determinedHousingTax).toBe(321_600);
    expect(r.warnings.some((m) => m.includes("부부 중 지분율이 높은 사람"))).toBe(true);
    expect(partialWarnings(r.warnings)).toEqual([]);
  });

  it("2026년분: 납세의무자 = 합의로 정한 사람(지분율과 무관)", () => {
    const r = run(2026, [main()]);
    expect(r.warnings.some((m) => m.includes("합의로 정한 사람(지분율과 무관)"))).toBe(true);
    expect(r.warnings.some((m) => m.includes("지분율이 높은 사람"))).toBe(false);
  });

  it("일반주택 지분율 50% → 경고 1건 (계산은 입력대로 0원)", () => {
    const r = run(2025, [main(0.5)]);
    expect(r.determinedHousingTax).toBe(0);
    const w = partialWarnings(r.warnings);
    expect(w).toHaveLength(1);
    expect(w[0]).toContain("지분율이 50%");
  });

  it("지분율 100% → 경고 없음", () => {
    expect(partialWarnings(run(2025, [main(1)]).warnings)).toEqual([]);
  });

  it("§8④ 상속주택의 타인 공유 지분 → 경고 없음 (정당한 지분)", () => {
    const r = run(2025, [
      main(),
      { propertyId: "p2", assessedValue: 300_000_000, exclusionType: "none", section8para4Type: "inherited_house", ownershipRatio: 0.25, inheritanceOpenDate: new Date("2023-03-01"), inheritanceShareRatio: 0.25 } as Prop,
    ]);
    expect(partialWarnings(r.warnings)).toEqual([]);
  });

  it("합산배제 성립 주택(사원용 80㎡ 무상)의 지분 50% → 경고 없음", () => {
    const employee = (otherInfo: Record<string, unknown>) =>
      ({
        propertyId: "p2",
        assessedValue: 300_000_000,
        area: 80,
        location: "metro",
        exclusionType: "employee_housing",
        ownershipRatio: 0.5,
        otherInfo,
      }) as Prop;
    const excluded = run(2025, [
      main(),
      employee({ isProvidedToEmployee: true, employeeDepositWon: 0, employeeExcludedRelation: false }),
    ]);
    expect(excluded.aggregationExclusion.propertyResults[1].isExcluded).toBe(true);
    expect(partialWarnings(excluded.warnings)).toEqual([]);
  });

  it("특례 OFF(개인 단독명의) → 지분 경고 없음", () => {
    const r = calculateComprehensiveTax({
      assessmentYear: 2025,
      isOneHouseOwner: true,
      properties: [main(0.5)],
    });
    expect(partialWarnings(r.warnings)).toEqual([]);
  });
});
