/**
 * 지방세법 §111의2 1세대 1주택 세율 특례 — 납세의무 성립연도 게이트 (법률 제17769호 부칙 제1조·제2조)
 *
 * 법령(2026-12-16 KoreanLaw 부칙 원문 실독, 지방세법 MST 225379 부칙 64건):
 *  - 부칙 제1조 단서: §111의2는 공포한 날(2020.12.29.) 시행. 제3조: 시행 이후 납세의무가 성립하는 분부터 적용.
 *  - 부칙 제2조(<개정 2023.12.29, 2026.12.31>, MST 294261): 「같은 개정규정 시행일부터 2029년 12월 31일까지 성립한 납세의무에 한정하여 적용」.
 *  - 재산세 납세의무 성립시기 = 과세기준일(지방세기본법 §34①8호, 6.1.) — 2029.6.1. 성립분까지.
 *  - 법률 제18294호(2021.7.8.) 부칙 제2조: 9억 기준은 2021.6.1. 현재 납세의무 성립분부터, 제3조: 유효기간은 §111의2와 동일.
 * ⇒ 귀속 2021~2029. 2020 이하(신설 전)·2030 이상(유효기간 후)은 표준세율.
 *
 * 값은 2026-12-16 probe 실측 + 수동 검산: 8억 → FMR 후 과세표준 × 세율 − 누진공제(630,000).
 */
import { describe, it, expect } from "vitest";
import {
  calculatePropertyTax,
  isOneHouseSpecialRateYear,
  oneHouseSpecialLapsedWarning,
} from "../../../lib/tax-engine/property-tax";
import { calculateComprehensiveTax } from "../../../lib/tax-engine/comprehensive-tax";
import { calcPreviousYearEquivalent } from "../../../lib/tax-engine/comprehensive-prior-year";
import { buildHousingPropertyTaxWithCap } from "../../../lib/tax-engine/comprehensive-housing-tax-cap";

const EOK = 100_000_000;
const LAPSED = /연장 여부 확인 필요/;

const prop = (price: number, year: number, isOneHousehold = true) =>
  calculatePropertyTax({
    objectType: "housing",
    publishedPrice: price,
    isOneHousehold,
    targetDate: `${year}-06-01`,
  });

describe("OHY-1 술어 경계 — 2020 ✗ · 2021 ✓ · 2029 ✓ · 2030 ✗", () => {
  it.each([
    [2019, false], [2020, false], [2021, true], [2022, true], [2026, true], [2027, true], [2029, true], [2030, false], [2031, false],
  ])("isOneHouseSpecialRateYear(%i) = %s", (year, expected) => {
    expect(isOneHouseSpecialRateYear(year)).toBe(expected);
  });
});

describe("OHY-2 재산세 계산기(calculatePropertyTax) — 연도 × 9억 경계", () => {
  // 9억 이하: [연도, 특례 여부, 적용 세율, 산출세액] — 5억은 FMR이 연도별로 달라(2026=44%) 세율 구간이 같은 연도끼리만 비교한다.
  it.each([
    // 5억: 2020 = 표준 0.25%(과표 3억) / 2021 = 특례 0.2%(과표 3억) / 2026 = 특례 0.2%(과표 2.2억) / 2027·2029 = 특례 0.2%(과표 3억) / 2030 = 표준 0.25%(과표 3억)
    [2020, false, 0.0025, 570_000],
    [2021, true, 0.002, 420_000],
    [2026, true, 0.002, 260_000],
    [2027, true, 0.002, 420_000],
    [2029, true, 0.002, 420_000],
    [2030, false, 0.0025, 570_000],
  ])("5억 1세대1주택 %i년분 → 특례 %s · 세율 %s · 산출세액 %i", (year, special, rate, tax) => {
    const r = prop(5 * EOK, year);
    expect(r.oneHouseSpecialApplied).toBe(special);
    expect(r.appliedRate).toBe(rate);
    expect(r.calculatedTax).toBe(tax);
    expect(r.determinedTax).toBe(tax);
  });

  it.each([
    // 9억 정확히: 특례 상한 경계(이하) — 연도 안에서만 특례
    [2020, false, 1_530_000], [2021, true, 1_260_000], [2026, true, 787_500], [2027, true, 1_260_000], [2030, false, 1_530_000],
  ])("9억 정확히 %i년분 → 특례 %s · 산출세액 %i", (year, special, tax) => {
    const r = prop(9 * EOK, year);
    expect(r.oneHouseSpecialApplied).toBe(special);
    expect(r.calculatedTax).toBe(tax);
  });

  it.each([2020, 2021, 2026, 2027, 2030])("9억 초과(9억+1원) %i년분 → 연도와 무관하게 표준세율", (year) => {
    expect(prop(9 * EOK + 1, year).oneHouseSpecialApplied).toBe(false);
  });

  it("1세대 1주택 아님(isOneHousehold=false)은 어느 연도도 표준세율 — 연도 게이트가 비특례를 바꾸지 않는다", () => {
    expect(prop(5 * EOK, 2021, false).calculatedTax).toBe(570_000);
    expect(prop(5 * EOK, 2021, false).oneHouseSpecialApplied).toBe(false);
  });

  it("legalBasis — 특례 적용 연도는 §111의2, 유효기간 밖은 §111", () => {
    expect(prop(5 * EOK, 2021).legalBasis).toContain("지방세법 §111의2");
    expect(prop(5 * EOK, 2030).legalBasis).not.toContain("지방세법 §111의2");
  });
});

describe("OHY-3 2030 이후 고지 — 9억 이하 1세대 1주택만, 1건", () => {
  const lapsed = (r: { warnings: string[] }) => r.warnings.filter((w) => LAPSED.test(w));

  it("2030·2031 9억 이하 → 고지 1건 (조문 §111의2·부칙 제2조·2029년 명시)", () => {
    for (const year of [2030, 2031]) {
      const w = lapsed(prop(5 * EOK, year));
      expect(w).toHaveLength(1);
      expect(w[0]).toContain("지방세법 §111의2");
      expect(w[0]).toContain("법률 제17769호 부칙 제2조");
      expect(w[0]).toContain("2029년 과세기준일");
      expect(w[0]).toContain(`${year}년분`);
    }
  });
  it("2026 이하(유효기간 안·신설 전) → 고지 없음", () => {
    for (const year of [2020, 2021, 2026, 2027, 2029]) expect(lapsed(prop(5 * EOK, year))).toHaveLength(0);
  });
  it("2030 9억 초과·1세대 1주택 아님 → 고지 없음 (특례 대상이 아니었다)", () => {
    expect(lapsed(prop(9 * EOK + 1, 2030))).toHaveLength(0);
    expect(lapsed(prop(5 * EOK, 2030, false))).toHaveLength(0);
  });
  it("순수 함수 — 연도·가격 경계", () => {
    expect(oneHouseSpecialLapsedWarning(2029, 5 * EOK)).toBeNull();
    expect(oneHouseSpecialLapsedWarning(2030, 9 * EOK)).not.toBeNull();
    expect(oneHouseSpecialLapsedWarning(2030, 9 * EOK + 1)).toBeNull();
  });
});

describe("OHY-4 종부세 당해연도 재산세(ⓐ) — 같은 연도 게이트 (자동 산출 경로)", () => {
  const cmp = (price: number, year: number) =>
    calculateComprehensiveTax({
      assessmentYear: year,
      isOneHouseOwner: true,
      birthDate: new Date("1960-01-01"),
      acquisitionDate: new Date("2010-01-01"),
      properties: [{ propertyId: "p1", assessedValue: price, exclusionType: "none" }],
    });

  it.each([
    // 8억: 2020 표준 1,290,000 / 2021 특례 1,050,000 / 2026 특례 630,000(FMR 45%) / 2027 특례 1,050,000(FMR 60%) / 2030 표준 1,290,000
    [8 * EOK, 2020, 1_290_000], [8 * EOK, 2021, 1_050_000], [8 * EOK, 2026, 630_000], [8 * EOK, 2027, 1_050_000], [8 * EOK, 2030, 1_290_000],
    // 10억(9억 초과): 연도와 무관하게 표준세율
    [10 * EOK, 2020, 1_770_000], [10 * EOK, 2021, 1_770_000], [10 * EOK, 2026, 1_170_000], [10 * EOK, 2027, 1_770_000],
  ])("%i원 %i년분 주택 재산세 = %i", (price, year, tax) => {
    expect(cmp(price, year).properties[0].propertyTax).toBe(tax);
  });

  it("2030 8억 → 종부세 결과에도 유효기간 고지 1건 / 2027 8억·2030 10억 → 없음", () => {
    expect(cmp(8 * EOK, 2030).warnings.filter((w) => LAPSED.test(w))).toHaveLength(1);
    expect(cmp(8 * EOK, 2027).warnings.filter((w) => LAPSED.test(w))).toHaveLength(0);
    expect(cmp(10 * EOK, 2030).warnings.filter((w) => LAPSED.test(w))).toHaveLength(0);
  });
});

describe("OHY-5 종부세 직전연도 두 경로 — 재산세 계산기와 같은 술어(직전연도 = 귀속연도 − 1)", () => {
  const auto = { assessedValue: 880_000_000, priorHouseValues: [880_000_000], isOneHouseOwner: true };
  it("직전연도 재산세상당액: 직전 2020 표준 · 2021 특례 · 2029 특례 · 2030 표준", () => {
    const eq = (y: number) => calcPreviousYearEquivalent(auto, y, { oneHouseSpecial: true }).propertyTaxEquiv;
    expect(eq(2021)).toBe(1_482_000);
    expect(eq(2022)).toBe(1_218_000);
    expect(eq(2027)).toBe(756_000);
    expect(eq(2028)).toBe(1_218_000);
    expect(eq(2030)).toBe(1_218_000);
    expect(eq(2031)).toBe(1_482_000);
  });
  it("주택별 §122 직전 표준세액(buildHousingPropertyTaxWithCap): 귀속 2021 표준 · 2022 특례 · 2030 특례 · 2031 표준", () => {
    const prior = (y: number) =>
      buildHousingPropertyTaxWithCap(2_070_000, 880_000_000, y, 15 * EOK, true, `${y - 1}-06-01`).priorStandardTax;
    expect(prior(2021)).toBe(1_482_000);
    expect(prior(2022)).toBe(1_218_000);
    expect(prior(2027)).toBe(756_000);
    expect(prior(2028)).toBe(1_218_000);
    expect(prior(2030)).toBe(1_218_000);
    expect(prior(2031)).toBe(1_482_000);
  });
});
