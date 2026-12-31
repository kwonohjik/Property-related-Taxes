/**
 * 취득세 세율 결정 단위 테스트
 *
 * acquisition-tax-rate.ts — linearInterpolationRate, getBasicRate,
 *                           calcRuralSpecialTax, calcLocalEducationTax
 */

import { describe, it, expect } from "vitest";
import {
  linearInterpolationRate,
  calcLinearInterpolationTax,
  getBasicRate,
  calcRuralSpecialTax,
  calcLocalEducationTax,
  calcLocalEducationTaxSimple,
} from "../../lib/tax-engine/acquisition-tax-rate";

// ============================================================
// linearInterpolationRate — 주택 선형보간 세율
// ============================================================

describe("linearInterpolationRate — 경계값", () => {
  it("6억 이하: 1%", () => {
    expect(linearInterpolationRate(600_000_000)).toBe(0.01);
    expect(linearInterpolationRate(500_000_000)).toBe(0.01);
    expect(linearInterpolationRate(1)).toBe(0.01);
  });

  it("9억 이상: 3%", () => {
    expect(linearInterpolationRate(900_000_000)).toBe(0.03);
    expect(linearInterpolationRate(1_000_000_000)).toBe(0.03);
  });

  it("7억 5천만 (중간값): 약 2%", () => {
    // (750,000,000 × 2 - 900,000,000) / 30,000,000,000
    // = 600,000,000 / 30,000,000,000 = 0.02
    const rate = linearInterpolationRate(750_000_000);
    expect(rate).toBeCloseTo(0.02, 5);
  });

  it("7억: 약 1.667%", () => {
    // (700,000,000 × 2 - 900,000,000) / 30,000,000,000
    // = 500,000,000 / 30,000,000,000 ≈ 0.016667
    const rate = linearInterpolationRate(700_000_000);
    expect(rate).toBeGreaterThan(0.01);
    expect(rate).toBeLessThan(0.02);
    expect(rate).toBeCloseTo(0.01667, 4);
  });

  it("8억: 약 2.333%", () => {
    // (800,000,000 × 2 - 900,000,000) / 30,000,000,000
    // = 700,000,000 / 30,000,000,000 ≈ 0.023333
    const rate = linearInterpolationRate(800_000_000);
    expect(rate).toBeGreaterThan(0.02);
    expect(rate).toBeLessThan(0.03);
    expect(rate).toBeCloseTo(0.02333, 4);
  });

  it("선형 단조증가: 6억1천만 < 7억 < 7억5천만 < 8억 < 8억9천만", () => {
    const r1 = linearInterpolationRate(610_000_000);
    const r2 = linearInterpolationRate(700_000_000);
    const r3 = linearInterpolationRate(750_000_000);
    const r4 = linearInterpolationRate(800_000_000);
    const r5 = linearInterpolationRate(890_000_000);
    expect(r1).toBeLessThan(r2);
    expect(r2).toBeLessThan(r3);
    expect(r3).toBeLessThan(r4);
    expect(r4).toBeLessThan(r5);
  });
});

describe("calcLinearInterpolationTax", () => {
  it("7억5천만 × 2% = 15,000,000원", () => {
    const tax = calcLinearInterpolationTax(750_000_000);
    expect(tax).toBe(15_000_000);
  });

  it("6억: 1% = 6,000,000원", () => {
    expect(calcLinearInterpolationTax(600_000_000)).toBe(6_000_000);
  });
});

// ============================================================
// 6~9억 선형보간 경계값 정밀 테스트
// ============================================================

describe("선형보간 경계값 — linearInterpolationRate & calcLinearInterpolationTax", () => {
  it("정확히 6억(600,000,000원): 선형보간 시작점, 세율 1%", () => {
    // linearInterpolationRate: <= 6억 → 0.01
    expect(linearInterpolationRate(600_000_000)).toBe(0.01);
    // calcLinearInterpolationTax: <= 6억 → floor(6억 × 0.01) = 6,000,000
    expect(calcLinearInterpolationTax(600_000_000)).toBe(6_000_000);
    // getBasicRate: 6억은 <= LOW이므로 기본세율 1%, 선형보간 아님
    const result = getBasicRate("housing", "purchase", 600_000_000);
    expect(result.rate).toBe(0.01);
    expect(result.isLinearInterpolation).toBe(false);
  });

  it("정확히 9억(900,000,000원): 선형보간 종료점, 세율 3%", () => {
    // linearInterpolationRate: >= 9억 → 0.03
    expect(linearInterpolationRate(900_000_000)).toBe(0.03);
    // calcLinearInterpolationTax: >= 9억 → floor(9억 × 0.03) = 27,000,000
    expect(calcLinearInterpolationTax(900_000_000)).toBe(27_000_000);
    // getBasicRate: 9억은 >= HIGH이므로 기본세율 3%, 선형보간 아님
    const result = getBasicRate("housing", "purchase", 900_000_000);
    expect(result.rate).toBe(0.03);
    expect(result.isLinearInterpolation).toBe(false);
  });

  it("6억 - 1원(599,999,999원): 선형보간 미적용, 기본세율 1%", () => {
    // linearInterpolationRate: <= 6억 → 0.01
    expect(linearInterpolationRate(599_999_999)).toBe(0.01);
    // calcLinearInterpolationTax: <= 6억 → floor(599,999,999 × 0.01) = 5,999,999
    expect(calcLinearInterpolationTax(599_999_999)).toBe(5_999_999);
    // getBasicRate: 599,999,999 <= LOW이므로 기본세율 1%, 선형보간 아님
    const result = getBasicRate("housing", "purchase", 599_999_999);
    expect(result.rate).toBe(0.01);
    expect(result.isLinearInterpolation).toBe(false);
  });

  it("9억 + 1원(900,000,001원): 선형보간 미적용, 3% 고정세율", () => {
    // linearInterpolationRate: >= 9억 → 0.03
    expect(linearInterpolationRate(900_000_001)).toBe(0.03);
    // calcLinearInterpolationTax: >= 9억 → floor(900,000,001 × 0.03) = 27,000,000
    expect(calcLinearInterpolationTax(900_000_001)).toBe(27_000_000);
    // getBasicRate: 900,000,001 >= HIGH이므로 기본세율 3%, 선형보간 아님
    const result = getBasicRate("housing", "purchase", 900_000_001);
    expect(result.rate).toBe(0.03);
    expect(result.isLinearInterpolation).toBe(false);
  });
});

// ============================================================
// getBasicRate — 물건 × 취득원인 세율 조합
// ============================================================

describe("getBasicRate — 상속", () => {
  it("주택 상속: 2.8%", () => {
    const { rate } = getBasicRate("housing", "inheritance", 300_000_000);
    expect(rate).toBe(0.028);
  });

  it("비주택(농지 외) 상속: 2.8% (§11①1나)", () => {
    // 상속 부동산은 §11①1: 농지 2.3%(가) / 농지 외 2.8%(나). 4%(§11①7나)는 유상 기타 전용.
    const { rate } = getBasicRate("land", "inheritance", 300_000_000);
    expect(rate).toBe(0.028);
  });

  it("건물 상속: 2.8% (§11①1나)", () => {
    const { rate } = getBasicRate("building", "inheritance", 300_000_000);
    expect(rate).toBe(0.028);
  });

  it("농지 상속: 2.3%", () => {
    const { rate } = getBasicRate("land_farmland", "inheritance_farmland", 100_000_000);
    expect(rate).toBe(0.023);
  });
});

describe("getBasicRate — 증여·기부", () => {
  it("주택 증여: 3.5%", () => {
    const { rate } = getBasicRate("housing", "gift", 500_000_000);
    expect(rate).toBe(0.035);
  });

  it("토지 기부: 3.5%", () => {
    const { rate } = getBasicRate("land", "donation", 200_000_000);
    expect(rate).toBe(0.035);
  });
});

describe("getBasicRate — 원시취득", () => {
  it("신축: 2.8%", () => {
    const { rate } = getBasicRate("building", "new_construction", 200_000_000);
    expect(rate).toBe(0.028);
  });

  it("증축: 2.8%", () => {
    const { rate } = getBasicRate("housing", "extension", 50_000_000);
    expect(rate).toBe(0.028);
  });
});

describe("getBasicRate — 간주취득", () => {
  it("과점주주 간주취득: 2%", () => {
    const { rate } = getBasicRate("housing", "deemed_major_shareholder", 100_000_000);
    expect(rate).toBe(0.02);
  });

  it("지목변경: 2%", () => {
    const { rate } = getBasicRate("land", "deemed_land_category", 50_000_000);
    expect(rate).toBe(0.02);
  });

  it("건물 개수(deemed_renovation): 중과기준세율 2% (§15②1호)", () => {
    // 개수로 인한 취득은 §15②1호 중과기준세율 2% (면적 증가분만 §11③ 원시취득 2.8%)
    const { rate, isLinearInterpolation } = getBasicRate("building", "deemed_renovation", 50_000_000);
    expect(rate).toBe(0.02);
    expect(isLinearInterpolation).toBe(false);
  });
});

describe("getBasicRate — 주택 유상취득 선형보간", () => {
  it("6억 주택 매매: 1%, isLinearInterpolation=false", () => {
    const result = getBasicRate("housing", "purchase", 600_000_000);
    expect(result.rate).toBe(0.01);
    expect(result.isLinearInterpolation).toBe(false);
  });

  it("7억5천만 주택 매매: 선형보간, isLinearInterpolation=true", () => {
    const result = getBasicRate("housing", "purchase", 750_000_000);
    expect(result.isLinearInterpolation).toBe(true);
    expect(result.rate).toBeCloseTo(0.02, 5);
  });

  it("9억 초과 주택 매매: 3%, isLinearInterpolation=false", () => {
    const result = getBasicRate("housing", "purchase", 1_000_000_000);
    expect(result.rate).toBe(0.03);
    expect(result.isLinearInterpolation).toBe(false);
  });
});

describe("getBasicRate — 기타 물건 유상취득 4%", () => {
  it("토지: 4%", () => {
    expect(getBasicRate("land", "purchase", 200_000_000).rate).toBe(0.04);
  });

  it("농지: 3%", () => {
    expect(getBasicRate("land_farmland", "purchase", 200_000_000).rate).toBe(0.03);
  });

  it("차량: 종류별 §12①2호 — 비영업용 승용자동차 7%", () => {
    expect(getBasicRate("vehicle", "purchase", 50_000_000, { nonRealtyKind: "car_passenger" }).rate).toBe(0.07);
  });

  it("회원권: 2% (§12①7호)", () => {
    expect(getBasicRate("membership", "purchase", 100_000_000).rate).toBe(0.02);
  });
});

// ============================================================
// calcRuralSpecialTax — 농어촌특별세
// ============================================================

describe("calcRuralSpecialTax", () => {
  it("주택 85㎡ 이하: 면제 (0원)", () => {
    const result = calcRuralSpecialTax({
      taxBase: 500_000_000,
      appliedRate: 0.03,
      acquisitionTax: 15_000_000,
      propertyType: "housing",
      areaSqm: 85,
    });
    expect(result).toBe(0);
  });

  it("주택 84㎡: 면제 (0원)", () => {
    const result = calcRuralSpecialTax({
      taxBase: 500_000_000,
      appliedRate: 0.03,
      acquisitionTax: 15_000_000,
      propertyType: "housing",
      areaSqm: 84,
    });
    expect(result).toBe(0);
  });

  it("비중과 주택 86㎡, 세율 3%: 표준세율 2% 치환 → 0.2% = 1,000,000원", () => {
    const result = calcRuralSpecialTax({
      taxBase: 500_000_000,
      appliedRate: 0.03,
      acquisitionTax: 15_000_000,
      propertyType: "housing",
      areaSqm: 86,
    });
    // [R3-02] 5억 × 0.2% = 1,000,000 (구값 500,000은 (적용세율−2%) 오산식)
    expect(result).toBe(1_000_000);
  });

  it("비중과 세율 2%(>85㎡): 표준세율 2% 치환 → 0.2% = 600,000원", () => {
    const result = calcRuralSpecialTax({
      taxBase: 300_000_000,
      appliedRate: 0.02,
      acquisitionTax: 6_000_000,
      propertyType: "housing",
      areaSqm: 100,
    });
    // [R3-02] 3억 × 0.2% = 600,000 (구값 0은 세율≤2% 조기반환 오산식)
    expect(result).toBe(600_000);
  });

  it("토지(면적 무관), 세율 4%: (4%-2%) × 2억 × 10% = 400,000원", () => {
    const result = calcRuralSpecialTax({
      taxBase: 200_000_000,
      appliedRate: 0.04,
      acquisitionTax: 8_000_000,
      propertyType: "land",
    });
    expect(result).toBe(400_000);
  });

  it("다주택 중과 12%(§13의2): (2% + 중과분 8%) × 1억 × 10% = 1.0% = 1,000,000원", () => {
    const result = calcRuralSpecialTax({
      taxBase: 100_000_000,
      appliedRate: 0.12,
      acquisitionTax: 12_000_000,
      propertyType: "housing",
      areaSqm: 120,
      isSurcharged: true,
      surchargeType: "multi_house_12", // §13의2 기준 4%
    });
    // [R3-02] (2% + (12%−4%)) × 1억 × 10% = 1.0% = 1,000,000
    expect(result).toBe(1_000_000);
  });

  it("비중과 3% 정수 연산 — 표준세율 2% 치환 0.2% flat", () => {
    const result = calcRuralSpecialTax({
      taxBase: 1_000_000_000,
      appliedRate: 0.03,
      acquisitionTax: 30_000_000,
      propertyType: "land",
    });
    // [R3-02] 10억 × 0.2% = 2,000,000 (비중과 flat, bps 초과분 개념 소멸)
    expect(result).toBe(2_000_000);
  });
});

// ============================================================
// calcLocalEducationTax — 지방교육세
// ============================================================

// calcLocalEducationTaxSimple: 기본 동작(과세표준×0.4%) 검증 — P4-1 분기 전 기존 산식 유지
describe("calcLocalEducationTax (기본 — 비주택·무상취득·중과세)", () => {
  it("과세표준 5억: 5억 × 2% × 20% = 2,000,000원", () => {
    expect(calcLocalEducationTaxSimple(500_000_000)).toBe(2_000_000);
  });

  it("과세표준 1억: 1억 × 0.02 × 0.20 = 400,000원", () => {
    expect(calcLocalEducationTaxSimple(100_000_000)).toBe(400_000);
  });

  it("과세표준 1,000원 (최소): Math.floor(1000 × 0.02 × 0.20) = 4원", () => {
    expect(calcLocalEducationTaxSimple(1_000)).toBe(4);
  });

  it("과세표준 0: 0원", () => {
    expect(calcLocalEducationTaxSimple(0)).toBe(0);
  });
});

// [P4-1] 주택 유상거래 분기 — 본세 × 50% × 20%
describe("calcLocalEducationTax (P4-1 주택 유상거래 분기)", () => {
  it("6억 이하 주택 매매 — 본세 0.1%: 6억×1%=600만 → 교육세 600만×50%×20%=600,000원", () => {
    const result = calcLocalEducationTax({
      taxBase: 600_000_000,
      appliedRate: 0.01,
      acquisitionTax: 6_000_000,
      propertyType: "housing",
      acquisitionCause: "purchase",
      isSurcharged: false,
    });
    expect(result).toBe(600_000);  // 6,000,000 × 0.5 × 0.2 = 600,000
  });

  it("9억 초과 주택 매매 — 본세 3%: 9억×3%=2,700만 → 교육세 2,700만×50%×20%=2,700,000원", () => {
    const result = calcLocalEducationTax({
      taxBase: 900_000_000,
      appliedRate: 0.03,
      acquisitionTax: 27_000_000,
      propertyType: "housing",
      acquisitionCause: "purchase",
      isSurcharged: false,
    });
    expect(result).toBe(2_700_000);
  });

  it("비주택(토지) 매매 — 기본 0.4%: 5억×2%×20%=2,000,000원", () => {
    const result = calcLocalEducationTax({
      taxBase: 500_000_000,
      appliedRate: 0.04,
      acquisitionTax: 20_000_000,
      propertyType: "land",
      acquisitionCause: "purchase",
      isSurcharged: false,
    });
    expect(result).toBe(2_000_000);
  });

  it("주택 증여 (무상) — §151①1 본문 (3.5%−2%)×20%: 5억×0.3%=1,500,000원", () => {
    const result = calcLocalEducationTax({
      taxBase: 500_000_000,
      appliedRate: 0.035,
      acquisitionTax: 17_500_000,
      propertyType: "housing",
      acquisitionCause: "gift",
      isSurcharged: false,
    });
    expect(result).toBe(1_500_000);
  });
});
