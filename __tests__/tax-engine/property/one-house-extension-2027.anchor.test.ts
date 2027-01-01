/**
 * 지방세법 §111의2 특례 2029년 성립분까지 연장(법률 제17769호 부칙 제2조 <개정 2026.12.31>) — anchor.
 * 계획: docs/00-pm/2027-amendment-gap-fix.plan.md A-3 (PT1-A1~A12).
 * 손계산: 2027년분 1주택 공정시장가액비율은 본칙 60%(영 §109①2호 단서는 2026년분까지).
 */
import { describe, it, expect } from "vitest";
import { calculatePropertyTax } from "@/lib/tax-engine/property-tax";
import { calculateComprehensiveTax } from "@/lib/tax-engine/comprehensive-tax";
import type { ComprehensiveTaxInput } from "@/lib/tax-engine/types/comprehensive.types";
import type { PropertyTaxInput } from "@/lib/tax-engine/types/property.types";

const EOK = 100_000_000;
const LAPSED = /연장 여부 확인 필요/;
const FMR_NOTICE = /43~45%/;

const calc = (price: number, date = "2027-06-01", extra: Partial<PropertyTaxInput> = {}) =>
  calculatePropertyTax({
    objectType: "housing",
    publishedPrice: price,
    isOneHousehold: true,
    isUrbanArea: true,
    targetDate: date,
    ...extra,
  });

describe("PT1 재산세 — 2027~2029년분 특례세율", () => {
  it.each([
    // [ID, 공시가격, 본세, 도시지역분, 교육세, 합계(소방분 없음)]
    ["A1", 5 * EOK, 420_000, 420_000, 84_000, 924_000],
    ["A2", 1 * EOK, 30_000, 84_000, 6_000, 120_000],
    ["A3", 8 * EOK, 1_050_000, 672_000, 210_000, 1_932_000],
  ])("PT1-%s %i → 본세 %i · 합계 %i", (_id, price, main, urban, edu, total) => {
    const r = calc(price);
    expect(r.determinedTax).toBe(main);
    expect(r.surtax.urbanAreaTax).toBe(urban);
    expect(r.surtax.localEducationTax).toBe(edu);
    expect(r.totalPayable).toBe(total);
    expect(r.oneHouseSpecialApplied).toBe(true);
  });

  it("PT1-A4 9억 정확히 → 1,260,000 · PT1-A5 9억+1원 → 1,530,000(표준세율 불변)", () => {
    expect(calc(9 * EOK).determinedTax).toBe(1_260_000);
    const over = calc(9 * EOK + 1);
    expect(over.determinedTax).toBe(1_530_000);
    expect(over.oneHouseSpecialApplied).toBe(false);
  });

  it("PT1-A6 기한 경계 — 2029년분 420,000 · 2030년분 570,000 + 실효 고지(2029년)", () => {
    const y2029 = calc(5 * EOK, "2029-06-01");
    expect(y2029.determinedTax).toBe(420_000);
    expect(y2029.warnings.filter((w) => LAPSED.test(w))).toHaveLength(0);
    const y2030 = calc(5 * EOK, "2030-06-01");
    expect(y2030.determinedTax).toBe(570_000);
    const w = y2030.warnings.filter((s) => LAPSED.test(s));
    expect(w).toHaveLength(1);
    expect(w[0]).toContain("2029년 과세기준일");
  });

  it("PT1-A7 직전 공시 4억 과세표준상한 — 본세 330,000 · 합계 753,000", () => {
    // 상한 4억×60% + 3억×5% = 2.55억 → 120,000 + 1.05억×0.2% = 330,000 · 도시 357,000 · 교육 66,000
    const r = calc(5 * EOK, "2027-06-01", { priorYearPublishedPrice: 4 * EOK });
    expect(r.taxBase).toBe(255_000_000);
    expect(r.determinedTax).toBe(330_000);
    expect(r.totalPayable).toBe(753_000);
  });

  it("1주택 공정시장가액비율 60% 고지 — 2027년분 1건, 2026년분·1주택 아님은 없음", () => {
    const notices = (r: { warnings: string[] }) => r.warnings.filter((w) => FMR_NOTICE.test(w));
    expect(notices(calc(5 * EOK))).toHaveLength(1);
    expect(notices(calc(12 * EOK))).toHaveLength(1); // 비율 특례는 9억 초과 주택도 대상
    expect(notices(calc(5 * EOK, "2026-06-01"))).toHaveLength(0);
    expect(notices(calc(5 * EOK, "2027-06-01", { isOneHousehold: false }))).toHaveLength(0);
  });
});

function comp(
  year: number,
  price: number,
  patch: Partial<ComprehensiveTaxInput> = {},
): ComprehensiveTaxInput {
  return {
    assessmentYear: year,
    isOneHouseOwner: true,
    birthDate: new Date("1990-01-01"),
    acquisitionDate: new Date(`${year - 1}-01-01`),
    properties: [{ propertyId: "p1", assessedValue: price, exclusionType: "none" }],
    ...patch,
  };
}

/** 1세대1주택 15억·30억 거주, 직전 공시 자동계산 + 주택의 직전 본세 입력 */
function compPrior(
  year: number,
  price: number,
  priorPrice: number,
  priorBase: number,
) {
  return calculateComprehensiveTax(
    comp(year, price, {
      properties: [
        {
          propertyId: "p1",
          assessedValue: price,
          exclusionType: "none",
          previousYearHousingBaseTax: priorBase,
          residenceStatus: "resident",
        },
      ],
      previousYearAuto: {
        assessedValue: priorPrice,
        priorHouseValues: [priorPrice],
        isOneHouseOwner: true,
        birthDate: new Date("1990-01-01"),
        acquisitionDate: new Date(`${year - 1}-01-01`),
      },
    }),
  );
}

describe("PT1 종부세 — 특례 연장이 당해·직전 상당액에 반영", () => {
  it("PT1-A8 2027 1주택 8억 — 주택 재산세 1,050,000 · 실효 고지 0건 · 종부세 0", () => {
    const r = calculateComprehensiveTax(comp(2027, 8 * EOK));
    expect(r.properties[0].propertyTax).toBe(1_050_000);
    expect(r.warnings.filter((w) => LAPSED.test(w))).toHaveLength(0);
    expect(r.determinedHousingTax).toBe(0);
  });

  it("PT1-A9 직전연도 상당액(8.8억) — 귀속 2028·2030 1,218,000 / 2031 1,482,000", () => {
    const eq = (year: number) =>
      compPrior(year, 15 * EOK, 880_000_000, 1_218_000).previousYearEquivalent?.propertyTaxEquiv;
    expect(eq(2028)).toBe(1_218_000);
    expect(eq(2030)).toBe(1_218_000);
    expect(eq(2031)).toBe(1_482_000);
  });

  it.each([
    // [ID, 당해, 직전 공시, 직전 본세, 결정세액, 농특세 포함]
    ["A10", 2028, 15 * EOK, 880_000_000, 1_218_000, 243_600, 292_320],
    ["A11", 2028, 30 * EOK, 900_000_000, 1_260_000, 252_000, 302_400],
  ])("PT1-%s 세부담상한 — 결정세액", (_id, year, price, prior, base, determined, total) => {
    const r = compPrior(year, price, prior, base);
    expect(r.determinedHousingTax).toBe(determined);
    expect(r.determinedHousingTax + r.housingRuralSpecialTax).toBe(total);
  });

  it("PT1-A12 2027 15억, 직전(2026) 8.8억, 직전 본세 756,000 — 결정세액 151,200(불변)", () => {
    expect(compPrior(2027, 15 * EOK, 880_000_000, 756_000).determinedHousingTax).toBe(151_200);
  });
});
