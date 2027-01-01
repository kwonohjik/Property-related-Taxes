/**
 * 토지만 출자한 조합원의 청산금 수령 동시신고 × 이월과세 — 「적용하지 않는」 계산(§97의2②)이 채택되면 신축주택은 준공일부터 2년이 안 돼 중과이고,
 * 청산금(종전 토지의 양도)까지 같은 세율 · 장특 배제로 계산되던 결함. 매매는 ⑧ · ⑫가 막는데 이월과세는 증여자 취득일 쪽만 보고 지나갔다.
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

import { CARRYOVER_DEFAULTS } from "@/lib/stores/calc-wizard-asset-carryover";
import { LAND, redevForm, runRedevForm, simultaneous, withBundledLand, type J } from "./_helpers/sr1225-redev-route";

const BLOCK = "한 번에 계산할 수 없습니다";

const carryoverLand = (over: J = {}): J => ({
  ...LAND,
  ...simultaneous("2024-03-01", { redevApprovalDate: "2021-06-01", redevCompletionDate: "2022-06-01" }),
  acquisitionCause: "carryover_gift",
  acquisitionDate: "2021-01-01",
  redevActualAcquisitionPrice: "",
  carryover: {
    ...CARRYOVER_DEFAULTS,
    giftRegistryDate: "2021-01-01",
    donorAcquisitionDate: "2005-03-01",
    donorAcquisitionPrice: "750000000",
    giftTaxAmount: "0",
    giftDateValuation: "800000000",
    donorRelation: "lineal",
    donorSameHousehold: "no",
  },
  ...over,
});

describe("토지 출자 청산금 동시신고 × 이월과세", () => {
  const form = (n: number, over: J = {}) => redevForm("2024-03-01", carryoverLand(over), n);

  it("비적용 계산이 채택돼 신축주택에 중과가 걸리면 막는다 (route 400)", async () => {
    const o = await runRedevForm(form(1));
    expect(o.issues).toEqual([]);
    expect(o.status, JSON.stringify(o.json).slice(0, 600)).toBe(400);
    expect(JSON.stringify(o.json)).toContain(BLOCK);
  });

  it("함께 양도 카드가 있어도 같다", async () => {
    const o = await runRedevForm(withBundledLand(form(1), 1_500_000_000));
    expect(o.status, JSON.stringify(o.json).slice(0, 600)).toBe(400);
    expect(JSON.stringify(o.json)).toContain(BLOCK);
  });

  it("재개발 카드가 둘째 자산이어도 같다", async () => {
    const f = withBundledLand(form(1), 1_500_000_000);
    const o = await runRedevForm({ ...f, assets: [f.assets[1], f.assets[0]] });
    expect(o.status, JSON.stringify(o.json).slice(0, 600)).toBe(400);
    expect(JSON.stringify(o.json)).toContain(BLOCK);
  });

  it("「청산금분을 빼고 신축주택분만 계산」을 고르면 계산한다", async () => {
    const o = await runRedevForm(form(1, { redevSettlementSeparate: "yes", redevSettlementSaleDate: "2024-02-01" }));
    expect(o.status, JSON.stringify(o.json).slice(0, 600)).toBe(200);
  });

  it("같은 날 청산해도 「따로 계산」이 열린다", async () => {
    const o = await runRedevForm(form(1, { redevSettlementSeparate: "yes" }));
    expect(o.issues).toEqual([]);
    expect(o.status, JSON.stringify(o.json).slice(0, 600)).toBe(200);
  });

  it("준공일부터 2년이 지나 유예되면 막지 않는다", async () => {
    const o = await runRedevForm(form(1, { redevApprovalDate: "2021-02-01", redevCompletionDate: "2021-06-01" }));
    expect(o.status, JSON.stringify(o.json).slice(0, 600)).toBe(200);
    expect(o.result.isSurchargeSuspended).toBe(true);
  });

  it("1주택 세대는 막지 않는다", async () => {
    const o = await runRedevForm(form(0));
    expect(o.issues).toEqual([]);
    expect(o.status, JSON.stringify(o.json).slice(0, 600)).toBe(200);
    expect(o.result.carryoverTaxationDetail.adoptedScenario).toBe("B");
  });
});
