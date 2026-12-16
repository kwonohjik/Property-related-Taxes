/**
 * 종부세 §8④ 의제 — §9⑦⑨ 세액공제 안분 기준 = 과세표준과 같은 공시가격 (집행기준 9-0-3·9-0-4)
 *
 * 안분 분자·분모는 지분율·재산세 감면(법 §6③)·부속토지 시가표준액 안분을 반영한 공시가격이다.
 * 원 공시가격(지분·안분 전)으로 안분하면 과세표준 기준과 어긋난다 — 2026-12-16 결정(사용자 1+2안).
 */

import { describe, it, expect } from "vitest";
import { calculateComprehensiveTax } from "../../lib/tax-engine/comprehensive-tax";
import type { ComprehensiveTaxInput } from "../../lib/tax-engine/types/comprehensive.types";

const SENIOR_LONG = {
  assessmentYear: 2026,
  isOneHouseOwner: false,
  birthDate: new Date("1950-01-01"), // 70세 이상 40%
  acquisitionDate: new Date("2008-01-01"), // 15년 이상 50% → 80% 한도
} as const;

function deductionOf(input: ComprehensiveTaxInput) {
  const r = calculateComprehensiveTax(input);
  const base = r.calculatedTax - r.propertyTaxCredit.creditAmount;
  return { r, base };
}

describe("§8④ 안분 — 지분·감면·부속토지 안분 반영 공시가격 기준", () => {
  it("S84-EFF-1: 1주택 20억(지분 50%) + 상속주택 5억 → 안분 10억/15억", () => {
    const { r, base } = deductionOf({
      ...SENIOR_LONG,
      properties: [
        { propertyId: "main", assessedValue: 2_000_000_000, ownershipRatio: 0.5, exclusionType: "none" },
        { propertyId: "inh", assessedValue: 500_000_000, exclusionType: "none", section8para4Type: "inherited_house" },
      ],
    });
    expect(r.section8para4Detail?.appliedTypes).toEqual(["inherited_house"]);
    expect(r.oneHouseDeduction?.apportionmentRatio).toEqual({
      mainHouseAssessedValue: 1_000_000_000,
      totalAssessedValue: 1_500_000_000,
    });
    expect(r.section8para4Detail?.mainHouseAssessedValue).toBe(1_000_000_000);
    expect(r.section8para4Detail?.excludedAssessedValue).toBe(500_000_000);
    // 공제 = floor(재산세 공제 후 세액 × 80 × 10억 / (15억 × 100))
    expect(r.oneHouseDeduction?.deductionAmount).toBe(Math.floor((base * 80 * 10) / (15 * 100)));
    expect(r.oneHouseDeduction?.deductionAmount).toBe(274_036); // 원 공시 기준(20/25)이면 328,843
  });

  it("S84-EFF-2: 1주택 10억 + 다른 주택 부속토지(15억 중 토지분 80%) → 안분 10억/22억", () => {
    const { r, base } = deductionOf({
      ...SENIOR_LONG,
      properties: [
        { propertyId: "main", assessedValue: 1_000_000_000, exclusionType: "none" },
        {
          propertyId: "land",
          assessedValue: 1_500_000_000,
          exclusionType: "none",
          section8para4Type: "appurtenant_land_only",
          appurtenantSplit: { ownedPart: "land", landStandardValue: 800, buildingStandardValue: 200 },
        },
      ],
    });
    expect(r.oneHouseDeduction?.apportionmentRatio).toEqual({
      mainHouseAssessedValue: 1_000_000_000,
      totalAssessedValue: 2_200_000_000,
    });
    expect(r.section8para4Detail?.excludedAssessedValue).toBe(1_200_000_000);
    expect(r.oneHouseDeduction?.deductionAmount).toBe(Math.floor((base * 80 * 10) / (22 * 100)));
    expect(r.oneHouseDeduction?.deductionAmount).toBe(842_209); // 원 공시 기준(10/25)이면 741,144
  });

  it("S84-EFF-3: 상속주택 재산세 감면 50% → 감면 후 공시가격으로 안분", () => {
    const { r } = deductionOf({
      ...SENIOR_LONG,
      properties: [
        { propertyId: "main", assessedValue: 1_000_000_000, exclusionType: "none" },
        { propertyId: "inh", assessedValue: 800_000_000, reductionRate: 0.5, exclusionType: "none", section8para4Type: "inherited_house" },
      ],
    });
    expect(r.oneHouseDeduction?.apportionmentRatio).toEqual({
      mainHouseAssessedValue: 1_000_000_000,
      totalAssessedValue: 1_400_000_000,
    });
  });

  it("S84-EFF-4: 지분·감면·안분 없으면 원 공시가격과 같다 (회귀)", () => {
    const { r } = deductionOf({
      ...SENIOR_LONG,
      properties: [
        { propertyId: "main", assessedValue: 1_000_000_000, exclusionType: "none" },
        { propertyId: "land", assessedValue: 500_000_000, exclusionType: "none", section8para4Type: "appurtenant_land_only" },
      ],
    });
    expect(r.oneHouseDeduction?.apportionmentRatio).toEqual({
      mainHouseAssessedValue: 1_000_000_000,
      totalAssessedValue: 1_500_000_000,
    });
    expect(r.oneHouseDeduction?.deductionAmount).toBe(298_472); // 집행기준 9-0-3 probe 값
  });
});
