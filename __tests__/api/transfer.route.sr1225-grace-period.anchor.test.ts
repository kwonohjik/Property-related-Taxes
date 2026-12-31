/**
 * anchor — 다주택 중과 한시 유예(영 §167의3①12의2 · §167의10①12의2) 나·다목 판정(폼 → ⑧ → ④ → route).
 *
 * SR1225-117: 나목1) 허가 신청 · 다목1) 매매계약은 2026-05-09까지여야 한다. 05-09 / 05-10 경계(안전망).
 * SR1225-49: 나목4) 표 밖 조정대상지역(용인 기흥구 · 구리시 · 화성 동탄구 — 2026-07-01 지정)은 4개월이다. 조문에 「2026.5.9. 당시
 *   조정대상지역일 것」이라는 요건은 없다(결정 Q-28). 나목의 2026-05-10 이후 계약은 2026-09-09까지. 종전에는 대상 아님으로 보고 중과했다.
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

import { otherHouse } from "./_helpers/sr1225-region-form";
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

const OUTSIDE_TABLE: [name: string, code: string, address: string][] = [
  ["용인 기흥구", "4146310100", "경기도 용인시 기흥구 구갈동 1"],
  ["구리시", "4131010100", "경기도 구리시 갈매동 1"],
  ["화성 동탄구", "4159710100", "경기도 화성시 동탄구 능동 1"],
];

describe("SR1225-49 나목4) 표 밖 조정대상지역 — 4개월", () => {
  describe.each(OUTSIDE_TABLE)("%s", (_n, regionCode, addressJibun) => {
    const asset = { regionCode, addressJibun };
    it.each(["2026-08-10", "2026-08-20"])("SR49-1 다목 · 계약 04-20 → 양도 %s — 유예", async (td) => {
      const r = await runGrace(graceForm({ asset, transferDate: td, gracePeriod: daGrace() }));
      expect(r.totalTax).toBe(SUSPENDED);
      expect(r.basis).toBe("da");
      expect(r.deadline).toBe("2026-08-20");
    });
    it("SR49-2 다목 · 양도 08-21 — 기한 뒤", async () => {
      const r = await runGrace(graceForm({ asset, transferDate: "2026-08-21", gracePeriod: daGrace() }));
      expect(r.totalTax).toBe(SURCHARGED);
      expect(r.suspended).toBe(false);
    });
    it.each(["2026-08-31", "2026-09-09"])("SR49-3 나목 · 신청 05-08 · 계약 07-20 → 양도 %s — 절대기한 2026-09-09", async (td) => {
      const r = await runGrace(graceForm({ asset, transferDate: td, gracePeriod: naGrace() }));
      expect(r.totalTax).toBe(SUSPENDED);
      expect(r.basis).toBe("na");
      expect(r.deadline).toBe("2026-09-09");
    });
    it("SR49-4 나목 · 양도 09-10 — 절대기한 뒤", async () => {
      const r = await runGrace(graceForm({ asset, transferDate: "2026-09-10", gracePeriod: naGrace() }));
      expect(r.totalTax).toBe(SURCHARGED);
      expect(r.suspended).toBe(false);
    });
  });

  it("SR49-7 기흥 3주택 다목 08-10 — 유예 / 보유 2년 미만은 유예 아님", async () => {
    const asset = { regionCode: OUTSIDE_TABLE[0][1], addressJibun: OUTSIDE_TABLE[0][2] };
    const three = await runGrace(graceForm({ asset, transferDate: "2026-08-10", gracePeriod: daGrace(), houses: [otherHouse("h1"), otherHouse("h2")] }));
    expect(three.totalTax).toBe(SUSPENDED);
    expect(three.basis).toBe("da");
    const short = await runGrace(graceForm({ asset: { ...asset, acquisitionDate: "2025-03-01" }, transferDate: "2026-08-10", gracePeriod: daGrace() }));
    expect(short.suspended).toBe(false);
    expect(short.totalTax).toBe(328_350_000);
  });
});

describe("SR1225-118 가목(2026-05-09까지 양도) 유예의 근거 목 — 경과조치 입력 없이 날짜로 유예해도 「a」를 싣는다", () => {
  it.each([
    ["2022-05-10", 155_760_000],
    ["2024-06-03", 146_366_000],
    ["2026-02-26", SUSPENDED],
    ["2026-02-27", SUSPENDED],
    ["2026-05-09", SUSPENDED],
  ] as const)("SR118-1 강남 2주택 · 양도 %s — 세액 그대로 · 근거 a", async (td, total) => {
    const r = await runGrace(graceForm({ transferDate: td }));
    expect(r.totalTax).toBe(total);
    expect(r.suspended).toBe(true);
    expect(r.basis).toBe("a");
  });

  it.each(["2024-06-03", "2026-05-09"])("SR118-2 보유 2년 미만(양도 %s · 취득 1년 전) — 유예 아님 · 근거 없음", async (td) => {
    const acquisitionDate = `${Number(td.slice(0, 4)) - 1}${td.slice(4)}`;
    const r = await runGrace(graceForm({ asset: { acquisitionDate }, transferDate: td }));
    expect(r.suspended).toBe(false);
    expect(r.basis).toBeUndefined();
  });
});

describe("SR1225-112 2017.8.3.~2018.3.31. 구 소득세법 §104④ 지정지역 가산 미반영 고지(세액 불변)", () => {
  const addon = (r: { notices: string[] }) => r.notices.filter((w) => w.includes("지정지역에 있으면 구 소득세법 §104 ④")).length;
  const three = [otherHouse("h1", { acquisitionDate: "2012-03-01" }), otherHouse("h2", { acquisitionDate: "2012-03-01" })];
  it.each([
    ["2017-08-02", 0],
    ["2017-08-03", 1],
    ["2018-03-31", 1],
    ["2018-04-01", 0],
  ] as const)("SR112-1 강남 3주택 · 양도 %s → 고지 %i건", async (td, n) => {
    const r = await runGrace(graceForm({ asset: { acquisitionDate: "2010-01-01" }, transferDate: td, houses: three }));
    expect(addon(r)).toBe(n);
  });

  it("SR112-1 짝 2주택 · 2017-12-31 → 고지 없음", async () => {
    const r = await runGrace(graceForm({ asset: { acquisitionDate: "2010-01-01" }, transferDate: "2017-12-31", houses: [three[0]] }));
    expect(addon(r)).toBe(0);
  });

  it("SR112-4 세액 불변 — 3주택 2017-12-31 산출세액 124,050,000", async () => {
    const r = await runGrace(graceForm({ asset: { acquisitionDate: "2010-01-01" }, transferDate: "2017-12-31", houses: three }));
    expect(r.calculatedTax).toBe(124_050_000);
    expect(addon(r)).toBe(1);
  });
});
