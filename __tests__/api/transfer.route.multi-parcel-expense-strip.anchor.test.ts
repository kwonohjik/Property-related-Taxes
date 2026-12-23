/**
 * anchor — 다필지 필지별 자본적지출·양도비(⑫ 침묵 strip)와 계산 후 사이드바 필요경비(개산공제 누락).
 * 계획서: docs/00-pm/parcel-expense-strip.plan.md
 *
 * | # | 사안 | 주장 |
 * |---|---|---|
 * | PX-1 | 매매 · 필지 2(실가)에 자본적지출 1천만·양도비 5백만 | ⑫가 두 칸을 통과시켜 엔진 필지 필요경비 15,000,000 · 양도차익 307,000,000 · 세액 77,104,400(종전 322,000,000 · 81,892,400) |
 * | PX-2 | 환산 필지 · 자본적지출 3억 > 환산+개산공제 | §97②2호 단서 swap 발동(종전엔 칸이 strip돼 발동 불가) |
 * | PX-3 | ⑥ 계산 후 사이드바 | 필요경비 = Σ(필지 expenses + 개산공제) = 엔진 필요경비(종전 개산공제 누락 0) |
 * | PX-4 | ⑥ 계산 전 · 실가 필지만 | 사이드바 필요경비 = 계산 후와 같음 |
 * 세율 mock.
 */
import { describe, expect, it, vi } from "vitest";

vi.mock("@/lib/db/tax-rates", async (importOriginal) => {
  const actual = await importOriginal<typeof import("@/lib/db/tax-rates")>();
  return { ...actual, preloadTaxRates: vi.fn() };
});
vi.mock("@/lib/api/rate-limit", () => ({
  checkRateLimit: vi.fn().mockReturnValue({ allowed: true, limit: 30, remaining: 29, resetAt: Date.now() + 60_000 }),
  getClientIp: vi.fn().mockReturnValue("127.0.0.1"),
  shouldBypassRateLimit: vi.fn().mockReturnValue(true),
}));

import { preloadTaxRates } from "@/lib/db/tax-rates";
import { makeMockRates } from "../tax-engine/_helpers/mock-rates";
import { captureBody } from "../calc/_helpers/redev-one-house-route";
import { postTransfer } from "../calc/_helpers/redev-one-house-route";
import { makeDefaultAsset } from "@/lib/stores/calc-wizard-asset-factory";
import { createDefaultTransferFormData, type TransferFormData } from "@/lib/stores/calc-wizard-store";
import type { AssetForm } from "@/lib/stores/calc-wizard-asset";
import { rosterForDeclaredCount } from "@/__tests__/calc/_helpers/roster-for-declared-count";

vi.mocked(preloadTaxRates).mockResolvedValue(makeMockRates() as never);

/** route body·응답 탐색용 느슨한 타입(기존 anchor와 같은 관례) */
type Loose = Record<string, any>; // eslint-disable-line @typescript-eslint/no-explicit-any

const HH = {
  transferDate: "2023-02-16", filingDate: "2023-04-30", totalTransferExpense: "0", householdHousingCount: "0", isOneHousehold: false,
  householdNoOtherHousesConfirmed: true, householdNoPresaleRightsConfirmed: true,
};
const H: Loose = {
  addressJibun: "제주특별자치도 강남구 테스트동 1-1", assetKind: "housing", acquisitionCause: "inheritance", acquisitionDate: "2015-01-01",
  decedentAcquisitionDate: "2005-01-01", actualSalePrice: "500,000,000", publishedValueAtInheritance: "300,000,000",
  inheritanceValuationMethod: "supplementary", standardPriceAtTransfer: "400,000,000", fixedAcquisitionPrice: "",
};
const L: Loose = { ...H, assetKind: "land", acquisitionArea: "100", transferArea: "100" };
const PARCEL: Loose = {
  ...L, parcelMode: true,
  parcels: [{
    id: "p1", acquisitionDate: "2015-01-01", acquisitionMethod: "actual", acquisitionPrice: "300,000,000", acquisitionArea: "100", transferArea: "100",
    standardPricePerSqmAtAcq: "1000000", standardPricePerSqmAtTransfer: "2000000", expenses: "0", capitalExpenditure: "0", transferExpense: "0",
    useDayAfterReplotting: false, replottingConfirmDate: "", useExchangeLandReduction: false, entitlementArea: "", allocatedArea: "", priorLandArea: "",
    compensationPerSqm: "", compensationBasisStdPrice: "",
  }],
};

import { computeTransferPerAssetSummary } from "@/lib/stores/transfer-per-asset-summary";

function form(a: Loose): TransferFormData {
  return rosterForDeclaredCount(Object.assign(createDefaultTransferFormData(), { ...HH, contractTotalPrice: "500000000", assets: [{ ...makeDefaultAsset(1), ...a }] as AssetForm[] })) as TransferFormData;
}

const P1 = {
  ...PARCEL.parcels[0], acquisitionDate: "2015-01-01", acquisitionMethod: "estimated", acquisitionPrice: "", standardPricePerSqmAtAcq: "1000000",
};
const P2 = { ...P1, id: "p2", acquisitionMethod: "actual", acquisitionPrice: "50,000,000", standardPricePerSqmAtAcq: "", capitalExpenditure: "10,000,000", transferExpense: "5,000,000" };
const BUY = (parcels: Loose[]): Loose => ({ ...PARCEL, acquisitionCause: "purchase", acquisitionDate: "2015-01-01", decedentAcquisitionDate: "", parcels });

async function runPx(a: Loose) {
  const f = form(a);
  const body = (await captureBody(f)) as Loose;
  const r = await postTransfer(body);
  const d = r.json?.data as Loose;
  const res = d?.result as Loose;
  return {
    f, d, status: r.status,
    parcels: ((res?.parcelDetails ?? []) as Loose[]).map((p) => [p.expenses, p.estimatedDeduction, p.swapApplied ?? false]),
    gain: res?.transferGain as number, tax: (d?.aggregated?.determinedTax ?? res?.calculatedTax) as number,
  };
}

describe("PX 다필지 필지 필요경비", () => {
  it("PX-1 실가 필지의 자본적지출·양도비가 엔진에 닿는다", async () => {
    const r = await runPx(BUY([P1, P2]));
    expect([r.status, r.parcels, r.gain, r.tax]).toEqual([200, [[0, 3_000_000, false], [15_000_000, 0, false]], 307_000_000, 77_104_400]);
  });
  it("PX-2 환산 필지 · 자본적지출이 크면 §97②2호 단서 swap", async () => {
    const r = await runPx(BUY([{ ...P1, capitalExpenditure: "300,000,000" }, P2]));
    expect([r.status, r.parcels[0]]).toEqual([200, [300_000_000, 0, true]]);
  });
  it("PX-3·4 ⑥ 사이드바 — 계산 후 = 엔진 필요경비(개산공제 포함) · 실가만이면 계산 전도 같다", async () => {
    const a = await runPx(BUY([P1, P2]));
    expect(computeTransferPerAssetSummary(a.f, a.d as never).rows[0].expense).toBe(18_000_000);
    const b = await runPx(BUY([{ ...P2, id: "p1" }, P2]));
    const pre = computeTransferPerAssetSummary(b.f, null).rows[0];
    const post = computeTransferPerAssetSummary(b.f, b.d as never).rows[0];
    expect([pre.expense, pre.expensePending, post.expense]).toEqual([30_000_000, false, 30_000_000]);
  });
});
