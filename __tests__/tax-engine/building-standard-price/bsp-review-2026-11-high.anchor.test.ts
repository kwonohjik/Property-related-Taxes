/**
 * 건물 기준시가 메뉴 리뷰(2026-11-30) high — F-0·F-1·F-2 Pre-Do anchor.
 * 리뷰 문서: docs/00-pm/building-std-price-review-2026-11.plan.md
 *
 * F-0 조정률 Ⅳ 25번(주택간이부속건물) = 60.
 *   국세청 고시 제2025-39호 제11조 구분 Ⅳ 「∘ 주택간이부속건물(창고, 화장실, 세면장 등) 25 60」.
 *   2021·2022·2023·2026 해설 조정률표도 모두 60. 종전 코드는 50.
 *
 * F-1 기계식주차전용빌딩 단가 2001~2007년 = 4,500,000원(내용연수 20년), 2008년부터 5,000,000원.
 *   「2021 건물기준시가 계산방법 해설서」 연도별 절 구분 Ⅳ 행:
 *   2001(#39)·2002(#39)·2003(#41)·2004(#41)·2005(#44)·2006(#44)·2007(#44) = 4,500,000원,
 *   2008(#45) = 5,000,000원. 「건물 기준시가 계산방법 해설(2023)」도 같다.
 *   종전 코드는 사설 교재 부록을 옮겨 2001~2007년도 5,000,000원이었다.
 *
 * F-2 기계식주차 대수선 = 제10조② 1호 각주 Rn 산식(일반 건물과 같음).
 *   고시 제10조③3호가 기계식주차전용빌딩을 Ⅲ그룹에 넣고, 각주는 1호(상증법 §61①2호) 표에 달려 있다.
 *   Rn = 1 − (1−R) × (n − 0.3ⓝ) / N. 2호(소득세법 §99①1호나목) 표에는 각주가 없어 양도는 대수선 미반영.
 *   종전 코드는 「대수선연도 = 신축연도」로 치환해 잔가율이 최대 5배 이상 커졌다.
 */
import { describe, it, expect } from "vitest";
import { calcBuildingStandardPrice } from "@/lib/tax-engine/building-standard-price";
import { calcSpecialAdjustmentRate } from "@/lib/tax-engine/building-standard-price-helpers";
import { resolveAdjustmentRateByNo } from "@/lib/tax-engine/data/building-standard-price";
import { resolveMechParkingFormula } from "@/lib/tax-engine/data/building-standard-price/mech-parking-formula";
import type { BuildingStandardPriceInput } from "@/lib/tax-engine/types/building-standard-price.types";

const ctxResidential = { isResidential: true, isApartment: false, structureKey: "rc" };

describe("F-0 조정률 Ⅳ 25번 주택간이부속건물 = 60", () => {
  it("번호 조회·특성 산정이 모두 60", () => {
    expect(resolveAdjustmentRateByNo(25)).toBe(60);
    expect(calcSpecialAdjustmentRate({ ancillaryParking: 25 }, 100, 30, ctxResidential)).toBe(0.6);
    // 대조군 — 24번은 종전에도 60
    expect(calcSpecialAdjustmentRate({ ancillaryParking: 24 }, 100, 30, ctxResidential)).toBe(0.6);
  });

  it("상증 평가: 25번 결과가 24번과 같다", () => {
    const base: BuildingStandardPriceInput = {
      taxType: "inheritance_gift",
      floorArea: 30,
      builtYear: 2020,
      valuationYear: 2026,
      valuation: { structureKey: "rc", usageNo: 2, landPricePerM2: 152_000 },
      isResidentialUse: true,
    };
    const r24 = calcBuildingStandardPrice({ ...base, specialFeatures: { ancillaryParking: 24 } });
    const r25 = calcBuildingStandardPrice({ ...base, specialFeatures: { ancillaryParking: 25 } });
    expect(r25.valuation?.standardPrice).toBe(r24.valuation?.standardPrice);
  });
});

describe("F-1 기계식주차 단가 2001~2007 = 4,500,000원", () => {
  it.each([2001, 2002, 2003, 2004, 2005, 2006, 2007])("%i년 = 4,500,000원·20년", (y) => {
    expect(resolveMechParkingFormula(y)).toEqual({ unitPrice: 4_500_000, durableYears: 20 });
  });

  it("2008년 경계 = 5,000,000원 · 2000년 이전은 2001년 값", () => {
    expect(resolveMechParkingFormula(2008)).toEqual({ unitPrice: 5_000_000, durableYears: 20 });
    expect(resolveMechParkingFormula(1999)).toEqual({ unitPrice: 4_500_000, durableYears: 20 });
  });

  it("상증 2005·신축 2005·50대 = 4,500,000 × 1 × 50 = 225,000,000", () => {
    const r = calcBuildingStandardPrice({
      taxType: "inheritance_gift",
      floorArea: 0,
      builtYear: 2005,
      valuationYear: 2005,
      isMechanicalParking: true,
      parkingLotCount: 50,
    });
    expect(r.valuation?.standardPrice).toBe(225_000_000);
  });
});

describe("F-2 기계식주차 대수선 = Rn 산식", () => {
  const mech = (builtYear: number, remodelYear?: number): BuildingStandardPriceInput => ({
    taxType: "inheritance_gift",
    floorArea: 0,
    builtYear,
    remodelYear,
    valuationYear: 2026,
    isMechanicalParking: true,
    parkingLotCount: 30,
  });

  it("신축 1990·대수선 2010·상속 2026: n−0.3ⓝ = 36−6 = 30 = N ⇒ Rn = 0.1 ⇒ 18,000,000", () => {
    const r = calcBuildingStandardPrice(mech(1990, 2010));
    expect(r.valuation?.residualRate).toBe(0.1);
    expect(r.valuation?.standardPrice).toBe(18_000_000);
  });

  it("신축 2000·대수선 2015·상속 2026: 1 − 0.9 × (26 − 4.5)/30 = 0.355 ⇒ 63,900,000", () => {
    const r = calcBuildingStandardPrice(mech(2000, 2015));
    expect(r.valuation?.residualRate).toBe(0.355);
    expect(r.valuation?.standardPrice).toBe(63_900_000);
  });

  it("대조군 — 대수선 없음은 종전과 같다(신축 2000 · 0.22 · 39,600,000)", () => {
    const r = calcBuildingStandardPrice(mech(2000));
    expect(r.valuation?.residualRate).toBe(0.22);
    expect(r.valuation?.standardPrice).toBe(39_600_000);
  });

  it("대수선연도 범위 오류는 일반 건물과 같은 술어로 막는다", () => {
    expect(() => calcBuildingStandardPrice(mech(2000, 2030))).toThrow();
  });

  it("양도(소득세법 §99①1호나목 표)는 대수선을 반영하지 않는다 — 신축연도 그대로", () => {
    const r = calcBuildingStandardPrice({
      taxType: "transfer",
      floorArea: 0,
      builtYear: 1990,
      remodelYear: 2010,
      acquisitionYear: 2015,
      transferYear: 2026,
      isMechanicalParking: true,
      parkingLotCount: 30,
    });
    expect(r.transfer?.residualRate).toBe(0.1);
    expect(r.transfer?.standardPrice).toBe(18_000_000);
    expect(r.acquisition?.residualRate).toBe(0.1);
  });
});
