/**
 * anchor — 다주택 중과 한시 유예(영 §167의3①12의2 · §167의10①12의2) 나·다목 판정(폼 → ⑧ → ④ → route).
 *
 * SR1225-117: 나목1) 허가 신청 · 다목1) 매매계약은 2026-05-09까지여야 한다. 05-09 / 05-10 경계(안전망).
 * 공통 시료: 강남구 2주택 · 2014-01-01 취득 5억 → 10억. 유예면 과세표준 377,500,000 × 40% − 25,940,000 = 125,060,000,
 *   지방소득세를 더해 137,566,000. 유예가 아니면 기본세율 + 20%p 299,816,000.
 */
import { describe, it, expect, vi } from "vitest";

vi.mock("@/lib/db/tax-rates", async (importOriginal) => {
  const actual = await importOriginal<typeof import("@/lib/db/tax-rates")>();
  return { ...actual, preloadTaxRates: vi.fn(async (_t: unknown, d: Date) => actual.loadFallbackTransferRates(d)) };
});
vi.mock("@/lib/api/rate-limit", async (importOriginal) => ({
  ...(await importOriginal<object>()),
  checkRateLimit: vi.fn().mockReturnValue({ allowed: true, limit: 30, remaining: 29, resetAt: Date.now() + 60_000 }),
  getClientIp: vi.fn().mockReturnValue("127.0.0.1"),
}));

import { daGrace, graceForm, naGrace, runGrace } from "./_helpers/sr1225-grace-form";

const SUSPENDED = 137_566_000;
const SURCHARGED = 299_816_000;

describe("SR1225-117 나·다목 2026-05-09 경계", () => {
  it.each([
    ["2026-05-09", SUSPENDED, true],
    ["2026-05-10", SURCHARGED, false],
  ] as const)("SR117-1 강남 나목 · 허가 신청 %s · 계약 06-01 · 양도 09-09", async (applied, total, suspended) => {
    const r = await runGrace(
      graceForm({ transferDate: "2026-09-09", gracePeriod: naGrace({ permitApplicationDate: applied, contractDate: "2026-06-01" }) }),
    );
    expect(r.totalTax).toBe(total);
    expect(r.suspended).toBe(suspended);
    if (suspended) expect(r.basis).toBe("na");
  });

  it.each([
    ["2026-05-09", SUSPENDED, true],
    ["2026-05-10", SURCHARGED, false],
  ] as const)("SR117-2 강남 다목 · 계약 %s · 양도 08-20", async (contract, total, suspended) => {
    const r = await runGrace(graceForm({ transferDate: "2026-08-20", gracePeriod: daGrace({ contractDate: contract }) }));
    expect(r.totalTax).toBe(total);
    expect(r.suspended).toBe(suspended);
    if (suspended) expect(r.basis).toBe("da");
  });
});
