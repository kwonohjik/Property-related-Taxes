/**
 * anchor — 다필지 × 부담부증여 차단(⑧·⑫). 계획서: docs/00-pm/companion-multi-parcel-support.plan.md (Q-2 a)
 *
 * 종전: ⑧ 오류 0 · ⑫ 200 · 필지 취득가액에 「소득세법 시행령」 §159①1호 채무비율(60%)이 빠져
 *       결정세액 141,540,000 대신 129,060,000(mock · 증여가액 10억 · 채무 6억 · 취득가 1억).
 *
 * | # | 사안 | 주장 |
 * |---|---|---|
 * | BP-1 | ⑧ 부담부증여 + 다필지 | 차단(문구·칸 transferType) · 부담부증여 칸이 비어 있어도 이 문구가 먼저 |
 * | BP-2 | ⑫ API 직접 부담부증여 + parcels | 400(같은 문구) · 함께 부담부증여 주 자산도 400 · `burdenedGiftInfo`만 실어도 400 |
 * | BP-3 | 안내한 우회 — 필지마다 자산으로 나눠 모두 부담부증여 | ⑧ 0 · 결정세액 141,540,000 = 한 자산 |
 * | BP-4 | 과차단 방지 — 필지 0개 · 토글 OFF · 일반 양도 다필지 · 둘째 자산의 저장된 다필지 | 이 문구 없음 |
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
import { PARCEL_BURDENED_GIFT_UNSUPPORTED_MESSAGE as MSG } from "@/lib/calc/parcel-burdened-gift-scope";
vi.mocked(preloadTaxRates).mockResolvedValue(makeMockRates() as never);
// eslint-disable-next-line @typescript-eslint/no-explicit-any
type B = Record<string, any>;

const bg = (n: number, area: string, value: string, debt: string, acq: string, o: B = {}) =>
  ({ ...makeDefaultAsset(n), assetKind: "land", landNature: "standalone", acquisitionArea: area, transferArea: area, addressJibun: `서울 강남구 테스트동 ${n}`,
    acquisitionCause: "purchase", acquisitionDate: "2015-01-01", standardPriceAtTransfer: value, transferType: "burdened_gift", bgValuationMode: "sangjeungbeop_market",
    bgMarketValueAtTransfer: value, bgMortgageDebtAmount: debt, bgLendingDepositTotal: "0", bgAcquisitionMethod: "actual", bgActualAcquisitionTotal: acq, bgActualAcquisitionLand: acq,
    bgDonorRelation: "lineal_descendant", ...o }) as unknown as AssetForm;
const whole = (o: B = {}) => bg(1, "100", "1000000000", "600000000", "100000000", o);
const split = () => [bg(1, "60", "600000000", "360000000", "60000000"), bg(2, "40", "400000000", "240000000", "40000000")];
const parcel = (id: string, area: string, price: string) => ({ id, acquisitionDate: "2015-01-01", acquisitionMethod: "actual", acquisitionPrice: price, acquisitionArea: area, transferArea: area,
  standardPricePerSqmAtAcq: "", standardPricePerSqmAtTransfer: "", expenses: "0", capitalExpenditure: "0", transferExpense: "0", useDayAfterReplotting: false, replottingConfirmDate: "",
  useExchangeLandReduction: false, entitlementArea: "", allocatedArea: "", priorLandArea: "", compensationPerSqm: "", compensationBasisStdPrice: "", areaScenario: "same" });
const PM = { parcelMode: true, parcels: [parcel("p1", "60", "60000000"), parcel("p2", "40", "40000000")] };
const API_PARCELS = [{ id: "p1", acquisitionDate: "2015-01-01", acquisitionMethod: "actual", acquisitionPrice: 100_000_000, acquisitionArea: 100, transferArea: 100 }];

function form(assets: AssetForm[]): TransferFormData {
  return Object.assign(createDefaultTransferFormData(), { transferDate: "2026-02-16", filingDate: "2026-04-30", contractTotalPrice: "1000000000", householdHousingCount: "0", isOneHousehold: false,
    householdNoOtherHousesConfirmed: true, householdNoPresaleRightsConfirmed: true, assets }) as TransferFormData;
}
const issuesOf = (f: TransferFormData): B[] => [0, 1, 2, 3].flatMap((s) => collectStepIssues(s, f)).map((i) => (typeof i === "string" ? { message: i } : (i as B)));
const blocked = (assets: AssetForm[]) => issuesOf(form(assets)).some((i) => String(i.message).includes(MSG));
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

describe("BP 다필지 × 부담부증여 차단", () => {
  it("BP-1 ⑧ — 차단 · 부담부증여 칸이 비어 있어도 이 문구가 먼저", () => {
    const hit = issuesOf(form([whole(PM)])).find((i) => String(i.message).includes(MSG));
    expect(hit?.field).toContain("transferType");
    expect(blocked([whole({ ...PM, bgMarketValueAtTransfer: "", bgMortgageDebtAmount: "", bgActualAcquisitionTotal: "", bgActualAcquisitionLand: "" })])).toBe(true);
    // 옛 저장분 — 부담부증여가 취득원인 칸에 있던 시절
    expect(blocked([whole({ ...PM, transferType: "regular", acquisitionCause: "burdened_gift" })])).toBe(true);
  });
  it("BP-2 ⑫ — API 직접 400 (단건 · 함께 부담부증여 주 자산 · burdenedGiftInfo만)", async () => {
    const single = await bodyOf(form([whole()]));
    const bundle = await bodyOf(form(split()));
    expect(single.burdenedGiftInfo).toBeDefined();
    expect(bundle.companionAssets).toHaveLength(1);
    for (const body of [single, bundle, { ...single, transferType: undefined }]) {
      const r = await post({ ...body, parcels: API_PARCELS });
      expect(r.status).toBe(400);
      expect(JSON.stringify(r.json)).toContain(MSG);
    }
  });
  it("BP-3 안내한 우회 = 한 자산 — 결정세액 141,540,000", async () => {
    expect(issuesOf(form(split()))).toEqual([]);
    const one = await post(await bodyOf(form([whole()])));
    const two = await post(await bodyOf(form(split())));
    expect([one.status, two.status]).toEqual([200, 200]);
    expect(one.json.data.result.determinedTax).toBe(141_540_000);
    expect(two.json.data.aggregated.determinedTax).toBe(141_540_000);
  });
  it("BP-4 과차단 방지", () => {
    expect(blocked([whole({ parcelMode: true, parcels: [] })])).toBe(false);
    expect(blocked([whole({ ...PM, parcelMode: false })])).toBe(false);
    expect(blocked([whole({ ...PM, transferType: "regular" })])).toBe(false);
  });
  it("BP-4b 함께 양도 둘째 자산도 막는다(둘째 자산도 다필지를 쓰게 되어 반전)", () => {
    const [a, b] = split();
    expect(blocked([a, { ...b, ...PM } as AssetForm])).toBe(true);
  });
});
