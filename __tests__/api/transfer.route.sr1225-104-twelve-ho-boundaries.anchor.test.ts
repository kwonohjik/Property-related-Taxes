/**
 * anchor — SR1225-104: 「소득세법 시행령」 §167의3①12호 경계 7곳(안전망). 고치기 전 코드에서도 통과한다.
 *
 * - 가목: 취득·준공 2024.1.10.~2027.12.31. · 전용 60㎡ 이하 · 취득가액 6억원(수도권) 이하
 * - 나목: 수도권 밖 준공 후 미분양 · 취득가액 7억원 이하(2026.2.27. 이후 취득분 — 개정 부칙 §11) · 그 전 취득분은 6억원
 * - 다·라목: 2026.1.1. 이후 취득 · 2026.2.27. 시행본부터(그 전 양도에는 다·라목이 없다)
 *
 * 공통 시료: 강남 주택(2014-01-01 취득 5억 → 10억) + 명부 2채(12호 후보 h1 · 서초 일반 주택 h2) · 2026-09-18 양도.
 * 12호가 서면 2주택(299,816,000), 서지 않으면 3주택(354,541,000). 금액은 지방소득세 포함.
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

import { calcForm, row, runCalc, SAMCHEOK } from "./_helpers/sr1225-twelve-ho-forms";
import type { Obj } from "./_helpers/sr1225-twelve-ho-forms";

const TWO = 299_816_000;
const THREE = 354_541_000;
const BASE = { transferDate: "2026-09-18", price: "1000000000", asset: { acquisitionDate: "2014-01-01", fixedAcquisitionPrice: "500000000" } };

/** 가목 소형 신축 — 2024-06-01 취득 · 준공 2024-05-01 · 전용 59㎡ · 취득가 5억 · 수도권(서초) */
const smallNew = (o: Obj = {}) =>
  row("h1", { acquisitionDate: "2024-06-01", officialPrice: "400000000", acquisitionPrice: "500000000", exclusiveArea: "59", completionDate: "2024-05-01", ...o });
/** 나목 준공 후 미분양 — 충남 천안(수도권 밖) · 2026-02-27 취득 · 7억 · 84㎡ */
const unsold = (o: Obj = {}) =>
  row("h1", {
    acquisitionDate: "2026-02-27", region: "non_capital", regionCode: "4420010100", officialPrice: "400000000",
    acquisitionPrice: "700000000", exclusiveArea: "84", completionDate: "2025-06-01", isUnsoldNewHouse: true, ...o,
  });
/** 다목 세컨드홈 — 삼척 · 2026-01-01 취득 · 취득일 현재 기준시가 4억 */
const secondHome = (o: Obj = {}) =>
  row("h1", { acquisitionDate: "2026-01-01", region: "non_capital", regionCode: SAMCHEOK, officialPrice: "400000000", acquisitionOfficialPrice: "400000000", ...o });

const run = (h1: Obj, over: Partial<typeof BASE> = {}) => runCalc(calcForm({ ...BASE, ...over, houses: [h1, row("h2")] }));
const RELIEF_2028 = { transferDate: "2028-03-02", asset: { ...BASE.asset, surchargeReliefHouse: "no" } };

describe("SR1225-104 12호 경계 — 경계 안이면 주택 수에서 빠지고 경계 밖이면 산입한다", () => {
  const cases: [string, Obj, Obj, Partial<typeof BASE>?][] = [
    ["E12-1 가목 준공일 2024-01-10 ↔ 2024-01-09", smallNew({ completionDate: "2024-01-10", acquisitionDate: "2024-01-10" }), smallNew({ completionDate: "2024-01-09", acquisitionDate: "2024-01-10" })],
    ["E12-2 가목 전용 60㎡ ↔ 60.01㎡", smallNew({ exclusiveArea: "60" }), smallNew({ exclusiveArea: "60.01" })],
    ["E12-3 가목 취득가 6억 ↔ 6억 1원", smallNew({ acquisitionPrice: "600000000" }), smallNew({ acquisitionPrice: "600000001" })],
    ["E12-4 나목 7억 · 2026-02-27 취득 ↔ 2026-02-26 취득(6억 한도)", unsold(), unsold({ acquisitionDate: "2026-02-26" })],
    ["E12-5 다목 2026-01-01 취득 ↔ 2025-12-31 취득", secondHome(), secondHome({ acquisitionDate: "2025-12-31" })],
    ["E12-6 가목 준공 2027-12-31 ↔ 2028-01-01(2028-03-02 양도)", smallNew({ completionDate: "2027-12-31", acquisitionDate: "2027-12-31" }), smallNew({ completionDate: "2028-01-01", acquisitionDate: "2027-12-31" }), RELIEF_2028],
  ];
  for (const [name, inside, outside, over] of cases) {
    it(name, async () => {
      const a = await run(inside, over);
      const b = await run(outside, over);
      expect([a.effectiveHouseCount, a.totalTax, a.excluded.some((e) => e.startsWith("h1:"))]).toEqual([2, TWO, true]);
      expect([b.effectiveHouseCount, b.totalTax, b.excluded.some((e) => e.startsWith("h1:"))]).toEqual([3, THREE, false]);
    });
  }

  it("E12-7 다목 시행본 경계 — 2026-02-27 양도는 빠지고 2026-02-26 양도는 산입(한시 유예라 세액은 같다)", async () => {
    const a = await run(secondHome(), { transferDate: "2026-02-27" });
    const b = await run(secondHome(), { transferDate: "2026-02-26" });
    expect([a.effectiveHouseCount, a.totalTax]).toEqual([2, 137_566_000]);
    expect([b.effectiveHouseCount, b.totalTax]).toEqual([3, 137_566_000]);
  });
});
