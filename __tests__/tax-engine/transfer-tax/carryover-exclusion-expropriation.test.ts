/**
 * C-07: 사업인정고시일 2년 이전 증여 토지 수용 → 이월과세 적용배제 ②1호
 *
 * 법령: 소득세법 §97조의2 ② 1호
 */

import { describe, it, expect } from "vitest";
import { calculateTransferTax } from "@/lib/tax-engine/transfer-tax";
import { judgeCarryoverExpropriation } from "@/lib/tax-engine/carryover-expropriation-exclusion";
import { makeMockRates, baseTransferInput } from "@/__tests__/tax-engine/_helpers/mock-rates";

const MOCK_RATES = makeMockRates();

const C07_INPUT = baseTransferInput({
  propertyType: "land",
  transferPrice: 500_000_000,
  transferDate: new Date("2025-01-01"),
  acquisitionPrice: 300_000_000,
  acquisitionDate: new Date("2020-01-01"),
  expenses: 0,
  useEstimatedAcquisition: false,
  householdHousingCount: 0,
  residencePeriodMonths: 0,
  isRegulatedArea: false,
  wasRegulatedAtAcquisition: false,
  isUnregistered: false,
  isNonBusinessLand: false,
  isOneHousehold: false,
  reductions: [],
  annualBasicDeductionUsed: 0,
  acquisitionCause: "carryover_gift",
  carryoverTaxation: {
    giftRegistryDate: new Date("2022-01-01"),
    donorAcquisitionDate: new Date("2015-01-01"),
    useEstimatedAcquisition: false,
    donorAcquisitionPrice: 100_000_000,
    giftTaxAmount: 0,
    giftDateValuation: 300_000_000,
    expropriation: { noticeDate: new Date("2024-01-01") }, // 증여 2022-01-01 = 고시일부터 소급하여 2년 되는 날
  },
});

describe("C-07: 사업인정고시일 2년 이전 증여 토지 수용 → 이월과세 적용배제 (§97조의2 ② 1호)", () => {
  it("C-07-1: isEligible=false, exclusionReason=expropriation", () => {
    const result = calculateTransferTax(C07_INPUT, MOCK_RATES);
    expect(result.carryoverTaxationDetail?.isEligible).toBe(false);
    expect(result.carryoverTaxationDetail?.exclusionReason).toBe("expropriation");
  });

  it("C-07-2: adoptedScenario=B (일반 취득으로 처리)", () => {
    const result = calculateTransferTax(C07_INPUT, MOCK_RATES);
    expect(result.carryoverTaxationDetail?.adoptedScenario).toBe("B");
  });

  it("C-07-3: comparisonExclusion=false (비교과세 아닌 ②1호 배제)", () => {
    const result = calculateTransferTax(C07_INPUT, MOCK_RATES);
    expect(result.carryoverTaxationDetail?.comparisonExclusion).toBe(false);
  });
});

describe("judgeCarryoverExpropriation — 판정 다섯 갈래", () => {
  const D = (s: string) => new Date(s);
  const judge = (gift: string, notice: string | null | undefined, transfer = "2027-03-15", declared = false) =>
    judgeCarryoverExpropriation(
      {
        giftRegistryDate: D(gift),
        expropriation: notice === undefined ? undefined : { noticeDate: notice === null ? undefined : D(notice) },
        exclusionDeclared: { expropriationWithin2Years: declared },
      },
      D(transfer),
    );

  it.each([
    ["2023-07-31", "excluded"],
    ["2023-08-01", "excluded"],
    ["2023-08-02", "within_two_years"],
  ])("고시 2025-08-01 — 증여 %s → %s", (gift, verdict) => {
    expect(judge(gift, "2025-08-01")).toEqual({ verdict });
    expect(judge(gift, "2025-08-01", "2027-03-15", true)).toEqual({ verdict }); // 날짜가 옛 선택값을 이긴다
  });

  it("수용이 아니면 옛 선택값도 읽지 않는다 · 고시일이 없으면 판정하지 않거나 옛 선택값", () => {
    expect(judge("2020-01-01", undefined, "2027-03-15", true)).toEqual({ verdict: "not_applicable" });
    expect(judge("2020-01-01", null).verdict).toBe("undetermined");
    expect(judge("2020-01-01", null, "2027-03-15", true).verdict).toBe("legacy_declaration");
    expect(judge("2020-01-01", null).notice).toContain("확인 필요");
  });

  it("고시 전 양도 — 고시일부터 소급해 배제하고 고지, 2년 안이면 고지 없이 적용", () => {
    expect(judge("2024-05-01", "2027-06-01")).toMatchObject({ verdict: "excluded", notice: expect.stringContaining("고시 전 양도") });
    expect(judge("2025-06-02", "2027-06-01")).toEqual({ verdict: "within_two_years" });
  });

  it("2011.1.1. 전 양도에는 이 배제가 없다 (법률 제10408호 부칙 §2②)", () => {
    expect(judge("2006-01-01", "2009-01-01", "2010-12-31")).toEqual({ verdict: "not_applicable" });
    expect(judge("2006-02-01", "2009-01-01", "2011-01-01")).toEqual({ verdict: "excluded" });
  });
});
