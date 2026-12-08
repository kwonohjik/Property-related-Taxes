/**
 * 재산세 입력 Zod 스키마 — 도시지역분 세부담상한(v2) 게이트 anchor.
 *
 * H-1 회귀가드: previousYearHousingUrbanTax(도시지역분 직전세액)는 본세 직전세액과 함께만 허용.
 *   → 엔진 "본세 미적용 + 도시만 적용" 경로(echo 손실)를 입력 계층에서 전 차단(UI validate 미러링).
 */

import { describe, it, expect } from "vitest";
import { propertyTaxInputSchema } from "../../lib/validators/property-input";

const housingBase = {
  objectType: "housing" as const,
  publishedPrice: 518_000_000,
  isOneHousehold: true,
  isUrbanArea: true,
  targetDate: "2025-06-01",
};

describe("재산세 Zod — 도시지역분 세부담상한 v2 게이트", () => {
  it("도시지역분 직전세액 + 본세 직전세액 함께 → 통과", () => {
    const r = propertyTaxInputSchema.safeParse({
      ...housingBase,
      previousYearHousingBaseTax: 215_336,
      previousYearHousingUrbanTax: 277_846,
    });
    expect(r.success).toBe(true);
  });

  it("H-1 회귀: 도시지역분만(본세 직전세액 없음) → 차단", () => {
    const r = propertyTaxInputSchema.safeParse({
      ...housingBase,
      previousYearHousingUrbanTax: 277_846, // 본세 미동반
    });
    expect(r.success).toBe(false);
    if (!r.success) {
      expect(JSON.stringify(r.error.issues)).toContain("previousYearHousingUrbanTax");
    }
  });

  // 2026-09-30 P3 — 종전 기대값은 「도시지역분 선택(통과)」이었다. 도시지역분(§112①2호)도 따로 상한을 받으므로
  // (종전 「지방세법」 §122 본문 괄호 「각각의 세액」 · 「지방세법 시행령」 §118 「각각에 대하여 … 각각 산출한 세액」)
  // 도시지역 주택에서 직전 도시지역분을 비우면 엔진이 도시지역분 상한을 건너뛴다(589,872 → 603,330). ⑧은 이미 요구했다.
  it("도시지역 주택 + 본세 직전세액만 → 차단 (도시지역분 상한의 기준이 없다)", () => {
    const r = propertyTaxInputSchema.safeParse({
      ...housingBase,
      previousYearHousingBaseTax: 215_336,
    });
    expect(r.success).toBe(false);
    if (!r.success) {
      expect(r.error.issues.map((i) => i.path.join("."))).toContain("previousYearHousingUrbanTax");
    }
  });

  it("도시지역 아닌 주택 + 본세 직전세액만 → 통과 (도시지역분 없음)", () => {
    const r = propertyTaxInputSchema.safeParse({
      ...housingBase,
      isUrbanArea: false,
      previousYearHousingBaseTax: 215_336,
    });
    expect(r.success).toBe(true);
  });

  it("도시지역분 직전세액은 housing 외 objectType에서 차단", () => {
    const r = propertyTaxInputSchema.safeParse({
      objectType: "building",
      publishedPrice: 1_000_000_000,
      buildingType: "general",
      previousYearHousingUrbanTax: 100_000,
    });
    expect(r.success).toBe(false);
  });
});

/**
 * RO2612 prop-122-urban-cap — 비주택 도시지역분 §122 각각 상한(지방세법 §122 괄호 「각각의 세액」·시행령 §118 「각각 산출한 세액」).
 * 도시지역 + 상한 대상(건축물·토지, 분리과세 저율 제외) + direct 직전 본세 입력 → 직전 도시지역분 필수(⑧과 같은 술어).
 */
describe("재산세 Zod — 비주택 도시지역분 세부담상한(previousYearUrbanTax)", () => {
  const building = { objectType: "building" as const, buildingType: "general" as const, publishedPrice: 1_500_000_000, isUrbanArea: true, targetDate: "2026-06-01" };
  const paths = (r: ReturnType<typeof propertyTaxInputSchema.safeParse>) => (r.success ? [] : r.error.issues.map((i) => i.path.join(".")));

  it("건축물·도시·direct 직전 본세만 → 400(previousYearUrbanTax) · 함께 넣으면 통과", () => {
    expect(paths(propertyTaxInputSchema.safeParse({ ...building, previousYearTax: 1_000_000 }))).toEqual(["previousYearUrbanTax"]);
    expect(propertyTaxInputSchema.safeParse({ ...building, previousYearTax: 1_000_000, previousYearUrbanTax: 700_000 }).success).toBe(true);
    // 0원 = 직전 연도 도시지역분 없음 — ⑧·④와 같이 입력으로 받는다(엔진이 상한 없이 확인 필요 안내)
    expect(propertyTaxInputSchema.safeParse({ ...building, previousYearTax: 1_000_000, previousYearUrbanTax: 0 }).success).toBe(true);
  });

  it("요구하지 않는 경우 — 도시지역 아님 · recompute · 직전 본세 없음 · 2010년 과세분", () => {
    for (const input of [
      { ...building, isUrbanArea: false, previousYearTax: 1_000_000 },
      { ...building, taxCapMode: "recompute" as const, previousYearTaxBase: 600_000_000 },
      { ...building },
      { ...building, targetDate: "2010-06-01", previousYearTax: 1_000_000 },
    ]) {
      expect(propertyTaxInputSchema.safeParse(input).success, JSON.stringify(input)).toBe(true);
    }
  });

  it("2011년 과세분도 각각 상한이라 요구한다(법률 제10221호 부칙 제6조의2①)", () => {
    expect(paths(propertyTaxInputSchema.safeParse({ ...building, targetDate: "2011-06-01", previousYearTax: 1_000_000 }))).toEqual(["previousYearUrbanTax"]);
  });

  it("상한 대상이 아닌 물건(주택·선박·항공기·분리과세 농지)에 previousYearUrbanTax → 400", () => {
    for (const input of [
      { ...housingBase, previousYearUrbanTax: 100_000 },
      { objectType: "vessel" as const, publishedPrice: 100_000_000, isUrbanArea: true, previousYearUrbanTax: 100_000 },
      { objectType: "aircraft" as const, publishedPrice: 100_000_000, isUrbanArea: true, previousYearUrbanTax: 100_000 },
      { objectType: "land" as const, landTaxType: "separated" as const, publishedPrice: 100_000_000, isUrbanArea: true, separateTaxationItem: { isFarmland: true }, previousYearUrbanTax: 100_000 },
    ]) {
      expect(paths(propertyTaxInputSchema.safeParse(input)), input.objectType).toContain("previousYearUrbanTax");
    }
  });

  it("선박·분리과세 농지는 도시·직전 본세가 있어도 도시지역분을 요구하지 않는다", () => {
    expect(propertyTaxInputSchema.safeParse({ objectType: "vessel", publishedPrice: 100_000_000, isUrbanArea: true, previousYearTax: 100_000 }).success).toBe(true);
    expect(propertyTaxInputSchema.safeParse({
      objectType: "land", landTaxType: "separated", publishedPrice: 100_000_000, isUrbanArea: true,
      separateTaxationItem: { isFarmland: true }, previousYearTax: 10_000,
    }).success).toBe(true);
  });
});
