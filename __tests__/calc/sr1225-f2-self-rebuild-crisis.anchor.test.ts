/**
 * SR1225-144 — 자가 재건축(헐고 다시 지은) 주택의 위기 취득 특례를 완공일로 판정하던 결함(결정 Q-52: 종전주택 취득일로 판정 + 판결 확인 필요).
 *
 * 폼 → ⑧ → ④ → ⑫ → route → 엔진(시드 세율). 수정 전 관측(계획서 F §3.4 · probe 05):
 *  · F2-144-1 종전 2004-02-01 · 완공 2011-09-01 · 3주택 · 2026-08-19 — 산출 173,060,000(총 190,366,000)
 *  · F2-144-2 종전 2010-05-01 · 완공 2014-03-10 — 산출 322,310,000(총 354,541,000)
 * 한시 유예의 보유기간은 완공일 그대로다(영 §167의3①12의2 괄호는 정비사업조합 조합원이 받은 신축주택만 정한다).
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

import { redevForm, runRedevForm, type J } from "./_helpers/sr1225-redev-route";

const TD = "2026-08-19";
const SELF_REBUILD_NOTICE = "헐기 전 종전주택 취득일로 위기 취득 특례를 판정했습니다";
const rebuild = (completion: string, existing: string, kind = "self_rebuild"): J => ({
  actualSalePrice: "900000000",
  fixedAcquisitionPrice: "400000000",
  acquisitionDate: completion,
  sellingHouseRebuildKind: kind,
  sellingHouseExistingAcquisitionDate: existing,
});
const run = async (asset: J) => {
  const o = await runRedevForm(redevForm(TD, asset, 2, { contractTotalPrice: "900000000" }));
  expect(o.issues, o.issues.join(" / ")).toEqual([]);
  expect(o.status, JSON.stringify(o.json).slice(0, 300)).toBe(200);
  const ev: J = o.result.multiHouseSurchargeEvaluation ?? {};
  const warnings = [...new Set([...(o.warnings ?? []), ...((ev.warnings ?? []) as string[])])];
  return { ...o, ev, has: (s: string) => warnings.filter((w) => w.includes(s)).length };
};

describe("SR1225-144 자가 재건축 — 위기 취득 판정일 = 종전주택 취득일(결정 Q-52)", () => {
  it("F2-144-1: 종전 2004-02-01 · 완공 2011-09-01 — 창 밖이라 중과(산출 322,310,000) + 판결 확인 필요", async () => {
    const o = await run(rebuild("2011-09-01", "2004-02-01"));
    expect(o.result.calculatedTax).toBe(322_310_000);
    expect(o.result.totalTax).toBe(354_541_000);
    expect(o.has(SELF_REBUILD_NOTICE)).toBe(1);
    expect(o.has("2025구단52314")).toBe(1);
    // F2-V-01 — 「부동산거래관리과-366」은 같은 번호 문서가 둘(2010.3.10. · 2012.7.13.)이라 회신마다 일자를 함께 적는다.
    for (const cite of ["재산세제과-910(2011.10.26.)", "부동산거래관리과-0561(2011.7.5.)", "부동산거래관리과-366(2010.3.10.)"]) {
      expect(o.has(cite), cite).toBe(1);
    }
    expect(o.ev.crisisAcquisition).toMatchObject({ kind: "self_rebuild_house", date: "2004-02-01", rowAcquisitionDate: "2011-09-01", excluded: false });
  });
  it("F2-144-2: 종전 2010-05-01 · 완공 2014-03-10 — 창 안이라 기본세율(산출 173,060,000) + 판결 확인 필요", async () => {
    const o = await run(rebuild("2014-03-10", "2010-05-01"));
    expect(o.result.calculatedTax).toBe(173_060_000);
    expect(o.result.totalTax).toBe(190_366_000);
    expect(o.has(SELF_REBUILD_NOTICE)).toBe(1);
    expect(o.ev.crisisAcquisition).toMatchObject({ kind: "self_rebuild_house", date: "2010-05-01", excluded: true });
  });
  it("대조: 두 날이 모두 창 밖이면 결론이 같아 판결 고지를 내지 않는다", async () => {
    const o = await run(rebuild("2016-03-10", "2004-02-01"));
    expect(o.has(SELF_REBUILD_NOTICE)).toBe(0);
  });
  it("대조: 원조합원 블록(같은 날짜)은 그대로 — 종전 2004 · 완공 2011 중과(산출 322,310,000)", async () => {
    const o = await run(rebuild("2011-09-01", "2004-02-01", "original_member_house"));
    expect(o.result.calculatedTax).toBe(322_310_000);
    expect(o.has(SELF_REBUILD_NOTICE)).toBe(0);
  });
});
