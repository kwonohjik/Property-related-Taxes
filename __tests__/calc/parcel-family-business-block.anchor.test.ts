/**
 * anchor — 다필지 × 가업상속공제(「소득세법」 §97의2④) 차단(⑧·⑫). 계획서: docs/00-pm/companion-multi-parcel-support.plan.md §9
 *
 * 종전: ⑧ 오류 0 · ⑫ 200 · 다필지 분기가 의제 취득가액을 읽지 않아 결정세액 209,970,000 대신 192,330,000
 *       (mock · 양도가 10억 · 상속 평가액 3억 · 피상속인 취득가 1억 · 적용률 50%).
 *
 * | # | 사안 | 주장 |
 * |---|---|---|
 * | FP-1 | ⑧ 상속 다필지 + 가업상속공제 | 차단(칸 acquisitionCause) · 가업상속공제 칸이 비어 있어도 이 문구가 먼저 · 둘째 자산도 차단 |
 * | FP-2 | ⑫ API 직접 | 단건·함께 양도 둘째 자산 모두 400(같은 문구 · 경로) |
 * | FP-3 | 안내한 우회 — 필지마다 자산으로 나눠 가업상속공제 | ⑧ 0 · 결정세액 209,970,000 = 한 자산 |
 * | FP-4 | 과차단 방지 — 가업상속공제 없음 · 토글 OFF · 필지 0개 · 취득원인 매매 잔재 | 이 문구 없음 |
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
import { PARCEL_FAMILY_BUSINESS_UNSUPPORTED_MESSAGE as MSG } from "@/lib/calc/parcel-family-business-scope";
vi.mocked(preloadTaxRates).mockResolvedValue(makeMockRates() as never);
// eslint-disable-next-line @typescript-eslint/no-explicit-any
type B = Record<string, any>;

const fb = (decedent: number, value: number) =>
  ({ familyBusinessInheritance: { decedentAcquisitionPrice: decedent, inheritanceMarketValue: value, fbDeductionAppliedRate: 0.5, inheritanceDate: "2015-01-01" } });
const land = (n: number, area: string, sale: string, value: string, o: B = {}) =>
  ({ ...makeDefaultAsset(n), assetKind: "land", landNature: "standalone", acquisitionArea: area, transferArea: area, addressJibun: `서울 강남구 테스트동 ${n}`,
    acquisitionCause: "inheritance", acquisitionDate: "2015-01-01", inheritanceStartDate: "2015-01-01", decedentAcquisitionDate: "2000-01-01",
    actualSalePrice: sale, fixedAcquisitionPrice: value, inheritanceReportedValue: value, publishedValueAtInheritance: value, standardPriceAtTransfer: sale, ...o }) as unknown as AssetForm;
const FB_WHOLE = fb(100_000_000, 300_000_000);
const whole = (o: B = {}) => land(1, "100", "1000000000", "300000000", o);
const split = () => [land(1, "60", "600000000", "180000000", fb(60_000_000, 180_000_000)), land(2, "40", "400000000", "120000000", fb(40_000_000, 120_000_000))];
const parcel = (id: string, area: string, price: string) => ({ id, acquisitionDate: "2015-01-01", acquisitionMethod: "actual", acquisitionPrice: price, acquisitionArea: area, transferArea: area,
  standardPricePerSqmAtAcq: "", standardPricePerSqmAtTransfer: "", expenses: "0", capitalExpenditure: "0", transferExpense: "0", useDayAfterReplotting: false, replottingConfirmDate: "",
  useExchangeLandReduction: false, entitlementArea: "", allocatedArea: "", priorLandArea: "", compensationPerSqm: "", compensationBasisStdPrice: "", areaScenario: "same" });
const PM = { parcelMode: true, parcels: [parcel("p1", "60", "180000000"), parcel("p2", "40", "120000000")] };
const API_PARCELS = [{ id: "p1", acquisitionDate: "2015-01-01", acquisitionMethod: "actual", acquisitionPrice: 300_000_000, acquisitionArea: 100, transferArea: 100 }];

function form(assets: AssetForm[]): TransferFormData {
  return Object.assign(createDefaultTransferFormData(), { transferDate: "2026-02-16", filingDate: "2026-04-30", contractTotalPrice: "1000000000", bundledSaleMode: "actual", householdHousingCount: "0",
    isOneHousehold: false, householdNoOtherHousesConfirmed: true, householdNoPresaleRightsConfirmed: true, assets }) as TransferFormData;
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

describe("FP 다필지 × 가업상속공제 차단", () => {
  it("FP-1 ⑧ — 차단 · 가업상속공제 칸이 비어 있어도 이 문구가 먼저 · 둘째 자산도", () => {
    const hit = issuesOf(form([whole({ ...PM, ...FB_WHOLE })])).find((i) => String(i.message).includes(MSG));
    expect(hit?.field).toContain("acquisitionCause");
    expect(blocked([whole({ ...PM, familyBusinessInheritance: { decedentAcquisitionPrice: 0, inheritanceMarketValue: 0, fbDeductionAppliedRate: 0, inheritanceDate: "" } })])).toBe(true);
    const [a, b] = split();
    expect(blocked([a, { ...b, ...PM } as AssetForm])).toBe(true);
  });
  it("FP-2 ⑫ — API 직접 400 (단건 · 함께 양도 둘째 자산)", async () => {
    const single = await bodyOf(form([whole(FB_WHOLE)]));
    expect(single.familyBusinessInheritance).toBeDefined();
    const one = await post({ ...single, parcels: API_PARCELS });
    expect(one.status).toBe(400);
    expect(JSON.stringify(one.json)).toContain(MSG);
    const bundle = await bodyOf(form(split()));
    expect(bundle.companionAssets[0].familyBusinessInheritance).toBeDefined();
    const two = await post({ ...bundle, companionAssets: [{ ...bundle.companionAssets[0], parcels: API_PARCELS }] });
    expect(two.status).toBe(400);
    expect(JSON.stringify(two.json)).toContain(MSG);
  });
  it("FP-3 안내한 우회 = 한 자산 — 결정세액 209,970,000", async () => {
    expect(issuesOf(form(split()))).toEqual([]);
    const one = await post(await bodyOf(form([whole(FB_WHOLE)])));
    const two = await post(await bodyOf(form(split())));
    expect([one.status, two.status]).toEqual([200, 200]);
    expect(one.json.data.result.determinedTax).toBe(209_970_000);
    expect(two.json.data.aggregated.determinedTax).toBe(209_970_000);
  });
  it("FP-4 과차단 방지", async () => {
    expect(blocked([whole(PM)])).toBe(false);
    expect((await post(await bodyOf(form([whole(PM)])))).status).toBe(200);
    expect(blocked([whole({ ...PM, ...FB_WHOLE, parcelMode: false })])).toBe(false);
    expect(blocked([whole({ ...FB_WHOLE, parcelMode: true, parcels: [] })])).toBe(false);
    expect(blocked([whole({ ...PM, ...FB_WHOLE, acquisitionCause: "purchase" })])).toBe(false); // 잔재는 기존 「상속으로 취득한 자산에만」 문구가 막는다
  });
});
