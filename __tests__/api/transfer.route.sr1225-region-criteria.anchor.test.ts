/**
 * anchor — 다주택 중과 주택 수의 지역 구분(폼 → ④ → route).
 *
 * SR1225-47: 광주 자치구의 현행 코드(12210 등) 주택에 「인구감소지역 소재」를 켜면 세컨드홈(「소득세법 시행령」 §167의3①12호 라목)으로 주택 수에서 빠졌다.
 *   라목 단서는 광역시(군 제외)에 소재하는 주택을 제외한다 — 옛 코드 29110과 같은 결과여야 한다.
 * 금액은 지방소득세 포함.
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

import { otherHouse, regionForm, runRegion } from "./_helpers/sr1225-region-form";

const GANGNAM = { regionCode: "1168010600", addressJibun: "서울특별시 강남구 역삼동 1", fixedAcquisitionPrice: "500000000", actualSalePrice: "1200000000" };

describe("SR1225-47 인구감소지역 세컨드홈 — 광주 자치구 현행 코드", () => {
  it.each([
    ["SR47-2 광주 동구(현행)", "1221010100", "capital", 512_886_000, 3, []],
    ["SR47-2 광주 광산구(현행)", "1233010100", "capital", 512_886_000, 3, []],
    ["SR47-2 광주 동구(옛 코드)", "2911010100", "capital", 512_886_000, 3, []],
    ["SR47-3 (대조) 해남군", "1279025000", "non_capital", 436_161_000, 2, ["population_decline_second_home"]],
  ] as const)("%s — 강남 5억 → 12억 · 2026-12-10 양도", async (_n, regionCode, region, total, count, excluded) => {
    const r = await runRegion(
      regionForm({
        asset: { ...GANGNAM, acquisitionDate: "2015-01-01" },
        houses: [
          otherHouse("h1"),
          otherHouse("h2", {
            regionCode, region, acquisitionDate: "2026-08-01", officialPrice: "320000000", acquisitionOfficialPrice: "300000000",
            isPopulationDeclineArea: true, populationAreaType: "interest",
          }),
        ],
        transferDate: "2026-12-10",
      }),
    );
    expect([r.totalTax, r.effectiveHouseCount, r.excludedHouses]).toEqual([total, count, excluded]);
  });
});
