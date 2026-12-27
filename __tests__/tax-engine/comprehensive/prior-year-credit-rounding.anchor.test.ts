/**
 * 직전연도 상당액의 1세대 1주택 세액공제 — 70% 공제는 원 단위까지.
 *
 * 실수 곱 684,000 × 0.7 = 478,799.999… 를 절사하면 1원이 모자란다.
 * 기대값은 엔진 없이 계산했다(2022 귀속, 직전 2021: 공제 11억 · 비율 95% · 세율 0.6%,
 * 재산세 60% · 9억 초과 1주택 2,490,000, 재산세 공제 1.9억 × 60% × 0.4% = 456,000).
 */
import { describe, it, expect } from "vitest";
import { calcPreviousYearEquivalent } from "@/lib/tax-engine/comprehensive-prior-year";
import { calculateComprehensiveTax } from "@/lib/tax-engine/comprehensive-tax";

const house = {
  assessedValue: 1_300_000_000,
  isOneHouseOwner: true,
  birthDate: new Date("1955-01-01"), // 2021-06-01 만 66세 → 30%
  acquisitionDate: new Date("2008-01-01"), // 13년 → 40%
};

describe("직전연도 1세대 1주택 70% 공제의 원 단위", () => {
  it("684,000 × 70% = 478,800", () => {
    const r = calcPreviousYearEquivalent(house, 2022, { oneHouseSpecial: true });
    expect(r.detail.oneHouseDeductionRate).toBe(0.7);
    expect(r.detail.oneHouseDeductionAmount).toBe(478_800);
    expect(r.comprehensiveTaxEquiv).toBe(205_200);
    expect(r.total).toBe(2_695_200);
  });

  it("세부담 상한액까지 — 2,695,200 × 150% = 4,042,800", () => {
    const r = calculateComprehensiveTax({
      assessmentYear: 2022,
      isOneHouseOwner: true,
      birthDate: house.birthDate,
      acquisitionDate: house.acquisitionDate,
      properties: [{ propertyId: "a", assessedValue: 1_500_000_000, exclusionType: "none" }],
      previousYearAuto: house,
    });
    expect(r.taxCap?.previousYearTotalTax).toBe(2_695_200);
    expect(r.taxCap?.capAmount).toBe(4_042_800);
  });
});
