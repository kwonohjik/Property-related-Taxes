/**
 * anchor: 다건 가산세의 기준(예정신고 세액)에도 과거 5년 감면 이력을 반영한다 (조특법 §133 · 국세기본법 §47의2①)
 *
 * §133①2호 — 5년 한도는 「해당 과세기간에 감면받을 양도소득세액과 직전 4개 과세기간에 감면받은 양도소득세액을 합친 금액」으로 계산한다.
 * 종전에는 예정신고 세액 계산이 이력을 받지 않아, 한도를 이미 쓴 감면이 다시 빠진 세액이 가산세 기준이 됐다.
 * 자산이 하나인 신고는 단건 계산과 같은 신고이므로 가산세·총 납부세액이 단건과 같아야 한다.
 *
 * 토지 20억/4억 · 2005-01-01 취득 · 2027-03-01 양도 · 자경 · 5년 한도 2억 소진:
 *   차익 16억 − 장특 30%(4.8억) − 기본공제 250만 = 11.175억 × 45% − 6,594만 = 436,935,000 → 무신고 20% = 87,387,000
 *   (종전 기준 = 436,935,000 − 1억 = 336,935,000 → 67,387,000)
 */
import { describe, expect, it, vi } from "vitest";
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

import { POST as MULTI } from "@/app/api/calc/transfer/multi/route";
import { POST as SINGLE } from "@/app/api/calc/transfer/route";

/* eslint-disable @typescript-eslint/no-explicit-any */
type Obj = Record<string, any>;

const PENALTY = { filingType: "none", penaltyReason: "normal", determinedTax: 0, reductionAmount: 0, priorPaidTax: 0, originalFiledTax: 0, excessRefundAmount: 0, interestSurcharge: 0 };
const DELAY = { unpaidTax: 0, unpaidTaxMode: "auto", paymentDeadline: "2027-05-31", actualPaymentDate: "2027-12-31" };
const SELF = { type: "self_farming", farmingYears: 10 };
const E77 = { type: "public_expropriation", cashCompensation: 1_000_000_000, bondCompensation: 0, bondHoldingYears: null, businessApprovalDate: "2024-01-01" };
const usage = (type: string, amount: number, years = [2025, 2026]) => years.map((year) => ({ year, type, amount }));

const land = (over: Obj = {}): Obj => ({
  propertyType: "land", transferDate: "2027-03-01", acquisitionDate: "2005-01-01", transferPrice: 2_000_000_000, acquisitionPrice: 400_000_000,
  expenses: 0, useEstimatedAcquisition: false, householdHousingCount: 0, residencePeriodMonths: 0, isRegulatedArea: false, wasRegulatedAtAcquisition: false, isUnregistered: false,
  isNonBusinessLand: false, isOneHousehold: false, reductions: [SELF], filingPenaltyDetails: PENALTY, delayedPaymentDetails: DELAY, ...over,
});

const post = async (h: (r: NextRequest) => Promise<Response>, body: Obj): Promise<Obj> => {
  const res = await h(new NextRequest("http://localhost/api/calc", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(body) }));
  const json = await res.json();
  expect(res.status, JSON.stringify(json).slice(0, 500)).toBe(200);
  return json.data;
};
/** 단건 — 단일 자산 결과(`result`)와 신고 단위 집계 결과(`aggregated`: 일반건물)를 같은 모양으로 읽는다. */
const single = async (item: Obj, priorReductionUsage: Obj[]) => {
  const d = await post(SINGLE, { ...item, priorReductionUsage });
  return (d.aggregated ?? d.result) as Obj;
};
const multi = (items: Obj[], priorReductionUsage: Obj[]) =>
  post(MULTI, {
    taxYear: 2027, annualBasicDeductionUsed: 0, priorReductionUsage,
    properties: items.map((p, i) => ({ propertyId: `a${i + 1}`, propertyLabel: `자산 ${i + 1}`, ...p })),
  });

const GB = land({
  propertyType: "general_building", totalPropertyTransferPrice: 2_000_000_000, reductions: [E77],
  generalBuildingValuation: {
    landArea: 100, buildingArea: 200, buildingFootprintArea: 50, transferLandPricePerSqm: 2_000_000, transferBuildingStdPrice: 200_000_000,
    zoneType: "general_residential", acquisitionLandPricePerSqm: 1_000_000, acquisitionBuildingStdPrice: 100_000_000, actualPriceMode: true,
    buildingAcquisitionCause: "purchase", buildingAcquisitionDate: "2005-01-01", landAcquisitionDate: "2005-01-01",
  },
});
describe("자산이 하나인 다건 신고 = 단건 신고", () => {
  it("토지 · 자경 5년 한도 소진 — 무신고 가산세 87,387,000", async () => {
    const m = await multi([land({ delayedPaymentDetails: undefined })], usage("self_farming", 100_000_000));
    expect([m.determinedTax, m.penaltyTax]).toEqual([436_935_000, 87_387_000]);
  });

  it.each([
    ["토지", land(), usage("self_farming", 100_000_000)],
    ["일반건물(토지·건물 카드)", GB, usage("public_expropriation", 145_000_000)],
  ])("%s — 이력이 있어도 가산세·총 납부세액이 단건과 같다", async (_n, item, prior) => {
    const [s, m, m0] = [await single(item, prior), await multi([item], prior), await multi([item], [])];
    expect(m0.determinedTax).toBeLessThan(m.determinedTax); // 이력이 실제로 감면을 줄인다(구별력)
    expect(m.penaltyTax).toBeGreaterThan(m0.penaltyTax);
    expect([m.determinedTax, m.totalTax]).toEqual([s.determinedTax, s.totalTax]);
  });

  it("이력이 5개 과세기간 밖이면 가산세가 이력 없는 신고와 같다", async () => {
    const [m, m0] = [await multi([land()], usage("self_farming", 100_000_000, [2021, 2022])), await multi([land()], [])];
    expect([m.penaltyTax, m.totalTax]).toEqual([m0.penaltyTax, m0.totalTax]);
  });
});

it("자산이 둘 — 감면이 있는 자산의 가산세만 이력으로 달라지고, 감면이 없는 자산은 그대로다", async () => {
  const plain = land({ reductions: [], transferDate: "2027-06-01", transferPrice: 900_000_000 });
  const prior = usage("self_farming", 100_000_000);
  const penalties = (r: Obj) => r.properties.map((p: Obj) => p.penaltyDetail.totalPenalty);
  const [m, m0] = [penalties(await multi([land({ delayedPaymentDetails: undefined }), plain], prior)), penalties(await multi([land({ delayedPaymentDetails: undefined }), plain], []))];
  expect(m[0] - m0[0]).toBe(20_000_000); // 한도 1억 × 20%
  expect(m[1]).toBe(m0[1]);
});
