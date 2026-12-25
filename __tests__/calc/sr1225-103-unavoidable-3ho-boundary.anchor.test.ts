/**
 * SR1225-103 — 2주택 중과 배제 3호(소득세법 시행령 §167의10①3호 · 부득이한 사유로 다른 시·군으로 주거를 이전하기 위해 취득한 1주택)의
 * 「취득 당시 기준시가의 합계액이 3억원을 초과하지 아니하는 것」과 「취득 후 1년 이상 거주」 경계(계산기 폼 → ⑧ → ④ → ⑫⑭ route → 엔진).
 *
 * 시료: 강남 주택(2014-01-01 취득 · 5억 → 10억) + 서초 일반주택 1 · 2026-09-18 양도. 금액은 지방소득세를 포함한 총액이다.
 * 고치기 전 코드에서도 같은 값이다(안전망).
 */
import { describe, expect, it, vi } from "vitest";

vi.mock("@/lib/db/tax-rates", async (o) => {
  const a = await o<typeof import("@/lib/db/tax-rates")>();
  return { ...a, preloadTaxRates: vi.fn(async (_t: unknown, d: Date) => a.loadFallbackTransferRates(d)) };
});
vi.mock("@/lib/api/rate-limit", () => ({
  checkRateLimit: vi.fn().mockReturnValue({ allowed: true, limit: 30, remaining: 29, resetAt: Date.now() + 60_000 }),
  getClientIp: vi.fn().mockReturnValue("127.0.0.1"),
  shouldBypassRateLimit: vi.fn().mockReturnValue(true),
}));
import { calcErrors, mkCalc, reasonTypes, row, runCalc, type J } from "./_helpers/sr1225-a2-forms";

const T = { td: "2026-09-18", price: "1000000000", asset: { acquisitionDate: "2014-01-01", fixedAcquisitionPrice: "500000000" } };
const unavoidable = (o: J) => ({
  form: { sellingHouseExclusion: { ...(mkCalc({}) as J).sellingHouseExclusion, isUnavoidableReason: true, unavoidableReasonUnresolved: true, ...o } },
});

describe("SR1225-103 2주택 3호 — 3억 · 1년 경계", () => {
  it.each([
    ["UN-1 3억 · 2년", "300000000", "2", true, 137_566_000],
    ["UN-2 3억 1원 · 2년", "300000001", "2", false, 299_816_000],
    ["UN-3 2억 · 1년", "200000000", "1", true, 137_566_000],
    ["UN-4 2억 · 1년 미만", "200000000", "0.9", false, 299_816_000],
  ] as const)("%s", async (_n, price, years, excluded, total) => {
    const f = mkCalc({ ...T, houses: [row("h1")], ...unavoidable({ unavoidableResidenceYears: years, acquisitionOfficialPrice: price }) });
    expect(calcErrors(f)).toEqual([]);
    const r = await runCalc(f);
    expect(r.status).toBe(200);
    expect(r.detail.effectiveHouseCount).toBe(2);
    expect(reasonTypes(r.detail)).toEqual(excluded ? ["unavoidable_reason_two_house"] : []);
    expect(r.totalTax).toBe(total);
  });
});
