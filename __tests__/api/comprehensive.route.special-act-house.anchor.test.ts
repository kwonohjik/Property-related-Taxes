/**
 * anchor — 조특법 의제 주택의 취득일이 라우트를 지나 엔진까지 닿는지 (납세의무 기준 9억/14억을 가른다)
 */
import { describe, it, expect, vi } from "vitest";
import { NextRequest } from "next/server";

vi.mock("@/lib/api/rate-limit", () => ({
  checkRateLimit: vi.fn().mockReturnValue({ allowed: true, limit: 30, remaining: 29, resetAt: Date.now() + 60_000 }),
  getClientIp: vi.fn().mockReturnValue("127.0.0.1"),
  shouldBypassRateLimit: vi.fn().mockReturnValue(false),
}));
vi.mock("@/lib/db/tax-rates", async (importOriginal) => {
  const actual = await importOriginal<typeof import("@/lib/db/tax-rates")>();
  return { ...actual, preloadTaxRates: vi.fn().mockRejectedValue(new Error("offline")) };
});

import { POST } from "@/app/api/calc/comprehensive/route";

const EOK = 100_000_000;

describe("2027 귀속 10억(비거주) + 인구감소지역 3억", () => {
  it.each([
    ["2026-12-31", 254_833],
    ["2027-01-01", 0],
  ])("취득일 %s → %i원", async (specialActAcquisitionDate, expected) => {
    const res = await POST(
      new NextRequest("http://localhost/api/calc/comprehensive", {
        method: "POST",
        body: JSON.stringify({
          assessmentYear: 2027,
          isOneHouseOwner: false,
          properties: [
            { propertyId: "m", assessedValue: 10 * EOK, location: "metro", residenceStatus: "non_resident" },
            {
              propertyId: "s",
              assessedValue: 3 * EOK,
              location: "non_metro",
              residenceStatus: "non_resident",
              section8para4Type: "population_decline_71_2",
              specialActAcquisitionDate,
              specialActAcquisitionStdPrice: 3 * EOK,
              specialActRegion: "decline",
              specialActDeclared: true,
            },
          ],
        }),
      }),
    );
    const json = await res.json();
    expect(res.status, JSON.stringify(json)).toBe(200);
    expect((json.data?.result ?? json.data).totalHousingTax).toBe(expected);
  });
});
