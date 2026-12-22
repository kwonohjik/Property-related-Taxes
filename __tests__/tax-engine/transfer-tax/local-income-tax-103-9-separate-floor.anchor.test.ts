/**
 * anchor: 지방소득세 — 지방세법 §103의9② 가산분을 결정세액분과 **따로** 원 미만 절사한다.
 *
 * §103의9②: 신축 건물 5년 이내 양도 + 환산취득가액 → 「해당 건물분 … 환산취득가액의 1천분의 5에 해당하는 금액을
 * … 결정세액에 더한다」. 종전 엔진은 `(결정세액 + §114조의2 가산세) × 10%`를 한 번에 절사해 1원 많았다.
 *
 * 사례: 교재 석관동 248-△ 일반건물 2026년판(토지 2008.3.17. 취득 · 건물 2022.3.31. 신축 · 2026.2.19. 양도 16.2억,
 * 교재 공시지가 · 앱 건물기준시가). 결정세액 74,687,839 · 가산세 15,231,531(= 건물 환산취득가 304,630,623 × 5%).
 *   법문: ⌊74,687,839 × 10%⌋ + ⌊304,630,623 × 0.5%⌋ = 7,468,783 + 1,523,153 = 8,991,936
 *   종전: ⌊(74,687,839 + 15,231,531) × 10%⌋ = 8,991,937
 */
import { describe, it, expect } from "vitest";
import { calculateGeneralBuildingTransfer } from "@/app/api/calc/transfer/general-building-route-helper";
import { localIncomeTaxOf } from "@/lib/tax-engine/transfer-local-income-tax";
import { makeMockRates } from "@/__tests__/tax-engine/_helpers/mock-rates";

describe("localIncomeTaxOf — §103의9② 가산분 따로 절사", () => {
  it("가산세가 없으면 결정세액 × 10% 절사", () => {
    expect(localIncomeTaxOf(74_687_839, [])).toBe(7_468_783);
    expect(localIncomeTaxOf(74_687_839, [0])).toBe(7_468_783);
  });

  it("가산세분은 따로 자른다 — ⌊P ÷ 10⌋ = ⌊환산가액 × 0.5%⌋", () => {
    expect(localIncomeTaxOf(74_687_839, [15_231_531])).toBe(7_468_783 + 1_523_153);
    expect(Math.floor(304_630_623 * 5 / 1000)).toBe(1_523_153);
  });

  it("건물(자산)이 둘이면 각각 자른다", () => {
    // 9 → 0, 9 → 0 : 합쳐 자르면 18 → 1
    expect(localIncomeTaxOf(100, [9, 9])).toBe(10);
  });
});

describe("교재 석관동 일반건물 2026 — 통합 경로", () => {
  const result = calculateGeneralBuildingTransfer(
    {
      totalTransferPrice: 1_620_000_000,
      transferDate: new Date("2026-02-19"),
      acquisitionDate: new Date("2008-03-17"),
      buildingAcquisitionDate: new Date("2022-03-31"),
      buildingAcquisitionCause: "newConstruction" as const,
      landArea: 205,
      buildingArea: 271.28,
      buildingFootprintArea: 135.64,
      transferLandPricePerSqm: 5_627_000,
      transferBuildingStdPrice: 263_141_600,
      acquisitionLandPricePerSqm: 3_920_000,
      acquisitionBuildingStdPrice: 266_396_960,
      zoneType: "general_residential",
      isMetropolitan: true,
    },
    2026, 0, [], makeMockRates(),
  );
  const agg = result.aggregated;

  it("결정세액 74,687,839 · 건물 가산세 15,231,531", () => {
    expect(agg.determinedTax).toBe(74_687_839);
    expect(agg.properties.find((p) => p.propertyId === "building")?.penaltyTax).toBe(15_231_531);
  });

  it("지방소득세 = 7,468,783 + 1,523,153 = 8,991,936 (종전 8,991,937)", () => {
    expect(agg.localIncomeTax).toBe(8_991_936);
  });
});
