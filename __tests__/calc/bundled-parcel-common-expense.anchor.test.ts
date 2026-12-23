/**
 * anchor — 함께 양도 × 다필지 주 자산: 총 양도비 몫(F-1 · 세액) · 집계 echo(F-2 · 표시).
 * 계획서: docs/00-pm/parcel-bundled-common-expense.plan.md (Q-1 a · Q-2 a)
 *
 * | # | 사안 | 주장 |
 * |---|---|---|
 * | BX-1 | 다필지 주 자산 + 함께 양도 · 총 양도비 1천만 | 주 자산 몫 5백만이 필지에 들어가 다필지 아님(A)과 같다 — 양도차익 395,000,000 · 세액 158,700,000(종전 400,000,000 · 160,260,000) |
 * | BX-2 | 필지 2개(양도가 3:2) · 몫 5백만 · 필지 1 자체 양도비 1백만 | 3,000,000 + 1,000,000 · 2,000,000 · Σ몫 = 5,000,000 |
 * | BX-3 | 환산 필지 + 몫 | §97②2호 단서 비교에 포함(몫이 자본적지출과 합쳐 환산+개산공제를 넘으면 swap) |
 * | BX-4 | 몫 0(다필지 단건) · 몫 + legacy 직접 필요경비 | 무변경 · 몫 echo 없음 · legacy 700,000을 잃지 않고 몫과 합산 |
 * | BX-5 | 집계 echo · 사이드바 | 다필지 주 자산 취득가 100,000,000 · 필요경비 5,000,000(종전 0 · 100,000,000) |
 * 세율 mock.
 */
import { beforeEach, describe, expect, it, vi } from "vitest";
import { NextRequest } from "next/server";

vi.mock("@/lib/db/tax-rates", async (importOriginal) => ({ ...(await importOriginal<typeof import("@/lib/db/tax-rates")>()), preloadTaxRates: vi.fn() }));
vi.mock("@/lib/api/rate-limit", () => ({
  checkRateLimit: vi.fn().mockReturnValue({ allowed: true, limit: 30, remaining: 29, resetAt: Date.now() + 60_000 }),
  getClientIp: vi.fn().mockReturnValue("127.0.0.1"),
  shouldBypassRateLimit: vi.fn().mockReturnValue(true),
}));

import { preloadTaxRates } from "@/lib/db/tax-rates";
import { makeMockRates } from "../tax-engine/_helpers/mock-rates";
import { POST } from "@/app/api/calc/transfer/route";
import { callTransferTaxAPI } from "@/lib/calc/transfer-tax-api";
import { validateStepDetailed } from "@/lib/calc/transfer-tax-validate";
import { makeDefaultAsset } from "@/lib/stores/calc-wizard-asset-factory";
import { createDefaultTransferFormData, type TransferFormData } from "@/lib/stores/calc-wizard-store";
import type { AssetForm } from "@/lib/stores/calc-wizard-asset";
import { computeTransferPerAssetSummary } from "@/lib/stores/transfer-per-asset-summary";
import { rosterForDeclaredCount } from "@/__tests__/calc/_helpers/roster-for-declared-count";

beforeEach(() => { vi.mocked(preloadTaxRates).mockResolvedValue(makeMockRates() as never); });

type A = Record<string, unknown>;
// eslint-disable-next-line @typescript-eslint/no-explicit-any
type Body = Record<string, any>;
const mk = (assets: A[]) =>
  rosterForDeclaredCount(Object.assign(createDefaultTransferFormData(), {
    transferDate: "2026-02-16", filingDate: "2026-04-30", totalTransferExpense: "0", householdHousingCount: "0", isOneHousehold: false, contractTotalPrice: "1000000000",
    householdNoOtherHousesConfirmed: true, householdNoPresaleRightsConfirmed: true,
    assets: assets.map((a, i) => ({ ...makeDefaultAsset(i + 1), ...a }) as AssetForm),
  })) as TransferFormData;

async function run(f: TransferFormData) {
  const issue = [0, 1, 2, 3].map((st) => validateStepDetailed(st, f)).find(Boolean) ?? null;
  expect(issue, JSON.stringify(issue)).toBeNull();
  let body: Body = {};
  vi.stubGlobal("fetch", vi.fn(async (_u: string, init?: RequestInit) => {
    body = JSON.parse(String(init?.body));
    return { ok: true, json: async () => ({ mode: "bundled", result: {} }) } as unknown as Response;
  }));
  try { await callTransferTaxAPI(f); } finally { vi.unstubAllGlobals(); }
  const res = await POST(new NextRequest("http://localhost/api/calc/transfer", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(body) }));
  const json = (await res.json()) as { data?: Body; error?: Body };
  expect(res.status, JSON.stringify(json.error)).toBe(200);
  return json.data as Body;
}

const LAND = (o: A = {}): A => ({
  addressJibun: "서울 강남구 테스트동 5-1", assetKind: "land", landNature: "standalone", acquisitionCause: "purchase", transferType: "regular", acquisitionDate: "2000-06-01",
  actualSalePrice: "500,000,000", fixedSalePrice: "500,000,000", fixedAcquisitionPrice: "100,000,000", acquisitionArea: "100", transferArea: "100", standardPriceAtTransfer: "500000000", ...o,
});
import { calculateMultiParcelTransfer } from "@/lib/tax-engine/multi-parcel-transfer";

const PARCEL = {
  id: "p1", acquisitionDate: "2015-01-01", acquisitionMethod: "actual", acquisitionPrice: "100000000", acquisitionArea: "100", transferArea: "100",
  standardPricePerSqmAtAcq: "", standardPricePerSqmAtTransfer: "", expenses: "0", capitalExpenditure: "0", transferExpense: "0",
  useDayAfterReplotting: false, replottingConfirmDate: "", useExchangeLandReduction: false, entitlementArea: "", allocatedArea: "", priorLandArea: "",
  compensationPerSqm: "", compensationBasisStdPrice: "", areaScenario: "same",
};
const OTHER = LAND({ addressJibun: "서울 강남구 테스트동 9-9", acquisitionDate: "2015-06-01", fixedAcquisitionPrice: "300,000,000" });
const withTotal = (f: TransferFormData, total: string) => Object.assign(f, { totalTransferExpense: total });
const d = (s: string) => new Date(`${s}T00:00:00.000Z`);
const mp = (common: number, parcels: Record<string, unknown>[]) =>
  calculateMultiParcelTransfer({ totalTransferPrice: 500_000_000, transferDate: d("2026-02-16"), propertyType: "land", commonTransferExpense: common, parcels: parcels as never })
    .parcelResults.map((p) => ({ exp: p.expenses, ded: p.estimatedDeduction, swap: p.swapApplied ?? false, share: p.commonTransferExpenseShare }));
const P = (o: Record<string, unknown> = {}) => ({ id: "a", acquisitionDate: d("2015-01-01"), acquisitionMethod: "actual", acquisitionPrice: 100_000_000, acquisitionArea: 60, transferArea: 60, ...o });

describe("BX 함께 양도 × 다필지 주 자산 — 총 양도비", () => {
  it("BX-1·5 몫이 필지에 들어가 다필지 아님과 같다 · echo·사이드바도 필지 합", async () => {
    const plain = await run(withTotal(mk([LAND({ acquisitionDate: "2015-01-01" }), OTHER]), "10,000,000"));
    const f = withTotal(mk([LAND({ acquisitionDate: "2015-01-01", parcelMode: true, parcels: [PARCEL] }), OTHER]), "10,000,000");
    const parcel = await run(f);
    const gains = (x: Body) => (x.aggregated.properties as Body[]).map((p) => p.transferGain);
    expect([gains(parcel), parcel.aggregated.determinedTax]).toEqual([[395_000_000, 195_000_000], 158_700_000]);
    expect([gains(plain), plain.aggregated.determinedTax]).toEqual([[395_000_000, 195_000_000], 158_700_000]);
    const echo = parcel.aggregated.properties[0] as Body;
    expect([echo.acquisitionPrice, echo.necessaryExpense]).toEqual([100_000_000, 5_000_000]);
    const side = computeTransferPerAssetSummary(f, parcel as never).rows[0];
    expect([side.acqPrice, side.expense]).toEqual([100_000_000, 5_000_000]);
  });
  it("BX-2 필지 2개(양도가 3:2) — 몫 3:2 · 필지 자체 양도비와 합산 · Σ = 자산 몫", () => {
    expect(mp(5_000_000, [P({ transferExpense: 1_000_000 }), P({ id: "b", acquisitionArea: 40, transferArea: 40 })])).toEqual([
      { exp: 4_000_000, ded: 0, swap: false, share: 3_000_000 },
      { exp: 2_000_000, ded: 0, swap: false, share: 2_000_000 },
    ]);
  });
  it("BX-3 환산 필지 — 몫이 §97②2호 단서 비교에 들어간다", () => {
    const est = P({ acquisitionMethod: "estimated", acquisitionPrice: undefined, standardPricePerSqmAtAcq: 10_000, standardPricePerSqmAtTransfer: 5_000_000, acquisitionArea: 100, transferArea: 100 });
    // 환산 = 5억 × 1,000,000 / 500,000,000 = 1,000,000 · 개산공제 30,000 — 자본적지출 0 + 몫 5,000,000 이 더 크다
    expect(mp(5_000_000, [est])).toEqual([{ exp: 5_000_000, ded: 0, swap: true, share: 5_000_000 }]);
    expect(mp(0, [est])).toEqual([{ exp: 0, ded: 30_000, swap: false, share: undefined }]);
  });
  it("BX-4 몫 0 — 무변경 · 몫이 있으면 legacy 직접 필요경비를 잃지 않는다", () => {
    expect(mp(0, [P({ expenses: 700_000 })])).toEqual([{ exp: 700_000, ded: 0, swap: false, share: undefined }]);
    expect(mp(5_000_000, [P({ expenses: 700_000 })])).toEqual([{ exp: 5_700_000, ded: 0, swap: false, share: 5_000_000 }]);
  });
});
