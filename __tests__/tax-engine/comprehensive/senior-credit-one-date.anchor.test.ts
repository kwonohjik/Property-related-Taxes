/**
 * 1세대 1주택 세액공제 — 생년월일·취득일 중 한쪽만 입력해도 그쪽 공제는 계산한다 (2026 귀속까지)
 *
 * 고령자 공제(종부세법 §9⑥)와 장기보유 공제(§9⑧)는 요건이 따로다. 예전에는 둘 다 있어야만 계산해,
 * 취득일을 비우면 만 60세 이상이어도 고령자 공제가 안내 없이 0원이 됐다.
 * 세액 기대값은 엔진과 별개의 손계산(30억원 · 공제 12억 · 재산세 비율 45%).
 */
import { describe, it, expect } from "vitest";
import { calculateComprehensiveTax } from "@/lib/tax-engine/comprehensive-tax";
import type { ComprehensiveTaxInput } from "@/lib/tax-engine/types/comprehensive.types";

const EOK = 100_000_000;
/** 과세기준일 현재 만 70세 이상 → 40% */
const birthDate = new Date("1950-01-01");
/** 보유 10년 이상 15년 미만 → 40% */
const acquisitionDate = new Date("2013-01-01");
const run = (over: Partial<ComprehensiveTaxInput>, year = 2026) =>
  calculateComprehensiveTax({
    assessmentYear: year,
    isOneHouseOwner: true,
    properties: [{ propertyId: "a", assessedValue: 30 * EOK }],
    ...over,
  });

describe("당해연도", () => {
  it.each<[string, Partial<ComprehensiveTaxInput>, number, number, number]>([
    ["생년월일만", { birthDate }, 0.4, 0, 4_648_320],
    ["취득일만", { acquisitionDate }, 0, 0.4, 4_648_320],
    ["둘 다", { birthDate, acquisitionDate }, 0.4, 0.4, 1_549_440],
  ])("%s", (_, dates, senior, longTerm, total) => {
    const r = run(dates);
    expect([r.oneHouseDeduction?.seniorRate, r.oneHouseDeduction?.longTermRate]).toEqual([senior, longTerm]);
    expect(r.totalHousingTax).toBe(total);
  });
  it("둘 다 없으면 공제를 계산하지 않는다 · 1세대 1주택자가 아니면 생년월일이 있어도 없다", () => {
    expect(run({}).oneHouseDeduction).toBeUndefined();
    expect(run({}).totalHousingTax).toBe(7_747_200);
    expect(run({ birthDate, isOneHouseOwner: false }).oneHouseDeduction).toBeUndefined();
  });
  it("의제 주택이 있으면 고령자 공제도 안분한다 (20억 + 지방 저가 3억)", () => {
    const r = run({
      birthDate,
      isOneHouseOwner: false,
      properties: [
        { propertyId: "a", assessedValue: 20 * EOK },
        { propertyId: "b", assessedValue: 3 * EOK, section8para4Type: "regional_low_price" },
      ],
    });
    expect(r.oneHouseDeduction?.deductionAmount).toBe(960_614);
  });
});

describe("직전연도 상당액 (2026 귀속의 직전 2025)", () => {
  const prior = (dates: Pick<ComprehensiveTaxInput, "birthDate" | "acquisitionDate">) =>
    run({ previousYearAuto: { assessedValue: 30 * EOK, isOneHouseOwner: true, ...dates } }).previousYearEquivalent?.comprehensiveTaxEquiv;
  it("한쪽 날짜만 있어도 그쪽 공제를 반영한다", () => {
    expect(prior({ birthDate })).toBe(3_873_600);
    expect(prior({ acquisitionDate })).toBe(3_873_600);
    expect(prior({ birthDate, acquisitionDate })).toBe(1_291_200);
    expect(prior({})).toBe(6_456_000);
  });
});
