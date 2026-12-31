/**
 * SR1225-33 · 추가 결정 12 — 주택 출자 원조합원의 청산금 동시신고에서 신축주택은 한시 유예 나목 · 다목 경과조치로 유예되고
 * 청산금 양도일은 유예 기간 밖(2026.5.10. 이후)이면 두 몫의 중과 결론이 갈린다 — ⑧ · ⑫에서 막고 나눠 계산하게 한다(F1은 고지만 했다).
 * 청산금 양도일이 유예 기간 안이면 막지 않는다(F1-33-10 그대로).
 */
import { describe, it, expect, vi } from "vitest";

vi.mock("@/lib/db/tax-rates", async (o) => {
  const a = await o<typeof import("@/lib/db/tax-rates")>();
  return { ...a, preloadTaxRates: vi.fn(async (_t: unknown, d: Date) => a.loadFallbackTransferRates(d)) };
});
vi.mock("@/lib/api/rate-limit", async (o) => ({
  ...(await o<typeof import("@/lib/api/rate-limit")>()),
  checkRateLimit: vi.fn().mockReturnValue({ allowed: true, limit: 30, remaining: 29, resetAt: Date.now() + 60000 }),
  shouldBypassRateLimit: vi.fn().mockReturnValue(true),
}));

import { APT, redevForm, runRedevForm, simultaneous, type J } from "./_helpers/sr1225-redev-route";

const BLOCK = "한 번에 계산할 수 없습니다";
const GRACE = { contractDate: "2026-04-20", isLandPermitTarget: false, depositReceiptConfirmed: true };
const PERMIT = { contractDate: "2026-05-20", isLandPermitTarget: true, permitApplicationDate: "2026-05-01", permitGranted: true, depositReceiptConfirmed: true };
const form = (settle: string, sale: string, gracePeriod: J, over: J = {}) => redevForm(sale, { ...APT, ...simultaneous(settle), ...over }, 1, { gracePeriod });

describe("SR1225-33 (추가 결정 12) 경과조치로 유예된 신축주택 × 유예 기간 밖 청산금 — 동시신고 차단", () => {
  it.each([
    ["다목", "2026-06-01", GRACE],
    ["나목", "2026-05-10", PERMIT],
  ])("F2-33-1: %s 경과조치 · 청산금 %s · 신축 2026-07-01 → ⑧ 1건 · route 400", async (_l, settle, gracePeriod) => {
    const o = await runRedevForm(form(settle, "2026-07-01", gracePeriod));
    expect(o.issues.filter((m) => m.includes(BLOCK))).toHaveLength(1);
    expect(o.status).toBe(400);
    expect(JSON.stringify(o.json)).toContain(BLOCK);
  });
  it("F2-33-2: 청산금 양도일이 유예 기간 안(2026-05-09) → 막지 않는다", async () => {
    const o = await runRedevForm(form("2026-05-09", "2026-07-01", GRACE));
    expect(o.issues).toEqual([]);
    expect(o.status, JSON.stringify(o.json).slice(0, 300)).toBe(200);
    expect(o.result.isSurchargeSuspended).toBe(true);
  });
  it("F2-33-3: 「청산금분을 빼고 신축주택분만 계산」이면 막지 않는다", async () => {
    const o = await runRedevForm(form("2026-06-01", "2026-07-01", GRACE, { redevSettlementSeparate: "yes" }));
    expect(o.issues).toEqual([]);
    expect(o.status).toBe(200);
  });
});
