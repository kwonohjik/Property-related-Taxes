/**
 * anchor — 다필지 × 이월과세(증여) 차단(⑧·⑫). 계획서: docs/00-pm/parcel-carryover-gift.plan.md (Q-1 a)
 *
 * 종전: ⑧은 이월과세 분기가 다필지 검증보다 먼저 반환해 통과 · ⑫ 200 · 다필지 분기가 §97의2를 읽지 않아
 *       결정세액 80,190,000(다필지 아님) 대신 49,030,000(mock · 양도 5억 · 증여가액 3억 · 증여자 1억 · 증여세 2천만).
 *
 * | # | 사안 | 주장 |
 * |---|---|---|
 * | PC-1 | ⑧ 이월과세 + 다필지 | 차단(문구) · 다필지 끄면 통과 · 증여 + 다필지는 이 문구 없음 |
 * | PC-2 | ⑫ API 직접 이월과세 + parcels | 400(같은 문구) · 함께 양도 주 자산도 400 |
 * | PC-3 | 다필지 끄면 종전 계산 그대로 | 결정세액 80,190,000(이월과세 A) |
 * | PC-5 | 과차단 방지(리뷰 LOW-1·2) — 다필지 ON·필지 0개 / 함께 양도 둘째 자산의 저장된 다필지 | 이 문구 없음(④가 필지를 싣지 않아 이월과세 정상) |
 */
import { describe, it, expect, vi } from "vitest";
import { NextRequest } from "next/server";
import { makeMockRates } from "../tax-engine/_helpers/mock-rates";
vi.mock("@/lib/db/tax-rates", async (o) => ({ ...(await o<typeof import("@/lib/db/tax-rates")>()), preloadTaxRates: vi.fn() }));
vi.mock("@/lib/api/rate-limit", () => ({
  checkRateLimit: vi.fn().mockReturnValue({ allowed: true, limit: 30, remaining: 29, resetAt: Date.now() + 60_000 }),
  getClientIp: vi.fn().mockReturnValue("127.0.0.1"), shouldBypassRateLimit: vi.fn().mockReturnValue(true),
}));
import { POST } from "@/app/api/calc/transfer/route";
import { preloadTaxRates } from "@/lib/db/tax-rates";
import { callTransferTaxAPI } from "@/lib/calc/transfer-tax-api";
import { collectStepIssues } from "@/lib/calc/transfer-tax-validate";
import { createDefaultTransferFormData } from "@/lib/stores/calc-wizard-store";
import { makeDefaultAsset } from "@/lib/stores/calc-wizard-asset-factory";
import type { AssetForm, TransferFormData } from "@/lib/stores/calc-wizard-store";
import { PARCEL_CARRYOVER_UNSUPPORTED_MESSAGE } from "@/lib/calc/parcel-carryover-scope";
import { CARRYOVER_DEFAULTS } from "@/lib/stores/calc-wizard-asset-carryover";
vi.mocked(preloadTaxRates).mockResolvedValue(makeMockRates() as never);
// eslint-disable-next-line @typescript-eslint/no-explicit-any
type B = Record<string, any>;
const CO = (o: B = {}) => ({ ...CARRYOVER_DEFAULTS, giftRegistryDate: "2021-06-01", donorAcquisitionDate: "2005-01-01", donorAcquisitionPrice: "100000000",
  useEstimatedAcquisition: false, giftTaxAmount: "20000000", donorCapitalExpenditure: "0", giftDateValuation: "300000000", donorRelation: "spouse", ...o });
const LAND = { assetKind: "land", landNature: "standalone", acquisitionArea: "100", transferArea: "100", addressJibun: "서울 강남구 테스트동 1",
  acquisitionCause: "carryover_gift", transferType: "regular", acquisitionDate: "2021-06-01", actualSalePrice: "500,000,000", fixedSalePrice: "500,000,000", standardPriceAtTransfer: "500000000", carryover: CO() } as Partial<AssetForm>;
const PARCEL = (o: B = {}) => ({ id: "p1", acquisitionDate: "2021-06-01", acquisitionMethod: "actual", acquisitionPrice: "300000000", acquisitionArea: "100", transferArea: "100",
  standardPricePerSqmAtAcq: "", standardPricePerSqmAtTransfer: "", expenses: "0", capitalExpenditure: "0", transferExpense: "0",
  useDayAfterReplotting: false, replottingConfirmDate: "", useExchangeLandReduction: false, entitlementArea: "", allocatedArea: "", priorLandArea: "",
  compensationPerSqm: "", compensationBasisStdPrice: "", areaScenario: "same", ...o });
const OTHER = { assetKind: "land", landNature: "standalone", acquisitionArea: "100", transferArea: "100", addressJibun: "서울 강남구 테스트동 9-9", acquisitionCause: "purchase", transferType: "regular",
  acquisitionDate: "2015-06-01", actualSalePrice: "500,000,000", fixedSalePrice: "500,000,000", fixedAcquisitionPrice: "300,000,000", standardPriceAtTransfer: "500000000" } as Partial<AssetForm>;
function form(primary: Partial<AssetForm>, withOther = false, total = "0"): TransferFormData {
  const f = createDefaultTransferFormData();
  Object.assign(f, { transferDate: "2026-02-16", filingDate: "2026-04-30", contractTotalPrice: withOther ? "1000000000" : "500000000", totalTransferExpense: total, householdHousingCount: "0", isOneHousehold: false,
    householdNoOtherHousesConfirmed: true, householdNoPresaleRightsConfirmed: true });
  f.assets = [{ ...makeDefaultAsset(1), ...LAND, ...primary }, ...(withOther ? [{ ...makeDefaultAsset(2), ...OTHER }] : [])] as AssetForm[];
  return f;
}
const issuesOf = (f: TransferFormData) => [0, 1, 2, 3].flatMap((s) => collectStepIssues(s, f)).map((i) => (typeof i === "string" ? i : (i as B).message ?? ""));
async function bodyOf(f: TransferFormData): Promise<B> {
  let body: B = {};
  vi.stubGlobal("fetch", vi.fn(async (_u: string, init?: RequestInit) => { body = JSON.parse(String(init?.body)); return { ok: true, json: async () => ({ data: { mode: "single", result: {} } }) } as unknown as Response; }));
  try { await callTransferTaxAPI(f); } finally { vi.unstubAllGlobals(); }
  return body;
}
async function post(body: B) {
  const res = await POST(new NextRequest("http://localhost/api/calc/transfer", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(body) }));
  return { status: res.status, json: (await res.json()) as B };
}
const PM = { parcelMode: true, parcels: [PARCEL()] } as never;

describe("PC 다필지 × 이월과세(증여) 차단", () => {
  it("PC-1 ⑧ — 이월과세 + 다필지 차단 · 다필지 끄면 통과 · 증여 + 다필지는 이 문구 없음", () => {
    expect(issuesOf(form(PM)).some((m) => m.includes(PARCEL_CARRYOVER_UNSUPPORTED_MESSAGE))).toBe(true);
    expect(issuesOf(form(PM, true, "10,000,000")).some((m) => m.includes(PARCEL_CARRYOVER_UNSUPPORTED_MESSAGE))).toBe(true);
    expect(issuesOf(form({}))).toEqual([]);
    const gift = form({ ...(PM as object), acquisitionCause: "gift", carryover: undefined } as never);
    expect(issuesOf(gift).some((m) => m.includes(PARCEL_CARRYOVER_UNSUPPORTED_MESSAGE))).toBe(false);
  });
  it("PC-2 ⑫ — API 직접 이월과세 + parcels → 400 (단건 · 함께 양도 주 자산)", async () => {
    for (const withOther of [false, true]) {
      const base = await bodyOf(form({}, withOther));
      expect(base.carryoverTaxation).toBeDefined();
      const r = await post({ ...base, parcels: [{ id: "p1", acquisitionDate: "2021-06-01", acquisitionMethod: "actual", acquisitionPrice: 300_000_000, acquisitionArea: 100, transferArea: 100 }] });
      expect(r.status).toBe(400);
      expect(JSON.stringify(r.json)).toContain(PARCEL_CARRYOVER_UNSUPPORTED_MESSAGE);
    }
  });
  it("PC-5 과차단 방지 — 필지 0개는 막지 않는다 · 함께 양도 둘째 자산은 첫 자산과 같게 막는다(둘째 자산도 다필지를 쓰게 되어 반전)", () => {
    expect(issuesOf(form({ parcelMode: true, parcels: [] } as never)).some((m) => m.includes(PARCEL_CARRYOVER_UNSUPPORTED_MESSAGE))).toBe(false);
    const f = form({ acquisitionCause: "purchase", fixedAcquisitionPrice: "100,000,000", carryover: undefined } as never, true);
    f.assets = [f.assets[1], { ...f.assets[0], acquisitionCause: "carryover_gift", carryover: CO(), parcelMode: true, parcels: [PARCEL()] } as AssetForm];
    expect(issuesOf(f).some((m) => m.includes(PARCEL_CARRYOVER_UNSUPPORTED_MESSAGE))).toBe(true);
  });
  it("PC-3 다필지 끄면 이월과세 A 그대로 — 결정세액 80,190,000", async () => {
    const r = await post(await bodyOf(form({})));
    expect(r.status).toBe(200);
    expect([r.json.data.result.transferGain, r.json.data.result.determinedTax]).toEqual([380_000_000, 80_190_000]);
  });
});
