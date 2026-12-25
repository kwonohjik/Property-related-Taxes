/**
 * anchor — 동 안 일부 지구만 조정대상지역이던 동의 양도 주택(폼 → ④ → route).
 *
 * SR1225-111: 「지구 밖」 답을 중과 판정(명부의 양도 행)에 넘기는 줄(`transfer-tax-api-houses.ts`)이 빠지면 비조정 주택이 중과된다.
 * 공통 시료: 2014-03-15 취득 3억 → 8억 · 서초구 1채를 더 보유한 2주택. 금액은 지방소득세 포함.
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

import { regionForm, runRegion } from "./_helpers/sr1225-region-form";

describe("SR1225-111 지구 한정 동 — 「지구 안·밖」 답이 중과 판정에 닿는다", () => {
  it.each([
    ["미선택", undefined, 245_685_000],
    ["지구 안", true, 245_685_000],
    ["지구 밖", false, 173_360_000],
  ] as const)("수원 영통구 이의동(광교택지) 2019-03-05 양도 — %s", async (_n, inDistrict, total) => {
    const r = await runRegion(
      regionForm({
        asset: { regionCode: "4111710300", addressJibun: "경기도 수원시 영통구 이의동 1", regionInDesignatedDistrict: inDistrict },
        transferDate: "2019-03-05",
      }),
    );
    expect(r.body.houses?.find((h) => h.id === "selling")?.inDesignatedDistrict).toBe(inDistrict);
    expect(r.totalTax).toBe(total);
  });
});
