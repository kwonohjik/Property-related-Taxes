/**
 * 양도소득세 집행기준 99-164-9 anchor — 개별주택가격이 고시되기 전에 취득한 주택 및 그에 딸린 토지의 취득시기가 다른 경우.
 *
 *   토지 1995 취득(기준시가 50백만) · 건물 2000 신축(30백만) · 2005 최초공시 주택가격 150백만 ·
 *   최초공시 당시 토지 150백만 + 건물 50백만
 *   ☞ 취득당시 주택가격 60백만 = 150백만 × (50+30) ÷ (150+50)
 *   ☞ 토지 37,500천(= 60백만 × 50 ÷ 80) · 건물 22,500천(= 60백만 − 37,500천)
 *
 * 요청 본문은 화면(Playwright, 토지·건물 취득일 분리 + PHD 3-시점)에서 캡처한 형태 그대로다(2026-12-12 실측).
 * 기존 s3-1 anchor는 60백만 → 37.5/22.5 안분만 고정하고, 「최초공시 × 취득시 합계 ÷ 공시시 합계」 환산까지
 * 토지·건물 취득일이 다른 입력으로 한 번에 고정한 anchor는 없었다.
 *
 * ⚠️ 세액은 mock 세율표 값이라 단언하지 않는다 — 취득 측 값(환산 주택가격·파트별 취득가액·개산공제)만 고정한다.
 */
import { describe, it, expect, vi, beforeEach } from "vitest";
import { NextRequest } from "next/server";
import { makeMockRates } from "../tax-engine/_helpers/mock-rates";

vi.mock("@/lib/db/tax-rates", async (importOriginal) => {
  const actual = await importOriginal<typeof import("@/lib/db/tax-rates")>();
  return { ...actual, preloadTaxRates: vi.fn() };
});
vi.mock("@/lib/api/rate-limit", () => ({
  checkRateLimit: vi
    .fn()
    .mockReturnValue({ allowed: true, limit: 30, remaining: 29, resetAt: Date.now() + 60_000 }),
  getClientIp: vi.fn().mockReturnValue("127.0.0.1"),
  shouldBypassRateLimit: vi.fn().mockReturnValue(false),
}));

import { POST as SINGLE } from "@/app/api/calc/transfer/route";
import { preloadTaxRates } from "@/lib/db/tax-rates";

beforeEach(() => {
  vi.mocked(preloadTaxRates).mockResolvedValue(makeMockRates());
});

const BODY = {
  propertyType: "housing",
  transferPrice: 600_000_000,
  transferDate: "2026-03-01",
  acquisitionPrice: 0,
  acquisitionDate: "2000-06-10", // 건물
  expenses: 0,
  useEstimatedAcquisition: true,
  transferCause: "general",
  acquisitionMethod: "estimated",
  landAcquisitionDate: "1995-05-10", // 토지
  landAcqMode: "estimated",
  buildingAcqMode: "estimated",
  saleSplitMode: "apportioned",
  isSeparateAcquisition: true,
  buildingStandardPriceAtAcquisition: 30_000_000,
  landStandardPriceAtTransfer: 200_000_000,
  buildingStandardPriceAtTransfer: 100_000_000,
  standardPricePerSqmAtAcquisition: 500_000,
  acquisitionArea: 100,
  sellingHouseStdPriceAtTransfer: 300_000_000,
  householdHousingCount: 2,
  householdRightCount: 0,
  residencePeriodMonths: 0,
  isRegulatedArea: true,
  wasRegulatedAtAcquisition: false,
  isUnregistered: false,
  isNonBusinessLand: false,
  acquisitionCause: "purchase",
  transferType: "regular",
  isOneHousehold: false,
  reductions: [],
  annualBasicDeductionUsed: 0,
  priorReductionUsage: [],
  specialHouseExclusions: [],
  houses: [
    { id: "selling", region: "capital", acquisitionDate: "2000-06-10", officialPrice: 300_000_000, isInherited: false, isLongTermRental: false, isApartment: false, isOfficetel: false, isUnsoldHousing: false },
    { id: "declared-other-1", region: "capital", acquisitionDate: "1950-01-01", officialPrice: 300_000_000, isInherited: false, isLongTermRental: false, isApartment: true, isOfficetel: false, isUnsoldHousing: false },
  ],
  sellingHouseId: "selling",
  householdNoPresaleRightsConfirmed: true,
  preHousingDisclosure: {
    firstDisclosureDate: "2005-04-30",
    firstDisclosureHousingPrice: 150_000_000,
    landArea: 100,
    landPricePerSqmAtAcquisition: 500_000,
    buildingStdPriceAtAcquisition: 30_000_000,
    landPricePerSqmAtFirstDisclosure: 1_500_000,
    buildingStdPriceAtFirstDisclosure: 50_000_000,
    transferHousingPrice: 300_000_000,
    landPricePerSqmAtTransfer: 2_000_000,
    buildingStdPriceAtTransfer: 100_000_000,
  },
};

type Part = { acquisitionPrice: number; appraisalDeduction: number; stdPriceAtAcq: number; acquisitionDate: string };
type Json = {
  data?: { result?: { estimatedBase?: number; splitDetail?: { land: Part; building: Part } } };
  error?: unknown;
};

async function post(body: unknown): Promise<{ status: number; json: Json }> {
  const res = await SINGLE(
    new NextRequest("http://localhost/api/calc/transfer", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(body),
    }),
  );
  return { status: res.status, json: (await res.json()) as Json };
}

describe("집행기준 99-164-9 — 토지·건물 취득일이 다른 개별주택가격 미공시 취득", () => {
  it("A1 사례 그대로 — 취득당시 주택가격 60백만 → 토지 37,500천 · 건물 22,500천", async () => {
    const { status, json } = await post(BODY);
    expect(status).toBe(200);
    const r = json.data!.result!;
    const sd = r.splitDetail!;
    // 파트별 취득 당시 기준시가(주택가격 안분 성분) — 집행기준 토지 37,500천 · 주택(건물) 22,500천
    expect(sd.land.stdPriceAtAcq).toBe(37_500_000);
    expect(sd.building.stdPriceAtAcq).toBe(22_500_000);
    expect(sd.land.stdPriceAtAcq + sd.building.stdPriceAtAcq).toBe(60_000_000);
    // 파트별 취득일은 각자 — 토지 1995 · 건물 2000
    expect(sd.land.acquisitionDate).toBe("1995-05-10");
    expect(sd.building.acquisitionDate).toBe("2000-06-10");
    // 개산공제 = 각 성분 × 3%
    expect(sd.land.appraisalDeduction).toBe(1_125_000);
    expect(sd.building.appraisalDeduction).toBe(675_000);
    // 환산취득가 = 양도가액 600백만 × 60백만 ÷ 양도시 주택가격 300백만 = 120백만 (토지 75백만 + 건물 45백만)
    expect(r.estimatedBase).toBe(120_000_000);
    expect(sd.land.acquisitionPrice).toBe(75_000_000);
    expect(sd.building.acquisitionPrice).toBe(45_000_000);
  });

  it("A2 최초공시 주택가격이 2배면 환산 주택가격도 2배(120백만 → 토지 75,000천 · 건물 45,000천) — 공시시 주택가격이 분자다", async () => {
    const body = {
      ...BODY,
      preHousingDisclosure: { ...BODY.preHousingDisclosure, firstDisclosureHousingPrice: 300_000_000 },
    };
    const { status, json } = await post(body);
    expect(status).toBe(200);
    const sd = json.data!.result!.splitDetail!;
    expect(sd.land.stdPriceAtAcq).toBe(75_000_000);
    expect(sd.building.stdPriceAtAcq).toBe(45_000_000);
  });

  it("A3 최초공시 당시 건물 기준시가가 50→100백만이면 분모 250백만 → 환산 주택가격 48백만(토지 30,000천 · 건물 18,000천) — 분모가 공시시 합계다", async () => {
    const body = {
      ...BODY,
      preHousingDisclosure: { ...BODY.preHousingDisclosure, buildingStdPriceAtFirstDisclosure: 100_000_000 },
    };
    const { status, json } = await post(body);
    expect(status).toBe(200);
    const sd = json.data!.result!.splitDetail!;
    // 150백만 × 80 ÷ (150+100) = 48백만 → 토지 48 × 50 ÷ 80 = 30백만 · 건물 18백만
    expect(sd.land.stdPriceAtAcq + sd.building.stdPriceAtAcq).toBe(48_000_000);
    expect(sd.land.stdPriceAtAcq).toBe(30_000_000);
    expect(sd.building.stdPriceAtAcq).toBe(18_000_000);
  });
});
