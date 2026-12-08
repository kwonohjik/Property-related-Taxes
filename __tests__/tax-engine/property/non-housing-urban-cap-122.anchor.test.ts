/**
 * anchor: RO2612 prop-122-urban-cap — 비주택 도시지역분(§112①2호·②)에도 본세와 **각각** 세부담상한 150%.
 *
 * 지방세법 §122 본문 괄호(2026.7.1. 시행본 실독): 「해당 재산에 대한 재산세의 산출세액(제112조제1항 각 호 및 같은 조 제2항에 따른
 * 각각의 세액을 말한다)이 … 직전 연도의 해당 재산에 대한 재산세액 상당액의 100분의 150을 초과하는 경우에는 100분의 150에 해당하는 금액」.
 * 시행령 §118 각 호 외의 부분(2026.12.3. 시행본): 「… 산출세액 각각에 대하여 다음 각 호의 방법에 따라 각각 산출한 세액 또는 산출세액 상당액」.
 * 2011년도분: 법률 제10221호 부칙 제6조의2①(2010.12.27. 신설) — 「각각 구분하여 계산」, 도시지역분은 2010년도 도시계획세액 상당액 기준.
 * 시행령 §111 1호 — 전·답·과수원·목장용지·임야는 도시지역분 대상 토지가 아니다. 선박·항공기는 §112① 「토지등」이 아니다.
 *
 * Pre-Do 실측(수정 전 a3ac4a081): 건축물 15억·도시·2026-06-01·직전 본세 1,000,000 → 도시지역분 1,470,000 · 총납부세액 5,042,300 ·
 * splitBase 2,970,000(분할 470,000). recompute 직전 과세표준 6억 → 도시지역분 1,470,000 · 총납부세액 5,942,300 · splitBase 3,720,000.
 * 본세(determinedTax)·지방교육세(§151①6호가 도시지역분 제외)는 어느 경우에도 바뀌지 않는다.
 */
import { describe, it, expect } from "vitest";
import { calculatePropertyTax } from "@/lib/tax-engine/property-tax";
import {
  NON_HOUSING_URBAN_CAP_2011_NOTICE,
  NON_HOUSING_URBAN_CAP_2011_RECOMPUTE_NOTICE,
  NON_HOUSING_URBAN_CAP_MISSING_NOTICE,
  NON_HOUSING_URBAN_CAP_PRE_2011_NOTICE,
  NON_HOUSING_URBAN_CAP_RECOMPUTE_NOTICE,
  NON_HOUSING_URBAN_CAP_TRANSFERRED_NOTICE,
  NON_HOUSING_URBAN_CAP_ZERO_NOTICE,
  isNonHousingUrbanCapTarget,
} from "@/lib/tax-engine/property-tax-urban-cap";
import { PROPERTY } from "@/lib/tax-engine/legal-codes";
import { FACTORY } from "./fixtures/separated-excess-zero-cases";
import type { PropertyTaxInput } from "@/lib/tax-engine/types/property.types";

const calc = (i: Record<string, unknown>) => calculatePropertyTax(i as unknown as PropertyTaxInput);
const BLD = {
  objectType: "building", buildingType: "general", publishedPrice: 1_500_000_000, isUrbanArea: true, targetDate: "2026-06-01",
} as const;

describe("건축물 — direct (시행령 §118 2호 가목 단서: 직전 연도 과세된 도시지역분)", () => {
  it("U-1 직전 도시지역분 700,000 → 도시지역분 1,470,000 → 1,050,000 · 총납부세액 5,042,300 → 4,622,300 · 분할 470,000 → 50,000", () => {
    const r = calc({ ...BLD, previousYearTax: 1_000_000, previousYearUrbanTax: 700_000 });
    expect(r.determinedTax).toBe(1_500_000);
    expect(r.surtax.localEducationTax).toBe(300_000);
    expect(r.surtax.urbanAreaTax).toBe(1_050_000);
    expect(r.totalPayable).toBe(4_622_300);
    expect(r.installment.eligible).toBe(true);
    expect(r.installment.splitBase).toBe(2_550_000);
    expect(r.installment.splitUrbanAreaTax).toBe(1_050_000);
    expect(r.installment.secondPayment).toBe(50_000);
    expect(r.nonHousingUrbanCap).toEqual({
      mode: "direct", priorUrbanTax: 700_000, urbanCalculatedTax: 1_470_000,
      urbanCapLimit: 1_050_000, urbanDeterminedTax: 1_050_000, capped: true,
    });
    expect(r.legalBasis).toContain(PROPERTY.TAX_CAP_URBAN_METHOD);
  });

  it("U-2 직전 도시지역분 600,000 → 도시지역분 900,000 · 총납부세액 4,472,300 · splitBase 2,400,000 ≤ 250만원 → 분할 대상 아님", () => {
    const r = calc({ ...BLD, previousYearTax: 1_000_000, previousYearUrbanTax: 600_000 });
    expect(r.surtax.urbanAreaTax).toBe(900_000);
    expect(r.totalPayable).toBe(4_472_300);
    expect(r.installment.eligible).toBe(false);
    expect(r.installment.firstPayment).toBe(2_400_000);
  });

  it.each([980_000, 1_000_000])("U-3 직전 도시지역분 %i(한도 ≥ 산출) → 상한 안 걸림 — 수정 전과 같다(5,042,300)", (prior) => {
    const r = calc({ ...BLD, previousYearTax: 1_000_000, previousYearUrbanTax: prior });
    expect(r.surtax.urbanAreaTax).toBe(1_470_000);
    expect(r.totalPayable).toBe(5_042_300);
    expect(r.installment.splitBase).toBe(2_970_000);
    expect(r.nonHousingUrbanCap?.capped).toBe(false);
  });

  it("직전 도시지역분만 있고 직전 본세가 없어도 각각이라 도시지역분 상한은 건다(본세는 상한 없음)", () => {
    const r = calc({ ...BLD, previousYearUrbanTax: 700_000 });
    expect(r.determinedTax).toBe(2_625_000);
    expect(r.surtax.urbanAreaTax).toBe(1_050_000);
  });

  it("직전 도시지역분 0원(직전 연도 도시지역분 없음) → 도시지역분 상한 없음 + 직전 연도 비대상 안내(확인 필요) · 미입력 안내는 없음", () => {
    const r = calc({ ...BLD, previousYearTax: 1_000_000, previousYearUrbanTax: 0 });
    expect(r.determinedTax).toBe(1_500_000);
    expect(r.surtax.urbanAreaTax).toBe(1_470_000);
    expect(r.totalPayable).toBe(5_042_300);
    expect(r.warnings).toContain(NON_HOUSING_URBAN_CAP_ZERO_NOTICE);
    expect(r.warnings).not.toContain(NON_HOUSING_URBAN_CAP_MISSING_NOTICE);
    expect("nonHousingUrbanCap" in r).toBe(false);
  });

  it("직전 본세만 있고 도시지역분이 없으면(API 직접 호출 — ⑫가 막는 조합) 도시지역분 상한 없음 + 확인 필요", () => {
    const r = calc({ ...BLD, previousYearTax: 1_000_000 });
    expect(r.surtax.urbanAreaTax).toBe(1_470_000);
    expect(r.totalPayable).toBe(5_042_300);
    expect(r.warnings).toContain(NON_HOUSING_URBAN_CAP_MISSING_NOTICE);
    expect("nonHousingUrbanCap" in r).toBe(false);
  });
});

describe("건축물 — recompute (시행령 §118 2호 가목 본문: 직전 과세표준 × 1천분의 1.4)", () => {
  it("U-4 직전 과세표준 6억 → 직전 도시지역분 840,000 · 한도 1,260,000 · 총납부세액 5,942,300 → 5,732,300 · 분할 1,010,000", () => {
    const r = calc({ ...BLD, taxCapMode: "recompute", previousYearTaxBase: 600_000_000 });
    expect(r.determinedTax).toBe(2_250_000);
    expect(r.surtax.localEducationTax).toBe(450_000);
    expect(r.surtax.urbanAreaTax).toBe(1_260_000);
    expect(r.totalPayable).toBe(5_732_300);
    expect(r.installment.splitBase).toBe(3_510_000);
    expect(r.installment.secondPayment).toBe(1_010_000);
    expect(r.nonHousingUrbanCap).toEqual({
      mode: "recompute", priorUrbanTax: 840_000, priorTaxBase: 600_000_000, urbanCalculatedTax: 1_470_000,
      urbanCapLimit: 1_260_000, urbanDeterminedTax: 1_260_000, capped: true,
    });
    expect(r.warnings).toContain(NON_HOUSING_URBAN_CAP_RECOMPUTE_NOTICE);
  });

  it("recompute에서는 직전 도시지역분 입력을 읽지 않는다", () => {
    const r = calc({ ...BLD, taxCapMode: "recompute", previousYearTaxBase: 600_000_000, previousYearUrbanTax: 100_000 });
    expect(r.surtax.urbanAreaTax).toBe(1_260_000);
  });
});

describe("상한 대상이 아니면 회귀 0", () => {
  it("U-5 도시지역 아님 → 도시지역분 0 · 결과에 nonHousingUrbanCap 키 없음", () => {
    const r = calc({ ...BLD, isUrbanArea: false, previousYearTax: 1_000_000, previousYearUrbanTax: 700_000 });
    expect(r.surtax.urbanAreaTax).toBe(0);
    expect(r.totalPayable).toBe(3_572_300);
    expect("nonHousingUrbanCap" in r).toBe(false);
  });

  it.each(["vessel", "aircraft"] as const)("%s — §112① 「토지등」이 아니라 도시지역분 0 · 상한 경로 없음(과세 범위는 urban-area-tax-scope-111.anchor)", (objectType) => {
    const base = { objectType, publishedPrice: 1_000_000_000, isUrbanArea: true, targetDate: "2026-06-01", previousYearTax: 1_000_000 };
    const before = calc(base);
    const after = calc({ ...base, previousYearUrbanTax: 100_000 });
    expect(before.surtax.urbanAreaTax).toBe(0);
    expect(after.surtax.urbanAreaTax).toBe(before.surtax.urbanAreaTax);
    expect(after.totalPayable).toBe(before.totalPayable);
    expect("nonHousingUrbanCap" in after).toBe(false);
    expect(after.warnings).not.toContain(NON_HOUSING_URBAN_CAP_MISSING_NOTICE);
  });

  it("U-6 주택(§122 단서) — 비주택 칸을 넣어도 결과가 바이트 단위로 같다", () => {
    const base = { objectType: "housing", publishedPrice: 900_000_000, isUrbanArea: true, targetDate: "2026-06-01" };
    expect(JSON.stringify(calc({ ...base, previousYearUrbanTax: 100_000 }))).toBe(JSON.stringify(calc(base)));
  });

  it("isNonHousingUrbanCapTarget — 건축물·토지 3분류 대상, 분리과세 저율(농지·목장·보전산지)·선박·항공기·주택 제외", () => {
    expect(isNonHousingUrbanCapTarget({ objectType: "building" })).toBe(true);
    expect(isNonHousingUrbanCapTarget({ objectType: "land", landTaxType: "comprehensive_aggregate" })).toBe(true);
    expect(isNonHousingUrbanCapTarget({ objectType: "land", landTaxType: "separate_aggregate" })).toBe(true);
    expect(isNonHousingUrbanCapTarget({ objectType: "land", landTaxType: "separated", separateTaxationItem: { isFactoryLand: true } as never })).toBe(true);
    for (const st of [{ isFarmland: true }, { isLivestockFarm: true }, { isProtectedForest: true }]) {
      expect(isNonHousingUrbanCapTarget({ objectType: "land", landTaxType: "separated", separateTaxationItem: st })).toBe(false);
    }
    for (const objectType of ["housing", "vessel", "aircraft"]) expect(isNonHousingUrbanCapTarget({ objectType })).toBe(false);
  });
});

describe("U-7 토지 경로 배선 (calcSurtax override)", () => {
  const COMP = {
    objectType: "land", landTaxType: "comprehensive_aggregate", publishedPrice: 3_000_000_000, isUrbanArea: true,
    targetDate: "2026-06-01", otherComprehensiveValue: 0,
  } as const;

  it("종합합산 direct — 직전 본세 5,000,000 + 도시지역분 1,000,000 → 도시지역분 2,940,000 → 1,500,000 · 총납부세액 11,940,000 → 10,500,000", () => {
    const r = calc({ ...COMP, previousYearTax: 5_000_000, previousYearUrbanTax: 1_000_000 });
    expect(r.determinedTax).toBe(7_500_000);
    expect(r.surtax.localEducationTax).toBe(1_500_000);
    expect(r.surtax.urbanAreaTax).toBe(1_500_000);
    expect(r.totalPayable).toBe(10_500_000);
    expect(r.installment.splitBase).toBe(9_000_000);
    expect(r.installment.secondPayment).toBe(4_500_000);
    expect(r.nonHousingUrbanCap?.urbanCalculatedTax).toBe(2_940_000);
  });

  it("종합합산 recompute — 직전 과세표준 20억 → 직전 도시지역분 2,800,000 · 한도 4,200,000 ≥ 산출 2,940,000 → 그대로", () => {
    const r = calc({ ...COMP, taxCapMode: "recompute", previousYearTaxBase: 2_000_000_000 });
    expect(r.surtax.urbanAreaTax).toBe(2_940_000);
    expect(r.nonHousingUrbanCap).toMatchObject({ mode: "recompute", priorUrbanTax: 2_800_000, urbanCapLimit: 4_200_000, capped: false });
  });

  const SA_ITEM = {
    id: "p1", jurisdictionCode: "000000", landArea: 300, officialLandPrice: 1_000_000,
    zoningDistrict: "commercial", buildingFloorArea: 100, buildingPermit: "yes",
  } as const;
  const SA = {
    objectType: "land", landTaxType: "separate_aggregate", publishedPrice: 300_000_000, isUrbanArea: true, targetDate: "2026-06-01",
    otherSeparateAggregateValue: 0, otherComprehensiveValue: 0,
  } as const;

  it("별도합산(이관분 없음) direct — 직전 도시지역분 100,000 → 도시지역분 294,000 → 150,000", () => {
    const r = calc({ ...SA, separateAggregateItem: SA_ITEM, previousYearTax: 300_000, previousYearUrbanTax: 100_000 });
    expect(r.nonHousingUrbanCap).toMatchObject({ urbanCalculatedTax: 294_000, urbanCapLimit: 150_000, capped: true });
    expect(r.surtax.urbanAreaTax).toBe(150_000);
    expect(r.totalPayable).toBe(r.determinedTax + r.surtax.localEducationTax + 150_000);
  });

  it("별도합산 이관분 있음(바닥면적 50㎡ → 150㎡ 초과) direct — 본세처럼 도시지역분도 상한 없음 + 안내", () => {
    const item = { ...SA_ITEM, buildingFloorArea: 50 };
    const without = calc({ ...SA, separateAggregateItem: item, previousYearTax: 300_000 });
    const r = calc({ ...SA, separateAggregateItem: item, previousYearTax: 300_000, previousYearUrbanTax: 100_000 });
    expect(r.surtax.urbanAreaTax).toBe(without.surtax.urbanAreaTax);
    expect(r.totalPayable).toBe(without.totalPayable);
    expect("nonHousingUrbanCap" in r).toBe(false);
    expect(r.warnings).toContain(NON_HOUSING_URBAN_CAP_TRANSFERRED_NOTICE);
    expect(without.warnings).not.toContain(NON_HOUSING_URBAN_CAP_MISSING_NOTICE);
  });

  const SEP = { objectType: "land", landTaxType: "separated", isUrbanArea: true, targetDate: "2026-06-01" } as const;

  it("분리과세 단독(공장 8억 — 한도 안) direct — 도시지역분 784,000 → 600,000 · 총납부세액 1,140,000", () => {
    const r = calc({ ...SEP, publishedPrice: 800_000_000, separateTaxationItem: FACTORY, previousYearTax: 300_000, previousYearUrbanTax: 400_000 });
    expect(r.determinedTax).toBe(450_000);
    expect(r.surtax.localEducationTax).toBe(90_000);
    expect(r.surtax.urbanAreaTax).toBe(600_000);
    expect(r.totalPayable).toBe(1_140_000);
  });

  it("분리과세 농지(시행령 §111 1호 — 도시지역분 대상 아님) — 상한 경로 없음", () => {
    const base = { ...SEP, publishedPrice: 100_000_000, separateTaxationItem: { isFarmland: true }, previousYearTax: 10_000 };
    const r = calc({ ...base, previousYearUrbanTax: 1_000 });
    expect(r.surtax.urbanAreaTax).toBe(calc(base).surtax.urbanAreaTax);
    expect("nonHousingUrbanCap" in r).toBe(false);
  });

  const F_EX = { ...SEP, publishedPrice: 1_500_000_000, separateTaxationItem: { ...FACTORY, factoryTotalLandArea: 15000 }, otherComprehensiveValue: 0 };

  it("분리과세 공장 한도 초과(이관분) direct — 상한 없음 + 안내", () => {
    const without = calc({ ...F_EX, previousYearTax: 500_000 });
    const r = calc({ ...F_EX, previousYearTax: 500_000, previousYearUrbanTax: 100_000 });
    expect(r.surtax.urbanAreaTax).toBe(without.surtax.urbanAreaTax);
    expect(r.warnings).toContain(NON_HOUSING_URBAN_CAP_TRANSFERRED_NOTICE);
  });

  it("분리과세 공장 한도 초과 recompute — 직전 과세표준 5억 → 직전 도시지역분 700,000 · 한도 1,050,000 → 도시지역분 1,470,000 → 1,050,000", () => {
    const r = calc({ ...F_EX, taxCapMode: "recompute", previousYearTaxBase: 500_000_000 });
    expect(r.nonHousingUrbanCap).toMatchObject({ mode: "recompute", priorUrbanTax: 700_000, urbanCalculatedTax: 1_470_000, urbanCapLimit: 1_050_000 });
    expect(r.surtax.urbanAreaTax).toBe(1_050_000);
    expect(r.installment.splitUrbanAreaTax).toBe(1_050_000);
  });
});

describe("U-8 연혁 — 2011년도분은 부칙 제6조의2①로 각각 구분(도시지역분 기준 = 2010년도 도시계획세액 상당액)", () => {
  it("2011 direct — 다른 연도와 같이 각각 상한 + 「2010년도 도시계획세액 상당액」 안내", () => {
    const r = calc({ ...BLD, targetDate: "2011-06-01", previousYearTax: 1_000_000, previousYearUrbanTax: 700_000 });
    expect(r.determinedTax).toBe(1_500_000);
    expect(r.surtax.urbanAreaTax).toBe(1_050_000);
    expect(r.warnings).toContain(NON_HOUSING_URBAN_CAP_2011_NOTICE);
    expect(r.legalBasis).toContain(PROPERTY.TAX_CAP_URBAN_2011);
  });

  // 구 지방세법 §237①(법률 제10340호, 2010.6.4. 공포·2010.7.5. 시행 — MST 105687 실독) 도시계획세 표준세율 1,000분의 1.5 → 1.4,
  // 같은 법 부칙 제8조 「이 법 시행 후 최초로 부과ㆍ징수하는 분부터 적용」. 과세표준은 구 §236 → 구 §187(재산세 과세표준).
  it("2011 recompute — 2010년도 도시계획세 상당액 = 직전 과세표준 × 1천분의 1.4로 다른 연도와 같이 각각 상한 + 부과 시기·조례 세율 확인 필요", () => {
    const r = calc({ ...BLD, targetDate: "2011-06-01", taxCapMode: "recompute", previousYearTaxBase: 600_000_000 });
    expect(r.surtax.urbanAreaTax).toBe(1_260_000);
    expect(r.nonHousingUrbanCap).toEqual({
      mode: "recompute", priorUrbanTax: 840_000, priorTaxBase: 600_000_000, urbanCalculatedTax: 1_470_000,
      urbanCapLimit: 1_260_000, urbanDeterminedTax: 1_260_000, capped: true,
    });
    expect(r.warnings).toContain(NON_HOUSING_URBAN_CAP_2011_RECOMPUTE_NOTICE);
    expect(r.warnings).not.toContain(NON_HOUSING_URBAN_CAP_RECOMPUTE_NOTICE);
    expect(r.legalBasis).toContain(PROPERTY.TAX_CAP_URBAN_2011);
    // 2012년과 같은 도시지역분(1,260,000) — 2011만 210,000원 과대였던 결함
    const r2012 = calc({ ...BLD, targetDate: "2012-06-01", taxCapMode: "recompute", previousYearTaxBase: 600_000_000 });
    expect(r.surtax.urbanAreaTax).toBe(r2012.surtax.urbanAreaTax);
  });

  it("2010 — 도시계획세 별도 세목 시기라 상한 계산 안 함 + 확인 필요", () => {
    const r = calc({ ...BLD, targetDate: "2010-06-01", previousYearTax: 1_000_000, previousYearUrbanTax: 700_000 });
    expect(r.surtax.urbanAreaTax).toBe(1_470_000);
    expect(r.warnings).toContain(NON_HOUSING_URBAN_CAP_PRE_2011_NOTICE);
  });
});
