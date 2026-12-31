/**
 * 종합부동산세 2027·2028 귀속 세율·공정시장가액비율 anchor — 법률 제22153호(2026.12.22. 공포)
 *
 * 기대값은 법령 표의 구간별 기초세액(§9①·②, §14①)과 손계산이다. 엔진 출력으로 고치지 않는다.
 * 기본공제·납세의무 기준(§7①·§8①)은 residence-deduction-2027.anchor.test.ts가 고정한다. 여기 개인 다주택은 모두 비거주(공제 4억)다.
 */
import { describe, it, expect } from "vitest";
import { calcHousingTaxAmount, calculateComprehensiveTax } from "@/lib/tax-engine/comprehensive-tax";
import { calcPreviousYearEquivalent } from "@/lib/tax-engine/comprehensive-prior-year";
import { calculateAggregateLandTax } from "@/lib/tax-engine/comprehensive-land-aggregate";
import { calcLandPreviousYearEquivalent } from "@/lib/tax-engine/comprehensive-land-prior-year";
import { getComprehensiveParams, isMultiHouseRate } from "@/lib/tax-engine/data/comprehensive-historical";
import type { ComprehensiveTaxInput } from "@/lib/tax-engine/types/comprehensive.types";

const EOK = 100_000_000;
const houses = (year: number, values: number[], extra: Partial<ComprehensiveTaxInput> = {}): ComprehensiveTaxInput => ({
  assessmentYear: year,
  isOneHouseOwner: false,
  properties: values.map((v, i) => ({ propertyId: `p${i + 1}`, assessedValue: v })),
  ...extra,
});

/** 법령 표의 「기초세액 + 초과액 × 세율」 — 구간 끝 금액과 그 다음 1억원 */
const LOWER_2027: [number, number][] = [
  [3 * EOK, 1_500_000],
  [6 * EOK, 3_600_000],
  [12 * EOK, 11_400_000],
  [25 * EOK, 30_900_000],
  [50 * EOK, 80_900_000],
  [94 * EOK, 199_700_000],
  [100 * EOK, 199_700_000 + 21_000_000], // 초과 6억 × 3.5%
];
const UNIFIED: [number, number][] = [
  [3 * EOK, 1_500_000],
  [6 * EOK, 3_600_000],
  [12 * EOK, 11_400_000],
  [25 * EOK, 37_400_000],
  [50 * EOK, 112_400_000],
  [94 * EOK, 288_400_000],
  [100 * EOK, 288_400_000 + 30_000_000], // 초과 6억 × 5%
];

describe("주택분 세율표 — 법령 표의 구간 금액", () => {
  it.each(LOWER_2027)("2027 2주택 이하(§9①1호가목): 과세표준 %d → %d", (base, tax) => {
    expect(calcHousingTaxAmount(base, getComprehensiveParams(2027).housingBracketsGeneral).calculatedTax).toBe(tax);
  });
  it.each(UNIFIED)("2027 3주택 이상(§9①1호나목): 과세표준 %d → %d", (base, tax) => {
    expect(calcHousingTaxAmount(base, getComprehensiveParams(2027).housingBracketsMulti).calculatedTax).toBe(tax);
  });
  it.each(UNIFIED)("2028 주택 수 무관(§9①2호): 과세표준 %d → %d", (base, tax) => {
    expect(calcHousingTaxAmount(base, getComprehensiveParams(2028).housingBracketsGeneral).calculatedTax).toBe(tax);
  });
});

describe("귀속연도 경계", () => {
  it("2023~2026은 같은 기준, 2027은 다른 기준, 2028 이후는 2028 기준", () => {
    for (const y of [2024, 2025, 2026]) expect(getComprehensiveParams(y)).toBe(getComprehensiveParams(2023));
    expect(getComprehensiveParams(2026).fairMarketRatioHousing).toBe(0.6);
    expect(getComprehensiveParams(2027).fairMarketRatioHousing).toBe(0.7);
    expect(getComprehensiveParams(2030)).toBe(getComprehensiveParams(2028));
  });
  it("2021 미만은 종전대로 2023~2026 기준", () => {
    expect(getComprehensiveParams(2020)).toBe(getComprehensiveParams(2023));
  });
  it("다주택 세율은 2027까지 3주택 이상, 2028부터 없음", () => {
    expect(isMultiHouseRate(2027, 3, false)).toBe(true);
    expect(isMultiHouseRate(2027, 2, true)).toBe(false);
    expect(isMultiHouseRate(2028, 5, true)).toBe(false);
  });
});

describe("주택분 통합 — 공정시장가액비율 70%", () => {
  it("70% 곱셈에서 만원이 사라지지 않는다: 공제 후 70만원 → 과세표준 49만원", () => {
    // 700,000 × 0.7을 실수로 곱하면 489,999.99… → 48만원이 된다
    const one = houses(2027, [14 * EOK + 700_000], { isOneHouseOwner: true });
    one.properties[0].residenceStatus = "resident"; // 공제 14억
    expect(calculateComprehensiveTax(one).taxBase).toBe(490_000);
  });
  it("개인 3주택: 2027은 나목 표, 2028은 단일 표(다주택 표시 없음)", () => {
    const y27 = calculateComprehensiveTax(houses(2027, [15 * EOK, 10 * EOK, 6 * EOK]));
    // (31억 − 4억) × 70% = 18.9억 → 1,140만 + 6.9억 × 2% = 2,520만
    expect(y27.taxBase).toBe(1_890_000_000);
    expect(y27.calculatedTax).toBe(25_200_000);
    expect(y27.isMultiHouseRateApplied).toBe(true);
    const y28 = calculateComprehensiveTax(houses(2028, [15 * EOK, 10 * EOK, 6 * EOK]));
    expect(y28.calculatedTax).toBe(25_200_000);
    expect(y28.isMultiHouseRateApplied).toBe(false);
  });
  it("개인 2주택 같은 과세표준: 2027 1.5% → 2028 2.0%", () => {
    // 18.9억: 2027 1,140만 + 6.9억 × 1.5% = 2,175만 / 2028 1,140만 + 6.9억 × 2% = 2,520만
    expect(calculateComprehensiveTax(houses(2027, [21 * EOK, 10 * EOK])).calculatedTax).toBe(21_750_000);
    expect(calculateComprehensiveTax(houses(2028, [21 * EOK, 10 * EOK])).calculatedTax).toBe(25_200_000);
  });
});

describe("법인 (§9②)", () => {
  const corp = (year: number, n: number, type: ComprehensiveTaxInput["corporateHousingType"]) =>
    calculateComprehensiveTax(
      houses(year, Array.from({ length: n }, () => (30 * EOK) / n), { taxpayerType: "corporate", corporateHousingType: type }),
    );
  it("3호 일반법인 2주택 이하: 2026 2.7% / 2027 3.5% / 2028 5.0%", () => {
    // 과세표준 2026 18억, 2027·2028 21억
    expect(corp(2026, 2, "general_corp").calculatedTax).toBe(48_600_000);
    expect(corp(2027, 2, "general_corp").calculatedTax).toBe(73_500_000);
    expect(corp(2028, 2, "general_corp").calculatedTax).toBe(105_000_000);
  });
  it("3호 일반법인 3주택 이상: 2027·2028 모두 5.0%", () => {
    expect(corp(2027, 3, "general_corp").calculatedTax).toBe(105_000_000);
    expect(corp(2028, 3, "general_corp").calculatedTax).toBe(105_000_000);
  });
  it("1호 공공주택사업자 3주택: 2027은 2주택 이하 표, 2028은 단일 표", () => {
    // (30억 − 9억) × 70% = 14.7억 → 2027 1,140만 + 2.7억 × 1.5% = 1,545만 / 2028 1,140만 + 2.7억 × 2% = 1,680만
    expect(corp(2027, 3, "public_housing_operator").calculatedTax).toBe(15_450_000);
    expect(corp(2028, 3, "public_housing_operator").calculatedTax).toBe(16_800_000);
  });
});

describe("토지분 종합합산 (§14① — 2028.1.1. 시행)", () => {
  const land = { totalOfficialValue: 60 * EOK, propertyTaxBase: 42 * EOK, propertyTaxAmount: 20_000_000 };
  const run = (y: number) => calculateComprehensiveTax({ ...houses(y, []), landAggregate: land }).aggregateLandTax!;
  it("과세표준 55억: 2027 105,000,000(3%) / 2028 115,000,000(4%)", () => {
    expect(run(2027)).toMatchObject({ appliedRate: 0.03, progressiveDeduction: 60_000_000, calculatedTax: 105_000_000 });
    expect(run(2028)).toMatchObject({ appliedRate: 0.04, progressiveDeduction: 105_000_000, calculatedTax: 115_000_000 });
  });
  it("45억 경계는 두 해가 같다(75,000,000)", () => {
    const at45 = (y: number) =>
      calculateComprehensiveTax({ ...houses(y, []), landAggregate: { ...land, totalOfficialValue: 50 * EOK } }).aggregateLandTax!;
    expect(at45(2027).calculatedTax).toBe(75_000_000);
    expect(at45(2028).calculatedTax).toBe(75_000_000);
  });
  it("연도를 넘기지 않은 직접 호출은 종전 3%", () => {
    expect(calculateAggregateLandTax(land).appliedRate).toBe(0.03);
  });
  const parcel = [{ parcelId: "a", jurisdiction: "서울특별시 송파구", area: 1000, shareRatio: 1, officialPricePerSqm: 6_000_000, priorOfficialPricePerSqm: 6_000_000 }];
  it("필지 모드도 같은 세율", () => {
    const f = (y: number) => calculateComprehensiveTax({ ...houses(y, []), landAggregateParcels: parcel }).aggregateLandTax!.calculatedTax;
    expect(f(2027)).toBe(105_000_000);
    expect(f(2028)).toBe(115_000_000);
  });
  it("직전연도 상당액은 직전연도 세율: 2028 귀속은 3%, 2029 귀속은 4%", () => {
    expect(calcLandPreviousYearEquivalent(parcel, "aggregate", 2028).detail.calculatedTax).toBe(105_000_000);
    expect(calcLandPreviousYearEquivalent(parcel, "aggregate", 2029).detail.calculatedTax).toBe(115_000_000);
  });
});

describe("주택 직전연도 상당액 — 직전연도 표를 쓴다", () => {
  it("2027 귀속은 2026 표(60%·1.0%), 2028 귀속은 2027 표(70%·1.3%)", () => {
    const f = (y: number) => calcPreviousYearEquivalent({ assessedValue: 20 * EOK, isOneHouseOwner: false }, y).detail;
    // 2026: 11억 × 60% = 6.6억 → 360만 + 0.6억 × 1.0% = 420만
    expect(f(2027)).toMatchObject({ fairMarketRatio: 0.6, taxBase: 660_000_000, calculatedTax: 4_200_000 });
    // 2027 비거주: (20억 − 4억) × 70% = 11.2억 → 360만 + 5.2억 × 1.3% = 1,036만
    expect(f(2028)).toMatchObject({ fairMarketRatio: 0.7, taxBase: 1_120_000_000, calculatedTax: 10_360_000 });
  });
  it("직전연도도 70% 곱셈에서 만원이 사라지지 않는다", () => {
    const prior = { assessedValue: 14 * EOK + 700_000, isOneHouseOwner: true, priorHouseResident: [true] }; // 공제 14억
    expect(calcPreviousYearEquivalent(prior, 2028).detail.taxBase).toBe(490_000);
  });
});

describe("아직 반영되지 않은 개정의 고지", () => {
  const notice = (i: ComprehensiveTaxInput) => calculateComprehensiveTax(i).warnings.filter((w) => /공정시장가액비율은 시행령|§8⑦|§10의2②|세부담 상한의 직전연도 상당액은/.test(w));
  it("2026은 없음, 2027 개인은 비율·거주 판정", () => {
    expect(notice(houses(2026, [10 * EOK]))).toEqual([]);
    const n = notice(houses(2027, [10 * EOK]));
    expect(n).toHaveLength(2);
    expect(n[0]).toContain("70%");
    expect(n[1]).toContain("거주 판정");
  });
  it("1세대 1주택의 재산세 비율(본칙 60%)은 2027부터, 주택이 1채인 1세대 1주택자에게만 고지", () => {
    const ratio = (i: ComprehensiveTaxInput) => calculateComprehensiveTax(i).warnings.filter((w) => w.includes("43~45%"));
    const one = { isOneHouseOwner: true };
    expect(ratio(houses(2026, [30 * EOK], one))).toEqual([]);
    const n = ratio(houses(2027, [30 * EOK], one));
    expect(n).toHaveLength(1);
    expect(n[0]).toContain("지방세법 시행령 §109①2호 단서");
    expect(n[0]).toContain("본칙 60%로 계산");
    expect(n[0]).toContain("2027년분 특례가 정해지면");
    // 고지와 실제 계산이 같은 비율인지: 30억 × 60% × 0.4% − 63만
    expect(calculateComprehensiveTax(houses(2027, [30 * EOK], one)).totalPropertyTax).toBe(6_570_000);
    expect(ratio(houses(2028, [30 * EOK], one))[0]).toContain("2028년분 특례가 정해지면");
    expect(ratio(houses(2027, [30 * EOK]))).toEqual([]);
    expect(ratio(houses(2027, [10 * EOK, 10 * EOK], one))).toEqual([]);
    expect(ratio(houses(2027, [30 * EOK], { taxpayerType: "corporate", corporateHousingType: "general_corp" }))).toEqual([]);
  });
  it("직전연도 자동 계산은 2028부터 고지", () => {
    const prior = { previousYearAuto: { assessedValue: 20 * EOK, isOneHouseOwner: false } };
    expect(notice(houses(2027, [20 * EOK], prior)).join()).not.toContain("직전연도(");
    expect(notice(houses(2028, [20 * EOK], prior)).join()).toContain("직전연도(2027년)의 법으로 계산");
  });
  it("2028은 80% 가능성을 함께 적는다", () => {
    expect(notice(houses(2028, [10 * EOK]))[0]).toContain("80%");
  });
  it("법인은 비율만(공제 개정이 없다), 토지만 있으면 없음", () => {
    expect(notice(houses(2027, [10 * EOK], { taxpayerType: "corporate", corporateHousingType: "general_corp" }))).toHaveLength(1);
    expect(notice({ ...houses(2027, []), landAggregate: { totalOfficialValue: 60 * EOK, propertyTaxBase: 42 * EOK, propertyTaxAmount: 1 } })).toEqual([]);
  });
});
