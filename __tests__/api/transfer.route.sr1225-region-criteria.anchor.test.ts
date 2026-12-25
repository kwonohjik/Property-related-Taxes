/**
 * anchor — 다주택 중과 주택 수의 지역 구분(폼 → ④ → route).
 *
 * SR1225-47: 광주 자치구의 현행 코드(12210 등) 주택에 「인구감소지역 소재」를 켜면 세컨드홈(「소득세법 시행령」 §167의3①12호 라목)으로 주택 수에서 빠졌다.
 *   라목 단서는 광역시(군 제외)에 소재하는 주택을 제외한다 — 옛 코드 29110과 같은 결과여야 한다.
 * SR1225-48(결정 Q-27 (2안)): 양도 뒤 읍이 동으로 바뀐 경기 광주시 옛 오포읍(2022.9.1. 7개 동 설치)은 현행 코드로 들어와 읍이던 때의 양도에도 지역기준이다.
 *   판정은 그대로 두고, 읍이었다면 결론이 갈리는 행(양도 당시 기준시가 3억원 이하·미입력)에 확인 필요 고지를 낸다.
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

describe("SR1225-48 양도 뒤 읍에서 동으로 바뀐 곳 — 옛 오포읍 신현동", () => {
  const SINHYEON = "4161011500";
  const opo = (r: { notices: string[] }) => r.notices.filter((n) => n.includes("오포읍"));
  const gangnamSale = (transferDate: string, h2: Record<string, unknown>) =>
    runRegion(
      regionForm({
        asset: { ...GANGNAM, acquisitionDate: "2014-01-01", standardPriceAtTransfer: "900000000" },
        houses: [otherHouse("h1"), otherHouse("h2", { regionCode: SINHYEON, acquisitionDate: "2016-05-01", officialPrice: "250000000", ...h2 })],
        transferDate,
      }),
    );

  it("SR48-1 강남 양도 · 신현동 2.5억 보유 · 2021-06-10 — 세액은 그대로, 고지 1건", async () => {
    const r = await gangnamSale("2021-06-10", {});
    expect([r.totalTax, r.effectiveHouseCount]).toEqual([513_480_000, 3]);
    expect(opo(r)).toEqual([
      "보유 주택(경기도 광주시 신현동)은 2022.9.1. 전에는 오포읍이었습니다. 양도 당시 읍·면이었다면 기준시가 3억원 이하 주택은 주택 수에서 빠집니다(소득세법 시행령 §167의3①1호) — 확인 필요",
    ]);
  });

  it("SR48-2 기준시가 3억원까지 고지 · 1원만 넘어도 결론과 무관해 침묵", async () => {
    expect(opo(await gangnamSale("2021-06-10", { officialPrice: "300000000" }))).toHaveLength(1);
    expect(opo(await gangnamSale("2021-06-10", { officialPrice: "300000001" }))).toHaveLength(0);
  });

  it("SR48-3 전환일(2022-09-01)부터의 양도 · 유예 기간 양도 · 처음부터 동이던 곳(태전동)은 침묵", async () => {
    expect(opo(await gangnamSale("2026-06-10", {}))).toHaveLength(0);
    expect(opo(await gangnamSale("2022-08-31", {}))).toHaveLength(0);
    expect(opo(await gangnamSale("2021-06-10", { regionCode: "4161011000" }))).toHaveLength(0);
  });

  // 중과 대상에서 빠지는 근거 조문은 세대 주택 수로 갈린다 — 3주택 이상 §167의3①1호 · 2주택 §167의10①1호
  it.each([
    ["3주택", [otherHouse("h1"), otherHouse("h2", { regionCode: "1168010600" })], 3, 126_390_000, "소득세법 시행령 §167의3①1호"],
    ["2주택", [otherHouse("h1")], 2, 104_665_000, "소득세법 시행령 §167의10①1호"],
  ] as const)("SR48-4 신현동 주택 자신의 양도 · %s — 세액은 그대로, 중과 대상 문구 1건", async (_n, houses, count, total, basis) => {
    const r = await runRegion(
      regionForm({
        asset: {
          regionCode: SINHYEON, addressJibun: "경기도 광주시 1", acquisitionDate: "2014-01-01", fixedAcquisitionPrice: "200000000",
          actualSalePrice: "400000000", standardPriceAtTransfer: "250000000",
        },
        houses: [...houses],
        transferDate: "2021-06-10",
      }),
    );
    expect([r.totalTax, r.effectiveHouseCount]).toEqual([total, count]);
    expect(opo(r)).toHaveLength(1);
    expect(opo(r)[0]).toContain("양도 주택(경기도 광주시 신현동)");
    expect(opo(r)[0]).toContain(`중과 대상에서도 빠집니다(${basis})`);
  });
});
