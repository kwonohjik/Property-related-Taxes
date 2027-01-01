/**
 * anchor: 다건 무신고 가산세의 기준(예정신고 세액)은 신고가 채택한 감면으로 계산한다 (조특법 §127⑦ · 국세기본법 §47의2)
 *
 * 토지 20억/4억 · 2027-03-01 양도 · 자경 5년 한도 소진 → §97의10 채택(결정세액 371,394,750) → 일반 무신고 20% = 74,278,950.
 * 예정신고 세액을 따로 고르면 이력이 들어가지 않아 §69(336,935,000 × 20% = 67,387,000)가 기준이 된다.
 */
import { expect, it, vi } from "vitest";
import { NextRequest } from "next/server";

vi.mock("@/lib/db/tax-rates", async (importOriginal) => {
  const actual = await importOriginal<typeof import("@/lib/db/tax-rates")>();
  return { ...actual, preloadTaxRates: vi.fn(async (_t: unknown, d: Date) => actual.loadFallbackTransferRates(d)) };
});
vi.mock("@/lib/api/rate-limit", () => ({
  checkRateLimit: vi.fn(() => ({ allowed: true, limit: 999, remaining: 999, resetAt: 0 })),
  getClientIp: () => "127.0.0.1",
  shouldBypassRateLimit: () => true,
}));

import { POST } from "@/app/api/calc/transfer/multi/route";

const PENALTY = { filingType: "none", penaltyReason: "normal", determinedTax: 0, reductionAmount: 0, priorPaidTax: 0, originalFiledTax: 0, excessRefundAmount: 0, interestSurcharge: 0 };
const SELF = { type: "self_farming", farmingYears: 10 };
const PRL = { type: "public_rental_land", buyerQualified: "yes" };

async function calc(reductions: unknown[]) {
  const body = {
    taxYear: 2027, annualBasicDeductionUsed: 0, priorReductionUsage: [2025, 2026].map((year) => ({ year, type: "self_farming", amount: 100_000_000 })),
    properties: [{
      propertyId: "a1", propertyLabel: "토지", propertyType: "land", transferDate: "2027-03-01", acquisitionDate: "2005-01-01", transferPrice: 2_000_000_000, acquisitionPrice: 400_000_000,
      expenses: 0, useEstimatedAcquisition: false, householdHousingCount: 0, residencePeriodMonths: 0, isRegulatedArea: false, wasRegulatedAtAcquisition: false, isUnregistered: false,
      isNonBusinessLand: false, isOneHousehold: false, reductions, filingPenaltyDetails: PENALTY,
    }],
  };
  const res = await POST(new NextRequest("http://localhost/api/calc/transfer/multi", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(body) }));
  const json = await res.json();
  expect(res.status, JSON.stringify(json).slice(0, 400)).toBe(200);
  // 내부 표시가 응답에 새지 않는다
  expect(JSON.stringify(json)).not.toMatch(/"choice":/);
  return json.data;
}

it("둘 다 고른 신고 = §97의10만 고른 신고", async () => {
  const both = await calc([SELF, PRL]);
  const only = await calc([PRL]);
  expect([both.determinedTax, both.penaltyTax, both.totalTax]).toEqual([371_394_750, 74_278_950, 503_349_120]);
  expect(both.totalTax).toBe(only.totalTax);
});
