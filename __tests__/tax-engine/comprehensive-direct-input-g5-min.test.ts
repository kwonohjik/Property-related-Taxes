/**
 * G-5 집계 세부담상한 Min × 재산세 부과세액 직접입력 (귀속 ≤2023)
 *
 * 법 §9③ 공제할 재산세 ⓐ = 「부과된 세액」(§122 상한 적용 후). 고지서 직접입력(propertyTaxAmount)은 이미 상한이
 * 반영된 값이라 집계 Min(직전연도 재산세상당액 × 105/110/130%)이 다시 깎으면 이중 적용이다.
 * 직접입력 주택이 하나라도 있으면 집계 Min을 생략한다. 직접입력이 없으면 기존 G-5 Min 그대로.
 * 「변경 전」 수치는 이 수정 직전 엔진의 실측(2026-12-16).
 */
import { describe, it, expect } from "vitest";
import { calculateComprehensiveTax } from "../../lib/tax-engine/comprehensive-tax";
import type { ComprehensiveTaxInput } from "../../lib/tax-engine/types/comprehensive.types";
import { NA8_NOT_APPLICABLE } from "./_helpers/comprehensive-8na-not-applicable";

const MIXED_WARNING = "재산세 부과세액을 직접 입력한 주택은 고지서 금액을 그대로 쓰고";
const auto = (assessedValue: number) => ({ assessedValue, isOneHouseOwner: false });

function one(year: number, direct: number | undefined, withAuto: boolean) {
  return calculateComprehensiveTax({
    assessmentYear: year,
    isOneHouseOwner: false,
    properties: [
      {
        propertyId: "p1",
        assessedValue: 1_000_000_000,
        exclusionType: "none",
        ...(direct !== undefined ? { propertyTaxAmount: direct } : {}),
      },
    ],
    ...(withAuto ? { previousYearAuto: auto(900_000_000) } : {}),
  } as unknown as ComprehensiveTaxInput);
}

describe("G-5 Min — 직접입력 1주택 (공시 10억, 직전 9억 자동)", () => {
  it.each([
    // 연도, 공제할 재산세, 결정세액(주택분). 변경 전: ⓐ 1,989,000(=직전 상당액 1,530,000×130%)·공제 1,024,841/647,268/161,817·결정 306,000/792,732/138,183
    [2021, 1_288_136, 0],
    [2022, 813_559, 626_441],
    [2023, 203_390, 96_610],
  ])("%i: 고지서 2,500,000이 ⓐ 그대로 유지", (year, credit, determined) => {
    const r = one(year, 2_500_000, true);
    expect(r.propertyTaxCredit.totalPropertyTax).toBe(2_500_000);
    expect(r.propertyTaxCredit.priorPropertyTaxCapPct).toBeNull(); // 카드 「세부담 상한액」 행 비표시
    expect(r.propertyTaxCredit.creditAmount).toBe(credit);
    expect(r.determinedHousingTax).toBe(determined);
    expect(r.warnings.some((w) => w.includes(MIXED_WARNING))).toBe(false);
  });

  it("직접입력 + 직전연도 자동 = 직접입력 + 직전연도 없음 (ⓐ·공제 동일)", () => {
    for (const year of [2022, 2023]) {
      const a = one(year, 2_500_000, true).propertyTaxCredit;
      const b = one(year, 2_500_000, false).propertyTaxCredit;
      expect(a.totalPropertyTax).toBe(b.totalPropertyTax);
      expect(a.creditAmount).toBe(b.creditAmount);
    }
  });

  it("직접입력 없음 — 기존 G-5 Min 불변 (130% 구간, ⓐ 1,770,000)", () => {
    for (const [year, credit, determined] of [
      [2021, 912_000, 525_000],
      [2022, 576_000, 864_000],
      [2023, 144_000, 156_000],
    ] as const) {
      const r = one(year, undefined, true);
      expect(r.propertyTaxCredit.priorPropertyTaxCapPct).toBe(130);
      expect(r.propertyTaxCredit.totalPropertyTax).toBe(1_770_000);
      expect(r.propertyTaxCredit.creditAmount).toBe(credit);
      expect(r.determinedHousingTax).toBe(determined);
    }
  });

  it("2024 경과조치 귀속은 집계 Min 자체가 없다 — 직접입력 ⓐ 유지·경고 없음", () => {
    const r = one(2024, 2_500_000, true);
    expect(r.propertyTaxCredit.totalPropertyTax).toBe(2_500_000);
    expect(r.propertyTaxCredit.priorPropertyTaxCapPct).toBeNull();
    expect(r.warnings.some((w) => w.includes(MIXED_WARNING))).toBe(false);
  });
});

describe("G-5 Min — 혼재·합산배제", () => {
  const AD = new Date("2022-06-01");
  const g1 = { propertyId: "p1", assessedValue: 1_500_000_000, exclusionType: "none" };
  const g2 = { propertyId: "p2", assessedValue: 1_000_000_000, exclusionType: "none" };
  const RENTAL = {
    propertyId: "p3",
    assessedValue: 300_000_000,
    area: 75,
    location: "non_metro",
    exclusionType: "private_purchase_rental_long",
    rentalInfo: {
      registrationType: "private_purchase_long",
      ...NA8_NOT_APPLICABLE,
      rentalRegistrationDate: new Date("2018-01-01"),
      businessRegistrationDate: new Date("2018-01-01"),
      rentalStartDate: new Date("2018-02-01"),
      assessedValue: 300_000_000,
      area: 75,
      location: "non_metro",
      currentRent: 500_000,
      isInitialContract: true,
      assessmentDate: AD,
    },
  };
  const prior3 = {
    assessedValue: 1_800_000_000,
    isOneHouseOwner: false,
    priorHouseValues: [1_100_000_000, 700_000_000, 280_000_000],
    priorHouseReductionRates: [0, 0, 0],
    priorHouseOwnershipRatios: [1, 1, 1],
    taxableHouseCount: 3,
  };
  const run = (properties: object[], previousYearAuto: object) =>
    calculateComprehensiveTax({
      assessmentYear: 2022,
      isOneHouseOwner: false,
      properties,
      previousYearAuto,
    } as unknown as ComprehensiveTaxInput);

  it("혼재(p1 직접 5,000,000 · p2 자동) — 직접입력 주택은 그대로, 자동분은 집계 상한 미적용 + 경고(한계)", () => {
    const r = run([{ ...g1, propertyTaxAmount: 5_000_000 }, g2], {
      assessedValue: 1_800_000_000,
      isOneHouseOwner: false,
      priorHouseValues: [1_100_000_000, 700_000_000],
      priorHouseReductionRates: [0, 0],
      priorHouseOwnershipRatios: [1, 1],
      taxableHouseCount: 2,
    });
    const p1 = r.properties.find((p) => p.propertyId === "p1");
    expect(p1?.propertyTax).toBe(5_000_000);
    expect(r.propertyTaxCredit.totalPropertyTax).toBe(6_770_000); // 5,000,000 + p2 자동 1,770,000
    expect(r.propertyTaxCredit.priorPropertyTaxCapPct).toBeNull();
    expect(r.warnings.filter((w) => w.includes(MIXED_WARNING))).toHaveLength(1);
  });

  it("직접입력 주택이 합산배제 — ⓐ에 안 들어가므로 과세 주택(자동)에는 집계 Min 그대로", () => {
    const r = run([g1, g2, { ...RENTAL, propertyTaxAmount: 400_000 }], prior3);
    expect(r.aggregationExclusion.excludedCount).toBe(1);
    expect(r.propertyTaxCredit.priorPropertyTaxCapPct).toBe(130);
    expect(r.propertyTaxCredit.totalPropertyTax).toBe(3_978_000);
    expect(r.warnings.some((w) => w.includes(MIXED_WARNING))).toBe(false);
  });

  it("과세 주택 전부 직접입력 + 합산배제 임대 자동 — 전부 직접이라 Min 생략·경고 없음", () => {
    const r = run(
      [{ ...g1, propertyTaxAmount: 5_000_000 }, { ...g2, propertyTaxAmount: 3_000_000 }, RENTAL],
      prior3,
    );
    expect(r.aggregationExclusion.excludedCount).toBe(1);
    expect(r.propertyTaxCredit.totalPropertyTax).toBe(8_000_000);
    expect(r.propertyTaxCredit.priorPropertyTaxCapPct).toBeNull();
    expect(r.warnings.some((w) => w.includes(MIXED_WARNING))).toBe(false);
  });
});
