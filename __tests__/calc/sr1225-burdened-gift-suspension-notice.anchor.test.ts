/**
 * SR1225-91 — 부담부증여 × 다주택 중과 한시 유예 근거 고지.
 *
 * 수정 전 관측(route 경유 · 시드 세율): 재개발 완공 APT를 부담부증여하면 유예가 적용돼도 고지가 없었다(일반 주택에는 있다). 일반 주택의 고지는
 * 목이 신설된 2026.2.27. 전 양도에도 「가목」을 적었고, 다목 경과조치로 유예된 2026-07-20 증여에도 「가목 … 2026년 5월 9일까지」로 적었다.
 * 근거: 소득세법 시행령 §167의10①12의2 · §167의3①12의2 · §167의11①12호 · §167의4③6의2.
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

import { RH_ANSWERED_NO } from "./_helpers/phrp-154-10-answer";
import { APT, LAND, SUCC, redevForm, runRedevForm, type J } from "./_helpers/sr1225-redev-route";

/** 시가 15억 · 취득 4억 · 채무 6억 부담부증여 */
const BG: J = {
  transferType: "burdened_gift",
  bgDonorRelation: "lineal_descendant",
  bgValuationMode: "sangjeungbeop_market",
  bgMarketValueAtTransfer: "1500000000",
  bgAcquisitionMethod: "actual",
  bgActualAcquisitionTotal: "400000000",
  bgLendingDepositTotal: "0",
  bgMortgageDebtAmount: "600000000",
  rentalHousingException: RH_ANSWERED_NO,
};
const SUCC_BG: J = { ...BG, ...SUCC, redevCompletionDate: "2020-03-01", bgActualAcquisitionTotal: "600000000" };
const RIGHT = { id: "r1", type: "presale_right", acquisitionDate: "2022-06-01", region: "capital", regionCode: "1168010600" };

const run = async (date: string, asset: J, n = 1, top: J = {}) => {
  const o = await runRedevForm(redevForm(date, asset, n, top));
  expect(o.status, JSON.stringify(o.json).slice(0, 400)).toBe(200);
  const notices = o.warnings.filter((w) => w.includes("한시 배제를 적용했습니다"));
  return { tax: o.result.calculatedTax as number, suspended: o.result.isSurchargeSuspended as boolean, notices };
};

describe("SR1225-91 부담부증여 한시 유예 고지", () => {
  it.each([
    ["주택 출자", { ...APT, ...BG }, 86_574_000],
    ["토지 출자", { ...LAND, ...BG, redevCompletionDate: "2020-03-01" }, 86_574_000],
    ["승계조합원", SUCC_BG, 99_780_000],
  ] as [string, J, number][])("F1-91: 완공 APT(%s) 2026-03-02 — 세액은 그대로, 고지가 한 번 나온다", async (_n, asset, tax) => {
    const o = await run("2026-03-02", asset);
    expect(o.tax).toBe(tax);
    expect(o.suspended).toBe(true);
    expect(o.notices).toHaveLength(1);
    expect(o.notices[0]).toContain("소득세법 시행령 §167의10①12의2 가목");
  });

  it("F1-91-1 대조: 유예가 없는 완공 APT 부담부증여(2026-07-20)와 유예 중 매매(2026-03-02)에는 없다", async () => {
    expect((await run("2026-07-20", { ...APT, ...BG })).notices).toEqual([]);
    expect((await run("2026-03-02", APT)).notices).toEqual([]);
  });

  it("F1-91-2가: 목 신설(2026-02-27) 전 양도면 호만 적는다 — 일반 주택 · 완공 APT", async () => {
    for (const asset of [BG, { ...APT, ...BG }]) {
      const o = await run("2025-06-02", asset);
      expect(o.suspended).toBe(true);
      expect(o.notices).toHaveLength(1);
      expect(o.notices[0]).toContain("소득세법 시행령 §167의10①12의2에 따라");
      expect(o.notices[0]).not.toContain("가목");
    }
  });

  it("F1-91-2나: 다목으로 유예된 2026-07-20 증여 — 가목 · 「2026년 5월 9일까지 양도」 문장이 아니다", async () => {
    const o = await run(
      "2026-07-20",
      { ...BG, acquisitionDate: "2014-01-01", bgMarketValueAtTransfer: "1000000000", bgActualAcquisitionTotal: "500000000", bgMortgageDebtAmount: "400000000", standardPriceAtTransfer: "700000000" },
      1,
      { contractTotalPrice: "1000000000", gracePeriod: { contractDate: "2026-04-20", isLandPermitTarget: false, depositReceiptConfirmed: true } },
    );
    expect(o.tax).toBe(36_885_000);
    expect(o.suspended).toBe(true);
    expect(o.notices).toHaveLength(1);
    expect(o.notices[0]).toContain("소득세법 시행령 §167의10①12의2 다목");
    expect(o.notices[0]).not.toContain("가목");
    expect(o.notices[0]).not.toContain("5월 9일까지 양도");
  });

  it("F1-91-3: 권리를 센 세대는 §167의11①12호, 3주택은 §167의3①12의2", async () => {
    const withRight = await run("2026-03-02", BG, 0, { presaleRights: [RIGHT], householdNoPresaleRightsConfirmed: false, householdNoOtherHousesConfirmed: true });
    expect(withRight.notices[0]).toContain("소득세법 시행령 §167의11①12호 가목");
    expect((await run("2026-03-02", { ...APT, ...BG }, 2)).notices[0]).toContain("소득세법 시행령 §167의3①12의2 가목");
  });
});
