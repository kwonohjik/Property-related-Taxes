/**
 * 2027년 건물 기준시가 — 국세청 고시 제2026-40호(2026.12.31. 고시, 2027.1.1. 시행) anchor
 *
 * 적용례(부칙 제2조): 2027.1.1. 이후 최초로 상속이 개시되거나 증여 또는 양도하는 분부터.
 * 고시 원문 PDF 13쪽 전부를 읽어 대조했다. 2026년(고시 제2025-39호) 대비 바뀐 값은 아래뿐이다.
 *   · 제6조 건물신축가격기준액 860,000 → 890,000
 *   · 제7조 구조지수 #6(시멘트벽돌·황토·시멘트블록·와이어패널) 90 → 93
 *   · 제8조 용도지수 #41(제1종·제2종 근린생활시설) 95 → 100 · #53(위험물 저장 및 처리시설) 90 → 95
 *   · 제9조 위치지수 #27 130 → 132 · #28 132 → 134 · #29 134 → 136
 * 잔가율(제10조)·조정률(제11조)·기계식주차 산식(제8조 IV #61)은 같다.
 */
import { describe, it, expect } from "vitest";
import { calcBuildingStandardPrice } from "@/lib/tax-engine/building-standard-price";
import {
  LOCATION_INDEX_MAX_YEAR,
  NEW_BUILDING_BASE_PRICE_MAX_YEAR,
  STRUCTURE_INDEX_MAX_YEAR,
  USAGE_INDEX_MAX_YEAR,
  calcResidualRate,
  listStructureOptions,
  listUsageOptions,
  resolveLocationIndex,
  resolveMechParkingFormula,
  resolveNewBuildingBasePrice,
} from "@/lib/tax-engine/data/building-standard-price";
import { mapUsage } from "@/lib/tax-engine/data/building-standard-price/building-register-map";
import { MAX_YEAR, availableYears } from "@/lib/calc/building-std-price-form";

describe("고시 제2026-40호 지수표 — 전 셀", () => {
  it("제6조 신축가격기준액 890,000원", () => {
    expect(resolveNewBuildingBasePrice(2027)).toBe(890_000);
  });

  it("제7조 구조지수 25개 구조", () => {
    expect(Object.fromEntries(listStructureOptions(2027).map((o) => [o.label, o.index]))).toEqual({
      통나무조: 135,
      목구조: 115,
      "철골(철골철근)콘크리트조": 110,
      철근콘크리트조: 100, 석조: 100, "프리캐스트 콘크리트조": 100, 목조: 100, 라멘조: 100, ALC조: 100, 스틸하우스조: 100,
      연와조: 95, 철골조: 95, 보강콘크리트조: 95, 보강블록조: 95,
      시멘트벽돌조: 93, 황토조: 93, 시멘트블록조: 93, 와이어패널조: 93,
      "철골조 중 조립식패널(EPS패널)": 85,
      조립식패널조: 80,
      경량철골조: 79,
      "석회 및 흙벽돌조": 60, "돌담 및 토담조": 60,
      철파이프조: 59, 컨테이너건물: 59,
    });
  });

  it("제8조 용도지수 #1~#60", () => {
    expect(listUsageOptions(2027).map((o) => o.index)).toEqual([
      110, 100, 140, 130, 120, 112, 105, 100, 135, 125, // 1~10
      95, 85, 120, 140, 130, 120, 115, 90, 130, 115, // 11~20
      110, 105, 100, 125, 105, 125, 110, 135, 115, 110, // 21~30
      110, 107, 102, 109, 85, 110, 130, 115, 110, 105, // 31~40
      100, 130, 105, 115, 105, 115, 100, 78, 300, 90, // 41~50
      105, 75, 95, 80, 75, 67, 60, 70, 55, 50, // 51~60
    ]);
  });

  it("제9조 위치지수 45구간 — 하한값과 그 1원 아래", () => {
    const table: Array<[number, number]> = [
      [0, 78], [20_000, 83], [30_000, 85], [50_000, 86], [70_000, 87], [100_000, 88], [130_000, 89], [150_000, 90],
      [180_000, 91], [200_000, 92], [300_000, 93], [350_000, 94], [500_000, 97], [650_000, 100], [800_000, 102],
      [1_000_000, 104], [1_200_000, 106], [1_600_000, 108], [2_000_000, 114], [2_500_000, 116], [3_000_000, 118],
      [3_500_000, 120], [4_000_000, 122], [4_500_000, 124], [5_000_000, 126], [5_500_000, 128], [6_000_000, 132],
      [7_000_000, 134], [8_000_000, 136], [9_000_000, 137], [10_000_000, 140], [15_000_000, 143], [20_000_000, 146],
      [25_000_000, 149], [30_000_000, 152], [35_000_000, 155], [40_000_000, 158], [45_000_000, 161], [50_000_000, 164],
      [55_000_000, 167], [60_000_000, 170], [65_000_000, 173], [70_000_000, 176], [75_000_000, 179], [80_000_000, 182],
    ];
    expect(table).toHaveLength(45);
    table.forEach(([min, index], i) => {
      expect(resolveLocationIndex(2027, min)).toBe(index);
      if (i > 0) expect(resolveLocationIndex(2027, min - 1)).toBe(table[i - 1][1]);
    });
  });

  it("제10조 잔가율 — 그룹별 첫 해·중간·최저", () => {
    const at = (g: "I" | "II" | "III" | "IV", built: number) => calcResidualRate(g, 2027 - built, 2027);
    expect([at("I", 2027), at("I", 2007), at("I", 1978), at("I", 1977), at("I", 1970)]).toEqual([1, 0.64, 0.118, 0.1, 0.1]);
    expect([at("II", 2026), at("II", 2007), at("II", 1988), at("II", 1987)]).toEqual([0.9775, 0.55, 0.1225, 0.1]);
    expect([at("III", 2026), at("III", 2007), at("III", 1998), at("III", 1997)]).toEqual([0.97, 0.4, 0.13, 0.1]);
    expect([at("IV", 2026), at("IV", 2017), at("IV", 2008), at("IV", 2007)]).toEqual([0.955, 0.55, 0.145, 0.1]);
  });

  it("제8조 IV #61 기계식주차 — 6,000,000원 · 내용연수 30년", () => {
    expect(resolveMechParkingFormula(2027)).toEqual({ unitPrice: 6_000_000, durableYears: 30 });
  });
});

describe("2027 계산 — 손계산 대조", () => {
  it("양도: 2026 취득 → 2027 양도(시멘트벽돌조 · 근린생활 #41 · 650만원/㎡ · 2017 신축 · 100㎡)", () => {
    const point = { structureKey: "cement_brick", usageNo: 41, landPricePerM2: 6_500_000 };
    const r = calcBuildingStandardPrice({
      taxType: "transfer", floorArea: 100, builtYear: 2017,
      acquisitionYear: 2026, transferYear: 2027, acquisition: point, transfer: point,
    });
    // 860,000 × 0.90 × 0.95 × 1.30 × 0.7975 = 762,322 → 762,000
    expect(r.acquisition?.standardPrice).toBe(76_200_000);
    // 890,000 × 0.93 × 1.00 × 1.32 × 0.7750 = 846,737 → 846,000
    expect(r.transfer?.standardPrice).toBe(84_600_000);
  });

  it("같은 해 취득·양도(영 §164⑧): 취득전기는 2026년 표를 쓴다", () => {
    const point = { structureKey: "rc", usageNo: 41, landPricePerM2: 1_000_000 };
    const r = calcBuildingStandardPrice({
      taxType: "transfer", floorArea: 100, builtYear: 2000,
      acquisitionYear: 2027, transferYear: 2027, holdingMonths: 6, adjustMonths: 12,
      acquisition: point, transfer: point, prevLandPricePerM2: 1_000_000,
    });
    // 취득 890,000 × 1.00 × 1.00 × 1.04 × 0.514 = 475,758 → 475,000
    expect(r.acquisition?.standardPrice).toBe(47_500_000);
    // 전기 860,000 × 1.00 × 0.95 × 1.04 × 0.532 = 452,029 → 452,000 · 양도 = 47,500,000 + 2,300,000 × 6/12
    expect(r.transfer?.standardPrice).toBe(48_650_000);
  });

  it("상속·증여: 기계식주차전용빌딩 10대 · 2017 신축", () => {
    const r = calcBuildingStandardPrice({
      taxType: "inheritance_gift", floorArea: 0, builtYear: 2017, valuationYear: 2027,
      isMechanicalParking: true, parkingLotCount: 10,
    });
    expect(r.valuation?.standardPrice).toBe(42_000_000); // 6,000,000 × 0.700 × 10
  });
});

describe("연도 상한 — 새 고시를 일부 표에만 반영하면 실패한다", () => {
  it("네 지수표와 화면 연도 상한이 같다", () => {
    expect([NEW_BUILDING_BASE_PRICE_MAX_YEAR, STRUCTURE_INDEX_MAX_YEAR, USAGE_INDEX_MAX_YEAR, LOCATION_INDEX_MAX_YEAR]).toEqual(
      Array(4).fill(MAX_YEAR),
    );
    expect(availableYears(false)[0]).toBe(MAX_YEAR);
    expect(availableYears(true)[0]).toBe(MAX_YEAR);
  });

  it("건축물대장 용도 자동 채움도 최신 연도까지 열린다", () => {
    expect(mapUsage("02000", 3, undefined, MAX_YEAR, "다세대주택")).toEqual({ usageNo: 2, confidence: "high" });
  });
});
