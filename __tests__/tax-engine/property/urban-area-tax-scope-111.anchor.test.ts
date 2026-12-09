/**
 * anchor: RO2612 별건 2 — 재산세 도시지역분 대상 범위(지방세법 §112①·시행령 §111).
 *
 * 지방세법 §112①(2026.7.1. 시행본 실독): 「…재산세 도시지역분 적용대상 지역 안에 있는 대통령령으로 정하는 토지, 건축물 또는 주택
 * (이하 이 조에서 "토지등"이라 한다)에 대하여는 … 제1호에 따른 세액에 제2호에 따른 세액을 합산하여 산출한 세액을 재산세액으로 부과할 수 있다」
 * — 선박·항공기는 「토지등」이 아니다.
 * 시행령 §111 1호(2026.12.3. 시행본 실독): 「토지: 법 제9장에 따른 재산세 과세대상 토지 중 전ㆍ답ㆍ과수원ㆍ목장용지ㆍ임야를 제외한 토지와
 * 「도시개발법」에 따라 환지 방식으로 시행하는 도시개발구역의 토지로서 환지처분의 공고가 된 모든 토지…」 — 분리과세 저율 3종(농지·목장용지·임야,
 * 시행령 §102①2호·3호·②)은 모두 제외 지목이다. 목장용지 기준면적 초과로 종합합산에 넘어간 부분도 지목은 목장용지다.
 *
 * Pre-Do 실측(수정 전 master 4a973fd6b, 과세연도 2026·DB 세율 미전달):
 *   선박 일반 10억 도시지역분 980,000 · 총 4,672,300 · §118 splitBase 3,080,000 / 항공기 10억 980,000 · 총 3,500,000
 *   농지 10억 980,000 · 총 1,568,000 / 농지 50억 4,900,000 · 총 7,840,000 · §118 대상(3,675,000/3,675,000)
 *   임야 10억 총 1,568,000 / 목장(도시·1989년 이전 소유) 3천만 29,400 · 총 47,040 / 목장 2,000㎡(초과 1,375㎡ 이관) 98,000 · 총 231,874
 * 수정 후는 같은 입력의 isUrbanArea=false 값과 같다. 공장·염전·건축물·종합합산·주택은 그대로다(회귀 기준).
 *
 * 선박·항공기 과세표준(지방세법 §110② 시가표준액) 금액은 vessel-aircraft-tax-base-110-2.anchor.test.ts가 고정하므로 여기서는 원 단위로 고정하지 않고
 * 「도시지역 토글 OFF와 같은 결과」·「splitBase = 결정세액(도시지역분 없음)」으로 고정한다.
 */
import { describe, it, expect } from "vitest";
import { calculatePropertyTax } from "@/lib/tax-engine/property-tax";
import {
  URBAN_AREA_TAX_LOW_RATE_LAND_NOTICE,
  URBAN_AREA_TAX_VESSEL_AIRCRAFT_NOTICE,
  isNonHousingUrbanCapTarget,
  isUrbanAreaTaxTarget,
  urbanLandCategoryUnknownNotice,
} from "@/lib/tax-engine/property-tax-urban-cap";
import { PROPERTY } from "@/lib/tax-engine/legal-codes";
import { FACTORY, PASTURE } from "./fixtures/separated-excess-zero-cases";
import type { PropertyTaxInput } from "@/lib/tax-engine/types/property.types";

const calc = (i: Record<string, unknown>) => calculatePropertyTax(i as unknown as PropertyTaxInput);
const URBAN_112 = "지방세법 §112";
const SEP = { objectType: "land", landTaxType: "separated", targetDate: "2026-06-01" } as const;
const PASTURE_URBAN = { ...PASTURE, pastureIsUrbanArea: true, pastureOwnedBefore1990: true } as const;

describe("선박·항공기 — §112① 「토지등」 아님 → 도시지역분 0", () => {
  it.each([
    ["vessel 일반", { objectType: "vessel", publishedPrice: 1_000_000_000 }],
    ["vessel 고급", { objectType: "vessel", vesselType: "luxury", publishedPrice: 100_000_000 }],
    ["aircraft", { objectType: "aircraft", publishedPrice: 1_000_000_000 }],
  ] as const)("%s — 도시지역 토글 ON이어도 OFF와 세액·§118이 같다", (_l, obj) => {
    const base = { ...obj, targetDate: "2026-06-01" };
    const on = calc({ ...base, isUrbanArea: true });
    const off = calc({ ...base, isUrbanArea: false });
    expect(on.surtax.urbanAreaTax).toBe(0);
    expect(on.totalSurtax).toBe(off.totalSurtax);
    expect(on.totalPayable).toBe(off.totalPayable);
    expect(on.installment).toEqual(off.installment);
    expect(on.installment.splitBase).toBe(on.determinedTax);
    expect(on.legalBasis).not.toContain(URBAN_112);
    expect("nonHousingUrbanCap" in on).toBe(false);
    expect(on.warnings).toContain(URBAN_AREA_TAX_VESSEL_AIRCRAFT_NOTICE);
    expect(off.warnings).not.toContain(URBAN_AREA_TAX_VESSEL_AIRCRAFT_NOTICE);
  });
});

describe("분리과세 저율 토지(전·답·과수원·목장용지·임야) — 시행령 §111 1호 제외 → 도시지역분 0", () => {
  it("농지 10억 — 도시지역분 980,000 → 0 · 총납부세액 1,568,000 → 588,000", () => {
    const r = calc({ ...SEP, publishedPrice: 1_000_000_000, isUrbanArea: true, separateTaxationItem: { isFarmland: true } });
    expect(r.determinedTax).toBe(490_000);
    expect(r.surtax.urbanAreaTax).toBe(0);
    expect(r.totalPayable).toBe(588_000);
    expect(r.legalBasis).not.toContain(URBAN_112);
    expect(r.warnings).toContain(URBAN_AREA_TAX_LOW_RATE_LAND_NOTICE);
  });

  it("저율 토지 고지 — 시행령 §111 1호 법령 상수 · 환지처분 공고 단서 확인 필요 · 「보전산지」 표현 없음 · 토글 OFF면 고지 없음", () => {
    expect(URBAN_AREA_TAX_LOW_RATE_LAND_NOTICE).toContain(`${PROPERTY.URBAN_AREA_TAX_SCOPE} 제1호`);
    // 환지 단서도 지방세법 §112③(공공시설 미집행·개발제한구역 무이용 토지) 제외가 남으므로 단정하지 않는다
    expect(URBAN_AREA_TAX_LOW_RATE_LAND_NOTICE).toContain("환지처분의 공고가 된 토지는 지목과 관계없이 도시지역분 대상이 될 수 있습니다");
    expect(URBAN_AREA_TAX_LOW_RATE_LAND_NOTICE).toContain(`${PROPERTY.URBAN_AREA_TAX} 제3항에 따라 과세대상에서 제외되는 토지는 제외) — 확인 필요`);
    expect(URBAN_AREA_TAX_LOW_RATE_LAND_NOTICE).not.toContain("도시지역분 대상입니다");
    expect(URBAN_AREA_TAX_LOW_RATE_LAND_NOTICE).not.toContain("보전산지");
    const off = calc({ ...SEP, publishedPrice: 1_000_000_000, isUrbanArea: false, separateTaxationItem: { isFarmland: true } });
    expect(off.warnings).not.toContain(URBAN_AREA_TAX_LOW_RATE_LAND_NOTICE);
  });

  it("농지 50억 — §118 분할납부 대상(3,675,000/3,675,000) → 비대상(splitBase 2,450,000) · 총 7,840,000 → 2,940,000", () => {
    const r = calc({ ...SEP, publishedPrice: 5_000_000_000, isUrbanArea: true, separateTaxationItem: { isFarmland: true } });
    expect(r.surtax.urbanAreaTax).toBe(0);
    expect(r.totalPayable).toBe(2_940_000);
    expect(r.installment.eligible).toBe(false);
    expect(r.installment.splitBase).toBe(2_450_000);
  });

  it("임야 10억 — 총납부세액 1,568,000 → 588,000", () => {
    const r = calc({ ...SEP, publishedPrice: 1_000_000_000, isUrbanArea: true, separateTaxationItem: { isProtectedForest: true } });
    expect(r.surtax.urbanAreaTax).toBe(0);
    expect(r.totalPayable).toBe(588_000);
  });

  it("목장용지(기준면적 이내·도시지역·1989년 이전 소유) 3천만 — 도시지역분 29,400 → 0 · 총 47,040 → 17,640", () => {
    const r = calc({ ...SEP, publishedPrice: 30_000_000, isUrbanArea: true, separateTaxationItem: PASTURE_URBAN });
    expect(r.surtax.urbanAreaTax).toBe(0);
    expect(r.totalPayable).toBe(17_640);
  });

  it("목장용지 2,000㎡(초과 1,375㎡ 종합합산 이관) — 이관분도 지목은 목장용지 → 도시지역분 98,000 → 0 · 총 231,874 → 133,874", () => {
    const r = calc({
      ...SEP, publishedPrice: 100_000_000, isUrbanArea: true,
      separateTaxationItem: { ...PASTURE_URBAN, pastureTotalLandArea: 2000 },
    });
    expect(r.landSplit).toBeDefined();
    expect(r.determinedTax).toBe(111_562);
    expect(r.surtax.urbanAreaTax).toBe(0);
    expect(r.totalPayable).toBe(133_874);
    expect(r.installment.splitBase).toBe(111_562);
    expect(r.legalBasis).not.toContain(URBAN_112);
    expect(r.warnings.filter((w) => w === URBAN_AREA_TAX_LOW_RATE_LAND_NOTICE)).toHaveLength(1);
  });
});

describe("회귀 기준 — 도시지역분 대상은 그대로", () => {
  it.each([
    ["분리과세 공장 8억", { ...SEP, publishedPrice: 800_000_000, separateTaxationItem: FACTORY }, 784_000, 2_128_000],
    ["분리과세 염전 1억", { ...SEP, publishedPrice: 100_000_000, separateTaxationItem: { isSaltField: true } }, 98_000, 266_000],
    ["종합합산 10억", { objectType: "land", landTaxType: "comprehensive_aggregate", publishedPrice: 1_000_000_000, targetDate: "2026-06-01" }, 980_000, 4_880_000],
    ["건축물 10억", { objectType: "building", buildingType: "general", publishedPrice: 1_000_000_000, targetDate: "2026-06-01" }, 980_000, 4_252_300],
    ["주택 5억", { objectType: "housing", publishedPrice: 500_000_000, targetDate: "2026-06-01" }, 420_000, 1_104_000],
  ] as const)("%s — 도시지역분 %d · 총납부세액 %d", (_l, obj, urban, total) => {
    const r = calc({ ...obj, isUrbanArea: true });
    expect(r.surtax.urbanAreaTax).toBe(urban);
    expect(r.totalPayable).toBe(total);
    expect(r.legalBasis).toContain(URBAN_112);
  });
});

describe("종합합산·별도합산 토지 — 지목 질문 미입력은 대상 유지 + 확인 필요(시행령 §111 1호 · RO2612 별건 3)", () => {
  // 지목 질문(`urbanExcludedLandCategory`)을 거치지 않는 내부 호출(미입력)은 종전처럼 도시지역분을 계산하고 「모름」과 같은 확인 필요 고지를 싣는다.
  // 「예」·「아니오」 분기 수치는 urban-aggregate-land-category-111.anchor.test.ts가 고정한다.
  const UNKNOWN_2026 = urbanLandCategoryUnknownNotice(2026);
  it("종합합산 + 도시지역 → 지목 확인 필요 고지 · 도시지역 아님 → 고지 없음 · 분리과세 공장·건축물 → 고지 없음", () => {
    const agg = { objectType: "land", landTaxType: "comprehensive_aggregate", publishedPrice: 1_000_000_000, targetDate: "2026-06-01" };
    expect(calc({ ...agg, isUrbanArea: true }).warnings).toContain(UNKNOWN_2026);
    expect(calc({ ...agg, isUrbanArea: false }).warnings).not.toContain(UNKNOWN_2026);
    const factory = calc({ ...SEP, publishedPrice: 800_000_000, isUrbanArea: true, separateTaxationItem: FACTORY });
    expect(factory.warnings).not.toContain(UNKNOWN_2026);
    expect(factory.warnings).not.toContain(URBAN_AREA_TAX_LOW_RATE_LAND_NOTICE);
    const bld = calc({ objectType: "building", buildingType: "general", publishedPrice: 1_000_000_000, targetDate: "2026-06-01", isUrbanArea: true });
    expect(bld.warnings).not.toContain(UNKNOWN_2026);
  });

  it("고지 문구 — 「공부상·사실상 확인 필요」 대신 판정 기준(사실상 현황)을 밝히고 법령 상수로 인용", () => {
    expect(UNKNOWN_2026).toContain(`${PROPERTY.URBAN_AREA_TAX_SCOPE} 제1호`);
    expect(UNKNOWN_2026).toContain(`${PROPERTY.ACTUAL_STATUS_TAXATION} 본문`);
    expect(UNKNOWN_2026).not.toContain("공부상·사실상");
    expect(UNKNOWN_2026.endsWith("확인 필요.")).toBe(true);
    expect(URBAN_AREA_TAX_VESSEL_AIRCRAFT_NOTICE).toContain(`${PROPERTY.URBAN_AREA_TAX} 제1항`);
  });
});

describe("술어 표 — isUrbanAreaTaxTarget ⊇ isNonHousingUrbanCapTarget(주택만 차이)", () => {
  const LOW = [{ isFarmland: true }, { isLivestockFarm: true }, { isProtectedForest: true }];
  const SEP_TARGET = [{ isFactoryLand: true }, { isSaltField: true }, { isTerminalOrParking: true }, { isGolfCourse: true }, { isHighClassEntertainment: true }];
  const grid: Array<[string, Parameters<typeof isUrbanAreaTaxTarget>[0], boolean]> = [
    ["housing", { objectType: "housing" }, true],
    ["building", { objectType: "building" }, true],
    ["vessel", { objectType: "vessel" }, false],
    ["aircraft", { objectType: "aircraft" }, false],
    ["종합합산", { objectType: "land", landTaxType: "comprehensive_aggregate" }, true],
    ["별도합산", { objectType: "land", landTaxType: "separate_aggregate" }, true],
    ...SEP_TARGET.map((st) => [`분리 ${Object.keys(st)[0]}`, { objectType: "land", landTaxType: "separated", separateTaxationItem: st }, true] as [string, Parameters<typeof isUrbanAreaTaxTarget>[0], boolean]),
    ...LOW.map((st) => [`분리 ${Object.keys(st)[0]}`, { objectType: "land", landTaxType: "separated", separateTaxationItem: st }, false] as [string, Parameters<typeof isUrbanAreaTaxTarget>[0], boolean]),
  ];
  it.each(grid)("%s → %s", (_l, p, expected) => {
    expect(isUrbanAreaTaxTarget(p)).toBe(expected);
    expect(isNonHousingUrbanCapTarget(p)).toBe(p.objectType === "housing" ? false : expected);
  });
});
