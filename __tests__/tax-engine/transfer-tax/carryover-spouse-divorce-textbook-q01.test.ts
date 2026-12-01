/**
 * 교재(회계사 10) 문제 01 물음 2 — 배우자 증여 토지 6개월 뒤 양도 · 이혼 → 이월과세(소득세법 §97의2①).
 *
 * 교재 해답: 납세의무자 거주자 갑 · 양도차익 620,000,000(900M − 250M − 20M − 증여세 산출세액 10M)
 *           · 양도소득금액 558,000,000(장특 10%) · 양도소득과세표준 555,500,000(기본공제 2.5M).
 * 쟁점: §97의2① 괄호 «양도 당시 혼인관계가 소멸된 경우를 포함(사망 제외)» → 이혼해도 이월과세 · 보유기간은 증여자 취득일부터(5년 → 10%)
 *       · §97의2②3호 비교(이월과세 적용 결정세액 197,370,000 > 미적용 88,750,000 → 적용 유지).
 */

import { describe, it, expect } from "vitest";
import { calculateTransferTax } from "@/lib/tax-engine/transfer-tax";
import { makeMockRates, baseTransferInput } from "@/__tests__/tax-engine/_helpers/mock-rates";

const input = baseTransferInput({
  propertyType: "land",
  transferPrice: 900_000_000,
  transferDate: new Date("2026-12-20"),
  acquisitionPrice: 700_000_000,
  acquisitionDate: new Date("2026-06-02"),
  expenses: 20_000_000,
  useEstimatedAcquisition: false,
  householdHousingCount: 0,
  isRegulatedArea: false,
  wasRegulatedAtAcquisition: false,
  isUnregistered: false,
  isNonBusinessLand: false,
  isOneHousehold: false,
  reductions: [],
  annualBasicDeductionUsed: 0,
  acquisitionCause: "carryover_gift",
  carryoverTaxation: {
    giftRegistryDate: new Date("2026-06-02"),
    donorAcquisitionDate: new Date("2021-12-01"),
    useEstimatedAcquisition: false,
    donorAcquisitionPrice: 250_000_000,
    giftTaxAmount: 10_000_000, // 증여세 산출세액(물음 1 6/2 회차)
    giftDateValuation: 700_000_000,
    donorRelation: "spouse",
  },
});
const result = calculateTransferTax(input, makeMockRates());
const detail = result.carryoverTaxationDetail;

describe("교재 회계사10 문제01 물음2 — 이혼한 배우자 증여 이월과세", () => {
  it("이월과세 적용(시나리오 A 채택) · 비교 배제 아님", () => {
    expect(detail?.isEligible).toBe(true);
    expect(detail?.adoptedScenario).toBe("A");
    expect(detail?.comparisonExclusion).toBe(false);
  });

  it("양도차익 = 900M − 250M − 20M − 증여세 10M = 620,000,000", () => {
    expect(detail?.scenarioA.giftTaxAddedToExpense).toBe(10_000_000);
    expect(result.transferGain).toBe(620_000_000);
  });

  it("장기보유특별공제 62,000,000(증여자 취득일 기산 5년 10%) → 양도소득과세표준 555,500,000", () => {
    expect(detail?.scenarioA.holdingPeriodYears).toBe(5);
    expect(result.longTermHoldingDeduction).toBe(62_000_000);
    expect(result.taxBase).toBe(555_500_000); // 620M − 62M(양도소득금액 558M) − 기본공제 2.5M
  });

  it("§97의2②3호 비교: 적용 197,370,000 > 미적용 88,750,000", () => {
    expect(detail?.scenarioA.determinedTax).toBe(197_370_000);
    expect(detail?.scenarioB.determinedTax).toBe(88_750_000);
  });
});
