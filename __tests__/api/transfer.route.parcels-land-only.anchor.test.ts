/**
 * anchor — 비토지 요청의 `parcels` ⑫ 거부. 계획서: docs/00-pm/parcel-non-land-api-reject.plan.md (Q-1 a)
 *
 * 종전: 엔진 다필지 분기가 `propertyType`을 보지 않아 주택 요청에 `parcels`가 붙으면 토지·건물 분리 계산과
 *       파트 이월과세가 통째로 빠졌다(mock 172,260,000 → 341,010,000). 일반건물은 받아 놓고 무시했다.
 *
 * | # | 사안 | 주장 |
 * |---|---|---|
 * | PL-1 | 주택 분리 + 토지 파트 이월과세(`landCarryoverPart`) + parcels | 400(문구) · parcels 없으면 200 · 172,260,000 |
 * | PL-2 | 일반건물 + 토지 파트 이월과세 + parcels | 400 · parcels 없으면 155,532,000 |
 * | PL-3 | 토지 + parcels | 200 · 필지 결과 그대로(다필지 무변경) |
 */
import { describe, it, expect, vi, beforeEach } from "vitest";
import { NextRequest } from "next/server";
import { makeMockRates } from "../tax-engine/_helpers/mock-rates";
vi.mock("@/lib/db/tax-rates", async (o) => ({ ...(await o<typeof import("@/lib/db/tax-rates")>()), preloadTaxRates: vi.fn() }));
vi.mock("@/lib/api/rate-limit", () => ({
  checkRateLimit: vi.fn().mockReturnValue({ allowed: true, limit: 30, remaining: 29, resetAt: Date.now() + 60_000 }),
  getClientIp: vi.fn().mockReturnValue("127.0.0.1"), shouldBypassRateLimit: vi.fn().mockReturnValue(false),
}));
import { POST } from "@/app/api/calc/transfer/route";
import { preloadTaxRates } from "@/lib/db/tax-rates";
import { bodyOf } from "../calc/_helpers/split-carryover-c-form";
import { aForm } from "../calc/_helpers/split-carryover-a-form";
import { PARCELS_LAND_ONLY_MESSAGE } from "@/lib/api/transfer-tax-schema-required-refines";
beforeEach(() => { vi.mocked(preloadTaxRates).mockResolvedValue(makeMockRates() as never); });
// eslint-disable-next-line @typescript-eslint/no-explicit-any
type B = Record<string, any>;
async function post(body: B) {
  const res = await POST(new NextRequest("http://localhost/api/calc/transfer", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(body) }));
  const j = (await res.json()) as B;
  const r = j.data?.result ?? {}; const a = j.data?.aggregated;
  return { status: res.status, err: j.error ? JSON.stringify(j.error).slice(0, 250) : undefined, mode: j.data?.mode,
    tax: r.determinedTax ?? a?.determinedTax, gain: r.transferGain ?? a?.totalTransferGain, parcelDetails: (r.parcelDetails ?? []).length,
    split: !!r.splitDetail, co: !!r.carryoverTaxationDetail || !!r.splitCarryoverDetail, props: (a?.properties ?? []).map((p: B) => [p.propertyId, p.acquisitionPrice, p.transferGain]) };
}
const PARCELS = (acqDate: string, price: number) => [{ id: "p1", acquisitionDate: acqDate, acquisitionMethod: "actual", acquisitionPrice: price, acquisitionArea: 100, transferArea: 100 }];
const GB = { landArea: 100, buildingArea: 200, buildingFootprintArea: 50, transferLandPricePerSqm: 2_000_000, transferBuildingStdPrice: 200_000_000,
  zoneType: "general_residential", acquisitionLandPricePerSqm: 1_000_000, acquisitionBuildingStdPrice: 100_000_000, buildingAcquisitionCause: "purchase" };
const GBC = { propertyType: "general_building", transferDate: "2024-06-01", acquisitionDate: "2021-03-01", acquisitionPrice: 0, expenses: 0, useEstimatedAcquisition: true,
  householdHousingCount: 2, isRegulatedArea: false, wasRegulatedAtAcquisition: false, isUnregistered: false, isNonBusinessLand: false, isOneHousehold: false,
  reductions: [], annualBasicDeductionUsed: 0, residencePeriodMonths: 0, transferPrice: 1_000_000_000 };
const CO = { giftRegistryDate: "2021-03-01", donorAcquisitionDate: "2005-06-15", donorAcquisitionPrice: 150_000_000, useEstimatedAcquisition: false, giftTaxAmount: 30_000_000, giftDateValuation: 400_000_000 };
describe("PL 비토지 + parcels 거부", () => {
  it("PL-1 주택 분리 + 토지 파트 이월과세 — parcels면 400 · 없으면 172,260,000", async () => {
    const body = await bodyOf(aForm("purchase"));
    expect(body.landCarryoverPart).toBeDefined();
    expect(await post(body)).toMatchObject({ status: 200, tax: 172_260_000, split: true });
    const r = await post({ ...body, parcels: PARCELS("2023-03-01", 300_000_000) });
    expect(r.status).toBe(400);
    expect(r.err).toContain(PARCELS_LAND_ONLY_MESSAGE);
  });
  it("PL-2 일반건물 + 토지 파트 이월과세 — parcels면 400 · 없으면 155,532,000", async () => {
    const body = { ...GBC, generalBuildingValuation: { ...GB, landAcquisitionCause: "carryover_gift", landCarryoverTaxation: CO } };
    expect(await post(body)).toMatchObject({ status: 200, tax: 155_532_000 });
    const r = await post({ ...body, parcels: PARCELS("2021-03-01", 400_000_000) });
    expect(r.status).toBe(400);
    expect(r.err).toContain(PARCELS_LAND_ONLY_MESSAGE);
  });
  it("PL-3 토지 + parcels — 200 · 다필지 그대로", async () => {
    const r = await post({ ...GBC, propertyType: "land", generalBuildingValuation: undefined, useEstimatedAcquisition: false, acquisitionDate: "2015-01-01", acquisitionCause: "purchase",
      transferPrice: 500_000_000, parcels: PARCELS("2015-01-01", 100_000_000) });
    expect(r).toMatchObject({ status: 200, gain: 400_000_000, parcelDetails: 1 });
  });
});
