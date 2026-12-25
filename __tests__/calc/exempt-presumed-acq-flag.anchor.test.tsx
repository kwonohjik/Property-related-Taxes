/**
 * anchor — 전액 비과세 결과의 추계 표지(`usedEstimatedAcquisition`) (표시만 · 세액 0 불변)
 *
 * 비과세 조기반환이 환산 플래그만 실어 감정가액·매매사례가액 자산이 실가로 읽혔다. 단건은 문구가, 다건·함께 양도는 **금액**까지 틀렸다
 * (취득가액 0 · 필요경비 203,000,000). 계획서: docs/00-pm/exempt-presumed-acq-flag.plan.md. 세율은 mock.
 */
import { beforeEach, describe, expect, it, vi } from "vitest";
import { NextRequest } from "next/server";
import { renderToStaticMarkup } from "react-dom/server";
vi.mock("@/lib/db/tax-rates", async (o) => ({ ...(await o<typeof import("@/lib/db/tax-rates")>()), preloadTaxRates: vi.fn() }));
vi.mock("@/lib/api/rate-limit", async (o) => ({ ...(await o<typeof import("@/lib/api/rate-limit")>()), checkRateLimit: vi.fn().mockReturnValue({ allowed: true, limit: 30, remaining: 29, resetAt: Date.now() + 60_000 }), shouldBypassRateLimit: vi.fn().mockReturnValue(true) }));
import { preloadTaxRates } from "@/lib/db/tax-rates";
import { makeMockRates } from "../tax-engine/_helpers/mock-rates";
import { POST } from "@/app/api/calc/transfer/route";
import { callTransferTaxAPI } from "@/lib/calc/transfer-tax-api";
import { collectStepIssues } from "@/lib/calc/transfer-tax-validate";
import { makeDefaultAsset } from "@/lib/stores/calc-wizard-asset-factory";
import { createDefaultTransferFormData } from "@/lib/stores/calc-wizard-store";
import type { TransferFormData } from "@/lib/stores/calc-wizard-store";
import { rosterForDeclaredCount } from "@/__tests__/calc/_helpers/roster-for-declared-count";
import { runMulti } from "@/__tests__/calc/_helpers/single-multi-route-parity";
import { buildStatementItems } from "@/components/calc/results/transfer/DetailedStatementHelpers";
import { filingFormAnnotations } from "@/components/calc/results/transfer/filing-annotations";
import { aggregateToFilingResult } from "@/components/calc/results/BundledAllocationCard";

// eslint-disable-next-line @typescript-eslint/no-explicit-any
type B = any;
beforeEach(() => { vi.mocked(preloadTaxRates).mockResolvedValue(makeMockRates() as never); });

const won = (v: unknown) => Number(String(v).replace(/,/g, ""));
const mk = (assets: B[], o: B = {}): TransferFormData =>
  rosterForDeclaredCount(Object.assign(createDefaultTransferFormData(), {
    transferDate: "2026-02-16", filingDate: "2026-04-30", totalTransferExpense: "0", householdHousingCount: "0", isOneHousehold: false,
    contractTotalPrice: String(assets.reduce((s, a) => s + won(a.actualSalePrice), 0)), householdNoOtherHousesConfirmed: true, householdNoPresaleRightsConfirmed: true,
    ...o, assets: assets.map((a, i) => ({ ...makeDefaultAsset(i + 1), ...a })),
  }) as B) as TransferFormData;

const L = (o: B = {}): B => ({ addressJibun: "서울 강남구 테스트동 5-1", assetKind: "land", landNature: "standalone", acquisitionCause: "purchase", transferType: "regular", acquisitionDate: "2015-01-01",
  actualSalePrice: "500,000,000", fixedSalePrice: "500,000,000", fixedAcquisitionPrice: "100,000,000", acquisitionArea: "100", transferArea: "100", standardPriceAtTransfer: "500000000", ...o });
const OTHER = L({ addressJibun: "서울 강남구 테스트동 9-9", acquisitionDate: "2015-06-01", fixedAcquisitionPrice: "300,000,000" });
const E = (o: B = {}) => L({ useEstimatedAcquisition: true, fixedAcquisitionPrice: "", standardPriceAtAcq: "100000000", ...o });

async function run(f: TransferFormData): Promise<B> {
  expect([0, 1, 2, 3].flatMap((s) => collectStepIssues(s, f))).toEqual([]);
  let body: B = {};
  vi.stubGlobal("fetch", vi.fn(async (_u: string, i?: RequestInit) => { body = JSON.parse(String(i?.body)); return { ok: true, json: async () => ({ data: { mode: "bundled", result: {} } }) } as unknown as Response; }));
  try { await callTransferTaxAPI(f); } finally { vi.unstubAllGlobals(); }
  const res = await POST(new NextRequest("http://localhost/api/calc/transfer", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(body) }));
  const json = (await res.json()) as B;
  expect(res.status, JSON.stringify(json).slice(0, 400)).toBe(200);
  return json.data;
}
const text = (n: B) => renderToStaticMarkup(<div>{n}</div>).replace(/<[^>]+>/g, " ").replace(/\s+/g, " ").trim();
const expenseNotes = (props: B) => filingFormAnnotations(props).filter((x) => x.item.startsWith("필요경비"));
function view(ag: B, f: TransferFormData) {
  const meta = { properties: ag.properties, aggregated: ag } as B;
  const result = aggregateToFilingResult(ag);
  const items = buildStatementItems(result, f, f.assets[0], meta, undefined);
  return {
    acq: text(items.get("acquisitionPrice")!.formula), exp: text(items.get("expenses")!.formula),
    notes: expenseNotes({ result, aggregate: meta, formData: f }).map((x) => [x.item, x.text]),
    rows: ag.properties.map((p: B) => [p.acquisitionPrice, p.necessaryExpense]), tax: ag.determinedTax as number, properties: ag.properties,
  };
}
async function bundled(assets: B[], o: B = {}) { const f = mk(assets, o); return view((await run(f)).aggregated, f); }
async function multi(a: B, o: B = {}) { const f = mk([a], o); const m = await runMulti([f]); expect(m.status, JSON.stringify(m.json).slice(0, 300)).toBe(200); return view((m.json as B).data, f); }
const NOTE = (n: string, of = "") => `${of}자본적지출·양도비 ${n}은 필요경비개산공제로 갈음되어 차감되지 않습니다 (소득세법 시행령 §163⑥)`;

const AP = (o: B = {}) => L({ acquisitionMethod: "appraisal", isAppraisalAcquisition: true, useEstimatedAcquisition: false, fixedAcquisitionPrice: "200,000,000", standardPriceAtAcq: "100000000", ...o });
const SC = (o: B = {}) => L({ isSalesCaseAcquisition: true, useEstimatedAcquisition: false, isAppraisalAcquisition: false, fixedAcquisitionPrice: "", similarSalesValue: "200,000,000", standardPriceAtAcq: "100000000", ...o });


const HOME = { isOneHousehold: true, householdHousingCount: "1" };
const house = (o: B = {}) => ({ assetKind: "housing", landNature: "", residenceInputMode: "direct", residencePeriodMonthsAsset: "120", capitalExpenditure: "1000000", ...o });
async function single(a: B, o: B = HOME) {
  const f = mk([a], o);
  const { result } = await run(f);
  const items = buildStatementItems(result, f, f.assets[0], undefined, undefined);
  const row = (k: string) => [items.get(k)!.value, text(items.get(k)!.formula)];
  return { result, acq: row("acquisitionPrice"), exp: row("expenses"), gain: items.get("transferGain")!.value as number, notes: expenseNotes({ result, formData: f }).map((x) => x.text) };
}
const LAW = "소득세법 §97 / 시행령 §163·§176의2";
const LUMP = "개산공제 3,000,000 (취득시 기준시가 × 3%) — 소득세법 §97 ② 2호 + 시행령 §163 ⑥";

describe("전액 비과세 × 감정가액·매매사례가액", () => {
  it.each([
    ["감정가액", AP(house()), 200_000_000, `취득가액(추계) 200,000,000 — ${LAW}`, 297_000_000],
    ["매매사례가액", SC(house()), 200_000_000, `취득가액(추계) 200,000,000 — ${LAW}`, 297_000_000],
    ["감정가액 · 양도차손", AP(house({ fixedAcquisitionPrice: "600,000,000" })), 600_000_000, `취득가액(추계) 600,000,000 — ${LAW}`, -103_000_000],
    ["감정가액 · 감가상각비 1천만", AP(house({ depreciationAmount: "10000000" })), 190_000_000, `취득가액(추계) 200,000,000 − 감가상각비 10,000,000 (소득세법 §97③) — ${LAW}`, 307_000_000],
  ] as [string, B, number, string, number][])("%s — 단건 문구 · 다건과 함께 양도의 금액", async (_n, a, acq, formula, gain) => {
    const s = await single(a);
    expect([s.result.isExempt, s.result.determinedTax, s.result.usedEstimatedAcquisition]).toEqual([true, 0, true]);
    expect([s.acq, s.exp, s.gain]).toEqual([[acq, formula], [3_000_000, LUMP], gain]);
    expect(500_000_000 - acq - 3_000_000).toBe(gain);
    expect(s.notes).toEqual([NOTE("1,000,000")]);
    // 종전 집계: 취득가액 0(감가상각비가 있으면 −10,000,000) · 필요경비 = 취득가액 + 개산공제
    const m = await multi(a, HOME);
    expect([m.properties[0].isExempt, m.rows, m.exp.includes("개산공제")]).toEqual([true, [[acq, 3_000_000]], true]);
    const b = await bundled([a, OTHER], HOME);
    expect([b.properties[0].isExempt, b.rows]).toEqual([true, [[acq, 3_000_000], [300_000_000, 0]]]);
  });

  it("비과세든 과세든 같은 자산은 같은 문구다", async () => {
    const [exempt, taxed] = [await single(AP(house())), await single(AP(house()), { isOneHousehold: false, householdHousingCount: "2" })];
    expect([exempt.result.determinedTax, taxed.result.determinedTax]).toEqual([0, 67_140_800]);
    expect([exempt.acq, exempt.exp, exempt.notes]).toEqual([taxed.acq, taxed.exp, taxed.notes]);
  });

  it("대조 — 비과세 환산·실거래가는 불변", async () => {
    const est = await single(E(house()));
    expect([est.result.usedEstimatedAcquisition, est.acq[0], est.exp[0]]).toEqual([true, 100_000_000, 3_000_000]);
    expect(est.acq[1]).toMatch(/^환산취득가 100,000,000 = /);
    expect((await multi(E(house()), HOME)).rows).toEqual([[100_000_000, 3_000_000]]);
    const actual = await single(L(house()));
    expect([actual.result.usedEstimatedAcquisition, actual.acq, actual.exp[0], actual.notes]).toEqual([false, [100_000_000, "취득가액 100,000,000 (실제 거래가액)"], 1_000_000, []]);
  });
});
