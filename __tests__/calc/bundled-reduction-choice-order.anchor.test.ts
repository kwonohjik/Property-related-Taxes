/**
 * anchor: 함께 양도 — 세액이 같은 감면 선택(조특법 §127⑦)의 **귀속**이 자산 입력 순서를 타지 않는다.
 * 계획서: docs/02-design/features/transfer-multi-order-invariance.plan.md
 * 화면 ④ → route(⑫⑭) → 엔진. 2026-12-30 양도 · 2015-01-01 취득 공익수용 토지(자경 감면과 겹침 2건 + 수용 감면만 1건).
 */
import { POST } from "@/app/api/calc/transfer/route";
import { buildTransferTaxRequestBody } from "@/lib/calc/transfer-tax-api";
import { makeDefaultAsset } from "@/lib/stores/calc-wizard-asset-factory";
import { createDefaultTransferFormData, type TransferFormData } from "@/lib/stores/calc-wizard-store";
import { NextRequest } from "next/server";
import { describe, expect, it, vi } from "vitest";

vi.mock("@/lib/db/tax-rates", async (importOriginal) => {
  const actual = await importOriginal<typeof import("@/lib/db/tax-rates")>();
  return { ...actual, preloadTaxRates: vi.fn(async (_t: unknown, d: Date) => actual.loadFallbackTransferRates(d)) };
});
vi.mock("@/lib/api/rate-limit", () => ({
  checkRateLimit: vi.fn(() => ({ allowed: true, limit: 999, remaining: 999, resetAt: 0 })),
  getClientIp: () => "127.0.0.1",
  shouldBypassRateLimit: () => true,
}));

/* eslint-disable @typescript-eslint/no-explicit-any */
type J = any;

const LAND = { assetKind: "land", landNature: "standalone", acquisitionCause: "purchase", acquisitionArea: "300", transferArea: "300", areaScenario: "same", addressJibun: "강원 원주시 3-7", regionCode: "5113010100" };
const expro = (sale: number, acq: number, overlap: boolean): J => ({
  ...LAND, acquisitionDate: "2015-01-01", actualSalePrice: String(sale), fixedAcquisitionPrice: String(acq),
  transferCause: "public_expropriation", expropriationNoticeDate: "2025-01-02",
  reductions: [
    { type: "public_expropriation", expropriationCash: String(sale), expropriationBond: "0", expropriationBondHoldingYears: "none", expropriationApprovalDate: "2025-01-02", expropriationSelfCultivated: true },
    ...(overlap ? [{ type: "self_farming", farmingYears: "10" }] : []),
  ],
});

async function together(assets: J[]) {
  const form = {
    ...createDefaultTransferFormData(), transferDate: "2026-12-30", filingDate: "2027-02-28",
    isOneHousehold: false, householdHousingCount: "0", bundledSaleMode: "actual", assetSplitMode: "companion", totalTransferExpense: "0",
    householdNoOtherHousesConfirmed: true, householdNoPresaleRightsConfirmed: true,
    contractTotalPrice: String(assets.reduce((s, a) => s + Number(a.actualSalePrice), 0)),
    assets: assets.map((a, i) => ({ ...makeDefaultAsset(i + 1), ...a })),
  } as unknown as TransferFormData;
  const res = await POST(new NextRequest("http://localhost/api/calc/transfer", {
    method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(buildTransferTaxRequestBody(form)),
  }));
  const json: J = await res.json();
  expect(res.status, JSON.stringify(json).slice(0, 500)).toBe(200);
  return json.data.aggregated as J;
}

describe("함께 양도 — 감면 선택 동률의 귀속", () => {
  it("3건 — 여섯 입력 순서 모두 9억은 자경, 8억은 수용(종전에는 순서마다 달랐다)", async () => {
    const a = expro(900_000_000, 150_000_000, true);
    const b = expro(800_000_000, 150_000_000, true);
    const c = expro(12_000_000_000, 500_000_000, false);
    for (const assets of [[a, b, c], [a, c, b], [b, a, c], [b, c, a], [c, a, b], [c, b, a]]) {
      const r = await together(assets);
      const byPrice = Object.fromEntries(r.properties.map((p: J) => [p.transferPrice, p.reductionType]));
      expect([r.totalTax, byPrice[900_000_000], byPrice[800_000_000]]).toEqual([4_576_918_500, "self_farming", "public_expropriation"]);
    }
  });

  it("취득일만 다른 두 자산 — 어느 쪽이 주 자산이어도 귀속이 같다", async () => {
    const a = expro(900_000_000, 150_000_000, true);
    const b = { ...expro(900_000_000, 150_000_000, true), acquisitionDate: "2012-01-01", acquisitionArea: "301", transferArea: "301" };
    const c = expro(12_000_000_000, 500_000_000, false);
    const seen = [];
    for (const [assets, dates] of [[[a, b, c], ["2015", "2012"]], [[b, a, c], ["2012", "2015"]]] as const) {
      const r = await together([...assets]);
      const byDate = Object.fromEntries(r.properties.slice(0, 2).map((p: J, i: number) => [dates[i], p.reductionType]));
      seen.push([r.totalTax, byDate["2015"], byDate["2012"]]);
    }
    expect(seen[1]).toEqual(seen[0]);
  });

  it("한쪽에만 있는 칸(자본적 지출)만 다른 두 자산 — 어느 쪽이 주 자산이어도 귀속이 같다", async () => {
    const a = expro(900_000_000, 150_000_000, true);
    const b = { ...expro(900_000_000, 150_000_000, true), capitalExpenditure: "10000000" };
    const c = expro(12_000_000_000, 500_000_000, false);
    const seen = [];
    for (const [assets, spent] of [[[a, b, c], ["none", "spent"]], [[b, a, c], ["spent", "none"]]] as const) {
      const r = await together([...assets]);
      const bySpent = Object.fromEntries(r.properties.slice(0, 2).map((p: J, i: number) => [spent[i], [p.reductionType, p.reductionAmount]]));
      seen.push([r.totalTax, bySpent.none, bySpent.spent]);
    }
    expect(seen[1]).toEqual(seen[0]);
  });
});
