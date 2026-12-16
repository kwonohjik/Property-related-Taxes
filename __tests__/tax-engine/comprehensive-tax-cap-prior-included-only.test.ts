/**
 * 주택분 세부담 상한 — 직전연도 상당액은 「해당 연도의 과세표준합산주택」만 (시행령 §5② · 집행기준 10-5-8)
 *
 * 화면은 주택 카드 순서대로 모든 주택의 직전 공시가격을 보낸다. 합산배제로 판정된 주택의 직전 공시·주택 수가
 * 들어가면 직전연도 상당액이 커져 상한 효과가 줄어든다(결정세액 과다). 2026-12-16 사용자 결정(1+2안).
 */

import { describe, it, expect } from "vitest";
import { calculateComprehensiveTax } from "../../lib/tax-engine/comprehensive-tax";
import { restrictPriorAutoToIncluded } from "../../lib/tax-engine/comprehensive-prior-year";
import type { ComprehensiveTaxInput } from "../../lib/tax-engine/types/comprehensive.types";
import { NA8_NOT_APPLICABLE } from "./_helpers/comprehensive-8na-not-applicable";

const AD = new Date("2024-06-01");
const RENTAL = {
  propertyId: "p3",
  assessedValue: 300_000_000,
  area: 75,
  location: "non_metro",
  exclusionType: "private_purchase_rental_long",
  rentalInfo: {
    registrationType: "private_purchase_long",
    ...NA8_NOT_APPLICABLE,
    rentalRegistrationDate: new Date("2020-01-01"),
    businessRegistrationDate: new Date("2020-01-01"),
    rentalStartDate: new Date("2020-02-01"),
    assessedValue: 300_000_000,
    area: 75,
    location: "non_metro",
    currentRent: 500_000,
    isInitialContract: true,
    assessmentDate: AD,
  },
} as const;
const GENERAL = [
  { propertyId: "p1", assessedValue: 1_500_000_000, area: 80, location: "metro", exclusionType: "none" },
  { propertyId: "p2", assessedValue: 1_000_000_000, area: 80, location: "metro", exclusionType: "none" },
] as const;

function run(properties: readonly object[], priorHouseValues: number[]) {
  return calculateComprehensiveTax({
    assessmentYear: 2024,
    isOneHouseOwner: false,
    properties,
    previousYearAuto: {
      assessedValue: priorHouseValues.reduce((a, b) => a + b, 0),
      isOneHouseOwner: false,
      priorHouseValues,
      priorHouseReductionRates: priorHouseValues.map(() => 0),
      priorHouseOwnershipRatios: priorHouseValues.map(() => 1),
      taxableHouseCount: priorHouseValues.length,
    },
  } as unknown as ComprehensiveTaxInput);
}

describe("세부담 상한 — 합산배제 주택은 직전연도 상당액에서 빠진다", () => {
  it("CAP-INC-1: 15억+10억+합산배제 임대 3억 · 직전 11억+7억(+임대 2.8억) → 결정 3,007,902", () => {
    const withRental = run([...GENERAL, RENTAL], [1_100_000_000, 700_000_000, 280_000_000]);
    const includedOnly = run(GENERAL, [1_100_000_000, 700_000_000]);

    expect(withRental.aggregationExclusion.excludedCount).toBe(1);
    // 임대 직전 공시를 함께 보내도 합산주택 2채만 넣은 것과 같다
    expect(withRental.previousYearEquivalent?.total).toBe(includedOnly.previousYearEquivalent?.total);
    expect(withRental.previousYearEquivalent?.total).toBe(5_165_268); // 배제 포함 시 6,694,498
    expect(withRental.previousYearEquivalent?.detail.assessedValue).toBe(1_800_000_000);
    // 상한 = 5,165,268 × 150% − 당해 재산세 4,740,000
    expect(withRental.taxCap?.capAmount).toBe(7_747_902);
    expect(withRental.determinedHousingTax).toBe(3_007_902); // 배제 포함 시 5,166,302
  });

  it("CAP-INC-2: 직전 세율 주택 수도 합산주택만 — 2023 3주택 중과로 넘어가지 않는다", () => {
    const r = run([...GENERAL, RENTAL], [1_200_000_000, 800_000_000, 280_000_000]);
    expect(r.previousYearEquivalent?.total).toBe(6_395_309); // 배제 포함(3주택 중과) 시 8,108,654
    expect(r.determinedHousingTax).toBe(4_852_963);
  });
});

describe("restrictPriorAutoToIncluded — 인덱스 대응", () => {
  const auto = {
    assessedValue: 600,
    isOneHouseOwner: false,
    priorHouseValues: [100, 200, 300],
    priorHouseReductionRates: [0, 0.5, 0],
    priorHouseOwnershipRatios: [1, 1, 0.5],
    taxableHouseCount: 3,
  };

  it("배제 주택의 공시·감면율·지분율·주택 수를 같은 순서로 뺀다", () => {
    expect(restrictPriorAutoToIncluded(auto, ["a", "b", "c"], new Set(["b"]))).toEqual({
      assessedValue: 400,
      isOneHouseOwner: false,
      priorHouseValues: [100, 300],
      priorHouseReductionRates: [0, 0],
      priorHouseOwnershipRatios: [1, 0.5],
      taxableHouseCount: 2,
    });
  });

  it("배열 길이가 당해 주택 수와 다르면(직접 구성 입력) 그대로 둔다", () => {
    expect(restrictPriorAutoToIncluded(auto, ["a", "b"], new Set(["b"]))).toBe(auto);
  });

  it("배제 주택이 없으면 그대로 둔다", () => {
    expect(restrictPriorAutoToIncluded(auto, ["a", "b", "c"], new Set())).toBe(auto);
  });
});
