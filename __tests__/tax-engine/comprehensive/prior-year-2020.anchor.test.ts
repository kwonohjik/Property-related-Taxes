/**
 * 2021 귀속의 직전연도(2020) 상당액에는 2020년 법을 쓴다 — 종합부동산세법 시행령 §5②2호.
 * 계획: docs/00-pm/comprehensive-prior-year-2020.plan.md
 *
 * 2020년 법: §8① 공제 6억(1세대 1주택 9억) · 영 §2의4①2호 비율 90% · §9① 세율 ·
 * §9⑥ 고령 10/20/30% · §9⑦ 보유 20/40/50% · §9⑤ 합산 70% (법률 제16109호).
 * 기대값은 엔진 없이 위 조문으로 계산했다.
 */
import { describe, it, expect } from "vitest";
import { calcPreviousYearEquivalent } from "@/lib/tax-engine/comprehensive-prior-year";
import { calculateComprehensiveTax } from "@/lib/tax-engine/comprehensive-tax";
import { getComprehensiveParams } from "@/lib/tax-engine/data/comprehensive-historical";

const d = (s: string) => new Date(s);
const oneHouse = (birth: string | undefined, acquired: string | undefined) =>
  calcPreviousYearEquivalent(
    {
      assessedValue: 1_500_000_000,
      isOneHouseOwner: true,
      birthDate: birth ? d(birth) : undefined,
      acquisitionDate: acquired ? d(acquired) : undefined,
    },
    2021,
    { oneHouseSpecial: true },
  );

describe("직전연도 2020 — 공제·비율·세율", () => {
  it("T-1: 1세대 1주택 15억·70세·20년 — 공제 9억, 비율 90%, 합산 70% 한도", () => {
    const r = oneHouse("1950-01-01", "2000-01-01");
    expect(r.detail.basicDeduction).toBe(900_000_000);
    expect(r.detail.fairMarketRatio).toBe(0.9);
    expect(r.detail.taxBase).toBe(540_000_000);
    expect(r.detail.calculatedTax).toBe(3_180_000);
    expect(r.detail.oneHouseDeductionRate).toBe(0.7);
    expect(r.propertyTaxEquiv).toBe(2_970_000);
    expect(r.comprehensiveTaxEquiv).toBe(565_200);
    expect(r.total).toBe(3_535_200);
  });

  it("T-9: 70% 공제는 원 단위까지 — 329,940 × 70% = 230,958", () => {
    const r = calcPreviousYearEquivalent(
      { assessedValue: 1_041_000_000, isOneHouseOwner: true, birthDate: d("1950-01-01"), acquisitionDate: d("2000-01-01") },
      2021,
    );
    expect(r.detail.oneHouseDeductionAmount).toBe(230_958);
    expect(r.comprehensiveTaxEquiv).toBe(98_982);
  });

  it("T-2: 일반 10억 — 공제 6억", () => {
    const r = calcPreviousYearEquivalent({ assessedValue: 1_000_000_000, isOneHouseOwner: false }, 2021);
    expect(r.detail.basicDeduction).toBe(600_000_000);
    expect(r.comprehensiveTaxEquiv).toBe(1_056_000);
    expect(r.total).toBe(2_826_000);
  });

  it("T-3: 3주택 10억×3 — 다주택 세율", () => {
    const r = calcPreviousYearEquivalent(
      { assessedValue: 3_000_000_000, priorHouseValues: [1e9, 1e9, 1e9], taxableHouseCount: 3, isOneHouseOwner: false },
      2021,
    );
    expect(r.detail.calculatedTax).toBe(29_580_000);
    expect(r.total).toBe(30_700_192);
  });

  it("T-4: 일반 8억", () => {
    const r = calcPreviousYearEquivalent({ assessedValue: 800_000_000, isOneHouseOwner: false }, 2021);
    expect(r.total).toBe(1_758_000);
  });

  it("T-8: 조정대상지역 2주택은 다주택 세율", () => {
    const r = calcPreviousYearEquivalent(
      { assessedValue: 1_600_000_000, priorHouseValues: [8e8, 8e8], taxableHouseCount: 2, isMultiHouseInAdjustedArea: true, isOneHouseOwner: false },
      2021,
    );
    // 과표 (16억−6억)×90% = 9억 → 450만 + 3억×1.3%
    expect(r.detail.calculatedTax).toBe(8_400_000);
  });

  it("T-5: 최종 세액 — 2021년 10억(직전 8억) 상한 적용 960,000 + 농특세 192,000", () => {
    const r = calculateComprehensiveTax({
      assessmentYear: 2021,
      isOneHouseOwner: false,
      properties: [{ propertyId: "a", assessedValue: 1_000_000_000, exclusionType: "none" }],
      previousYearAuto: { assessedValue: 800_000_000, priorHouseValues: [800_000_000], isOneHouseOwner: false },
    });
    expect(r.taxCap?.capAmount).toBe(2_637_000);
    expect(r.determinedHousingTax).toBe(960_000);
    expect(r.totalHousingTax).toBe(1_152_000);
  });
});

describe("직전연도 2020 — 1세대 1주택 세액공제율", () => {
  // 직전 과세기준일 2020-06-01. 고령 공제만 적용(취득일 없음)
  it.each([
    ["1960-06-02", 0],
    ["1960-06-01", 0.1],
    ["1955-06-01", 0.2],
    ["1950-06-01", 0.3],
  ])("T-6: 생년월일 %s → 고령 %s", (birth, rate) => {
    expect(oneHouse(birth, undefined).detail.oneHouseDeductionRate).toBe(rate);
  });

  it("T-7: 보유 공제는 20/40/50% 그대로, 합산은 70%를 넘지 않는다", () => {
    expect(oneHouse(undefined, "2005-06-01").detail.oneHouseDeductionRate).toBe(0.5);
    expect(oneHouse("1955-06-01", "2010-06-01").detail.oneHouseDeductionRate).toBeCloseTo(0.6, 10);
    expect(oneHouse("1950-06-01", "2005-06-01").detail.oneHouseDeductionRate).toBe(0.7);
  });
});

describe("직전연도 2021 이후는 그대로", () => {
  it("2022 귀속의 직전(2021)은 공제율 20/30/40%·합산 80%", () => {
    const r = calcPreviousYearEquivalent(
      { assessedValue: 1_500_000_000, isOneHouseOwner: true, birthDate: d("1950-01-01"), acquisitionDate: d("2000-01-01") },
      2022,
    );
    expect(r.detail.oneHouseDeductionRate).toBe(0.8);
    expect(r.detail.basicDeduction).toBe(1_100_000_000);
    expect(r.detail.fairMarketRatio).toBe(0.95);
  });

  it("당해연도 표의 2021 미만 대체값은 바뀌지 않는다", () => {
    expect(getComprehensiveParams(2020)).toBe(getComprehensiveParams(2023));
  });
});
