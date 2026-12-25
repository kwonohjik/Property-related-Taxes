/**
 * anchor — 합산(함께 양도·연간 합산) 명세서의 추계 자산 표시 (표시만 · 세액 불변)
 *
 * 계획서: docs/00-pm/aggregate-appraisal-heading-lump-note.plan.md · 사용자 결정 2026-12-25 Q-1~Q-4 모두 (a).
 *  · D 감정가액·매매사례가액 자산이 취득가액 합계 줄에 「환산취득가 — §176의2②」로 적히던 것
 *  · E 추계 자산의 자본적지출·양도비가 「차감되지 않습니다」 주석이 단건에만 있던 것
 * 경로: 폼 → ⑧ → ④ → route → 명세서·신고서 주석. 세율은 mock.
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
import { postMulti, runMulti } from "@/__tests__/calc/_helpers/single-multi-route-parity";
import { buildStatementItems } from "@/components/calc/results/transfer/DetailedStatementHelpers";
import { filingDisplayEcho } from "@/lib/tax-engine/transfer-tax-aggregate-display-echo";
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
const P = (o: B = {}): B => ({ id: "p1", acquisitionDate: "2015-01-01", acquisitionMethod: "actual", acquisitionPrice: "60000000", acquisitionArea: "60", transferArea: "60", standardPricePerSqmAtAcq: "", standardPricePerSqmAtTransfer: "",
  expenses: "0", capitalExpenditure: "0", transferExpense: "0", useDayAfterReplotting: false, replottingConfirmDate: "", useExchangeLandReduction: false, entitlementArea: "", allocatedArea: "", priorLandArea: "",
  compensationPerSqm: "", compensationBasisStdPrice: "", areaScenario: "same", ...o });
/** 필지 60㎡(2015) + 40㎡(2010) */
const two = (a: B = {}, b: B = {}): B => ({ parcelMode: true, parcels: [P(a), P({ id: "p2", acquisitionDate: "2010-01-01", acquisitionPrice: "40000000", acquisitionArea: "40", transferArea: "40", ...b })] });
const EST = { acquisitionMethod: "estimated", acquisitionPrice: "", standardPricePerSqmAtAcq: "1000000", standardPricePerSqmAtTransfer: "5000000" };

const E = (o: B = {}) => L({ useEstimatedAcquisition: true, fixedAcquisitionPrice: "", standardPriceAtAcq: "100000000", ...o });
const H = (o: B = {}): B => ({ addressJibun: "서울 강남구 테스트동 9-1", assetKind: "housing", transferType: "regular", actualSalePrice: "1,300,000,000", fixedSalePrice: "1,300,000,000", acquisitionCause: "inheritance", acquisitionDate: "2000-06-01", inheritanceStartDate: "2000-06-01",
  publishedValueAtInheritance: "300000000", inheritanceValuationMethod: "supplementary", decedentAcquisitionDate: "1980-01-01", standardPriceAtTransfer: "900000000", inheritanceAssetKind: "house_individual", ...o });
const LAND88: B = { assetKind: "land", landNature: "standalone", acquisitionArea: "200", transferArea: "200", acquisitionDate: "1988-06-01", inheritanceStartDate: "1988-06-01", inheritanceAssetKind: "land" };
const LAND84: B = { ...LAND88, acquisitionDate: "1984-06-01", inheritanceStartDate: "1984-06-01", decedentAcquisitionDate: "1970-01-01" };
const CONV: B = { ...LAND84, standardPriceAtAcq: "500000000", useStandardPriceAtAcqOverride: true, useStandardPriceAtTransferOverride: true };
const CB = L({ assetKind: "commercial_building", useEstimatedAcquisition: true, acquisitionDate: "2015-06-03", cbEra: "", cbExclusiveArea: "36", cbSharedArea: "33.52", cbLandArea: "12.57", cbUnitPriceAtTransfer: "5000000", cbUnitPriceAtFirstOrAcq: "3000000", cbLandPricePerSqmAtAcq: "3978096", cbLandPricePerSqmAtTransfer: "15000000", standardPriceAtTransfer: "347600000" });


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
async function singleNotes(a: B, o: B = {}) { const f = mk([a], o); return expenseNotes({ result: (await run(f)).result, formData: f }).map((x) => x.text); }
const NOTE = (n: string, of = "") => `${of}자본적지출·양도비 ${n}은 필요경비개산공제로 갈음되어 차감되지 않습니다 (소득세법 시행령 §163⑥)`;

const AP = (o: B = {}) => L({ acquisitionMethod: "appraisal", isAppraisalAcquisition: true, useEstimatedAcquisition: false, fixedAcquisitionPrice: "200,000,000", standardPriceAtAcq: "100000000", ...o });
const SC = (o: B = {}) => L({ isSalesCaseAcquisition: true, useEstimatedAcquisition: false, isAppraisalAcquisition: false, fixedAcquisitionPrice: "", similarSalesValue: "200,000,000", standardPriceAtAcq: "100000000", ...o });
const OTHER_ADDR = { addressJibun: "서울 강남구 테스트동 9-9" };
const MIXED = (names: string) => `자산별 취득가액 합계 (산정방식: ${names} — 자산·파트별로 다름, 소득세법 §97①1호 가목·나목)`;
const ALL_AP = "자산별 감정가액 합계 — 시행령 §163⑫·§176의2③2호";
const ALL_SC = "자산별 매매사례가액 합계 — 시행령 §163⑫·§176의2③1호";
const ALL_EST = "자산별 환산취득가 합계 — 시행령 §163·§176의2②";

describe("D 취득가액 합계 줄 — 산정방식 이름과 조문", () => {
  it.each([
    ["감정가액 + 실거래가", [AP(), OTHER], MIXED("실거래가·감정가액"), [[200_000_000, 3_000_000], [300_000_000, 0]]],
    ["실거래가 + 감정가액(둘째)", [OTHER, AP()], MIXED("실거래가·감정가액"), [[300_000_000, 0], [200_000_000, 3_000_000]]],
    ["매매사례가액 + 실거래가", [SC(), OTHER], MIXED("실거래가·매매사례가액"), [[200_000_000, 3_000_000], [300_000_000, 0]]],
    ["감정가액 + 환산", [AP(), E(OTHER_ADDR)], MIXED("환산취득가·감정가액"), [[200_000_000, 3_000_000], [100_000_000, 3_000_000]]],
    ["감정가액 둘", [AP(), AP(OTHER_ADDR)], ALL_AP, [[200_000_000, 3_000_000], [200_000_000, 3_000_000]]],
    ["D-2 환산 + 실거래가(불변)", [E(), OTHER], MIXED("실거래가·환산취득가"), [[100_000_000, 3_000_000], [300_000_000, 0]]],
    ["D-2 환산 둘(불변)", [E(), E(OTHER_ADDR)], ALL_EST, [[100_000_000, 3_000_000], [100_000_000, 3_000_000]]],
    ["D-2 단서(불변 — 실가 축)", [E({ standardPriceAtAcq: "1000000", capitalExpenditure: "30000000" }), OTHER], "자산별 실지거래가액 합계 (상속·증여 자산은 평가액 — 소득세법 시행령 §163 ⑨ · 자본적지출은 필요경비 — §97① 2호)", [[0, 30_000_000], [300_000_000, 0]]],
  ] as [string, B[], string, number[][]][])("함께 양도 — %s", async (_n, assets, acq, rows) => {
    const v = await bundled(assets);
    expect([v.acq, v.rows]).toEqual([acq, rows]);
  });
  it.each([
    ["감정가액", AP(), ALL_AP],
    ["매매사례가액", SC(), ALL_SC],
    ["D-2 환산(불변)", E(), ALL_EST],
    ["D-2 상속 1984 ③ 환산(불변)", H(CONV), ALL_EST],
    ["D-2 오피스텔 §164⑥(불변)", CB, ALL_EST],
  ] as [string, B, string][])("다건 — %s", async (_n, a, acq) => {
    expect((await multi(a)).acq).toBe(acq);
  });
  it("필요경비 합계 줄은 추계 자산이 개산공제임을 밝힌다", async () => {
    for (const v of [await multi(AP()), await multi(SC()), await bundled([AP(), OTHER])]) expect(v.exp).toContain("개산공제");
  });
  it("D-4 방식 echo가 없는 옛 결과는 종전 문구 — 오류 없음", async () => {
    const f = mk([AP(), OTHER]);
    const { aggregated } = await run(f);
    const old = { ...aggregated, properties: aggregated.properties.map((p: B) => ({ ...p, filingDisplay: { ...p.filingDisplay, presumedMethod: undefined, notDeductedExpense: undefined } })) };
    expect(view(old, f)).toMatchObject({ acq: MIXED("실거래가·환산취득가"), notes: [] });
  });
});

describe("E 필요경비 신고서 주석 — 단건과 같은 문장이 자산 열에 붙는다", () => {
  const CAP = { capitalExpenditure: "1000000" };
  it.each([
    ["환산 · 자본적지출", E(CAP), "1,000,000"],
    ["환산 · 자산 양도비", E({ transferExpense: "2000000" }), "2,000,000"],
    ["환산 · 둘 다(개산공제 300만보다 큼)", E({ capitalExpenditure: "5000000", transferExpense: "2000000" }), "7,000,000"],
    ["감정가액", AP(CAP), "1,000,000"],
    ["감정가액 · 추계액보다 큰 지출(단서는 환산만)", AP({ capitalExpenditure: "300000000" }), "300,000,000"],
    ["매매사례가액", SC(CAP), "1,000,000"],
    ["오피스텔 §164⑥", { ...CB, ...CAP }, "1,000,000"],
    ["상속 1984 ③ 환산", H({ ...CONV, ...CAP }), "1,000,000"],
  ] as [string, B, string][])("%s", async (_n, a, amount) => {
    expect(await singleNotes(a)).toEqual([NOTE(amount)]);
    const b = await bundled([a, OTHER]);
    expect(b.notes).toHaveLength(1);
    expect(b.notes[0][0]).toMatch(/^필요경비 — /);
    expect(b.notes[0][1]).toBe(NOTE(amount));
    expect((await multi(a)).notes.map((x: string[]) => x[1])).toEqual([NOTE(amount)]);
  });

  it("Q-2 총 양도비 — 추계 자산에 배분된 몫만큼 적는다(실거래가 자산 몫은 차감됐다)", async () => {
    const v = await bundled([E(CAP), OTHER], { totalTransferExpense: "10,000,000" });
    expect(v.rows).toEqual([[100_000_000, 3_000_000], [300_000_000, 5_000_000]]);
    expect(v.notes.map((x: string[]) => x[1])).toEqual([NOTE("6,000,000")]);
  });
  it("Q-3 다필지 — 환산 필지의 입력분 + 총 양도비 배분액 · 실가 필지 몫은 세지 않는다", async () => {
    const both = L(two({ ...EST, ...CAP }, EST));
    expect((await bundled([both, OTHER])).notes.map((x: string[]) => x[1])).toEqual([NOTE("1,000,000", "환산 필지의 ")]);
    expect((await bundled([both, OTHER], { totalTransferExpense: "10,000,000" })).notes.map((x: string[]) => x[1])).toEqual([NOTE("6,000,000", "환산 필지의 ")]);
    // 필지 1(60㎡ 환산) + 필지 2(40㎡ 실가): 자산 배분액 500만 중 환산 필지 몫 300만
    const half = await bundled([L(two({ ...EST, ...CAP }, { transferExpense: "0" })), OTHER], { totalTransferExpense: "10,000,000" });
    expect(half.notes.map((x: string[]) => x[1])).toEqual([NOTE("4,000,000", "환산 필지의 ")]);
    expect(half.rows[0]).toEqual([100_000_000, 3_800_000]);
  });
  it("E-3 두 자산 모두 추계 — 열마다 자기 금액", async () => {
    const v = await bundled([E(CAP), AP({ ...OTHER_ADDR, capitalExpenditure: "4000000" })]);
    expect(v.notes.map((x: string[]) => x[1])).toEqual([NOTE("1,000,000"), NOTE("4,000,000")]);
    expect(new Set(v.notes.map((x: string[]) => x[0])).size).toBe(2);
  });
  it("E-2 대조 — 실거래가 · 단서 채택 · 입력 0원은 주석이 없다", async () => {
    for (const a of [L({ ...CAP, transferExpense: "2000000" }), E({ standardPriceAtAcq: "1000000", capitalExpenditure: "30000000", transferExpense: "1000000" }), E(), AP()])
      expect((await bundled([a, OTHER])).notes).toEqual([]);
  });

  const ROUTE = { isRegulatedArea: false, wasRegulatedAtAcquisition: false, isUnregistered: false, isNonBusinessLand: false, isOneHousehold: false, householdHousingCount: 2, residencePeriodMonths: 0, reductions: [], propertyType: "land", transferPrice: 1_000_000_000, transferDate: "2026-03-01", acquisitionPrice: 0, expenses: 0, standardPriceAtAcquisition: 100_000_000, standardPriceAtTransfer: 240_000_000, capitalExpenditure: 1_000_000 };
  it.each([
    ["이월과세 A(증여자 환산)", { useEstimatedAcquisition: true, acquisitionCause: "carryover_gift", acquisitionDate: "2024-05-01", donorAcquisitionDate: "2015-01-01", carryoverTaxation: { giftRegistryDate: "2024-05-01", donorAcquisitionDate: "2015-01-01", useEstimatedAcquisition: true, giftTaxAmount: 0, giftDateValuation: 800_000_000 } }, "A"],
    ["이월과세 B", { useEstimatedAcquisition: false, acquisitionCause: "carryover_gift", acquisitionDate: "2024-05-01", donorAcquisitionDate: "2015-01-01", carryoverTaxation: { giftRegistryDate: "2024-05-01", donorAcquisitionDate: "2015-01-01", donorAcquisitionPrice: 900_000_000, useEstimatedAcquisition: false, giftTaxAmount: 0, giftDateValuation: 500_000_000 } }, "B"],
  ] as [string, B, string][])("V-4 %s — 단건에 없는 주석이 합산에 생기지 않는다", async (_n, o, scenario) => {
    const body = { ...ROUTE, ...o };
    const res = await POST(new NextRequest("http://localhost/api/calc/transfer", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ ...body, annualBasicDeductionUsed: 0 }) }));
    const { result } = ((await res.json()) as B).data;
    expect(result.carryoverTaxationDetail.adoptedScenario).toBe(scenario);
    const f = mk([L({ actualSalePrice: "1,000,000,000", ...CAP })]);
    const m = await postMulti({ taxYear: 2026, annualBasicDeductionUsed: 0, basicDeductionAllocation: "EARLIEST_TRANSFER", properties: [{ propertyId: "p1", propertyLabel: "p1", ...body }] });
    expect(m.status, JSON.stringify(m.json).slice(0, 300)).toBe(200);
    const single = expenseNotes({ result, formData: f }).map((x) => x.text);
    expect(view((m.json as B).data, f).notes.map((x: string[]) => x[1])).toEqual(single);
  });
  it("V-3 전액 비과세 주택 — 환산은 단건과 같은 주석, 감정가액도 합산에서는 같은 문장·감정가액 소제목", async () => {
    const HOME = { isOneHousehold: true, householdHousingCount: "1" };
    const HOUSE = { assetKind: "housing", landNature: "", residenceInputMode: "direct", residencePeriodMonthsAsset: "120", ...CAP };
    const est = await multi(E(HOUSE), HOME);
    expect([est.properties[0].isExempt, est.notes.map((x: string[]) => x[1])]).toEqual([true, await singleNotes(E(HOUSE), HOME)]);
    // 단건 비과세 × 감정가액은 이 주석이 없다(단건 비과세 경로의 별건 — 계획서 §11.3). 합산 문장만 고정한다.
    const ap = await multi(AP(HOUSE), HOME);
    expect([ap.properties[0].isExempt, ap.acq, ap.notes.map((x: string[]) => x[1])]).toEqual([true, ALL_AP, [NOTE("1,000,000")]]);
  });
});

describe("filingDisplayEcho — 싣지 않는 경우", () => {
  const of = (result: B = {}, input: B = {}) => {
    const e = filingDisplayEcho({ result: { estimatedBase: 200, steps: [], longTermHoldingDeduction: 0, ...result }, singleInput: { acquisitionMethod: "appraisal", useEstimatedAcquisition: false, capitalExpenditure: 5, transferExpense: 7, ...input } } as B);
    return [e.presumedMethod, e.notDeductedExpense];
  };
  it("기준 — 감정가액 · 차감되지 않은 12", () => expect(of()).toEqual(["appraisal", 12]));
  it("입력은 감정가액이지만 엔진이 환산한 자산(환산 기준시가 echo) — 방식은 환산", () => expect(of({ estimatedStdPriceAtAcquisition: 100 })).toEqual([undefined, 12]));
  it.each([
    ["토지·건물 분리(파트마다 다르다)", { splitDetail: {} }],
    ["부담부증여(§159 명세)", { transferBurdenedGiftBreakdown: {} }],
    ["단서 채택", { swapApplied: true }],
  ])("%s — 금액을 싣지 않는다", (_n, o) => expect(of(o)[1]).toBeUndefined());
  it("재개발(§166 분기) — 금액을 싣지 않는다", () => {
    const branch = { lthd: 0 };
    expect(of({ redevelopmentDetail: { preApproval: branch, postApprovalExistingHouse: branch, settlement: branch } })[1]).toBeUndefined();
  });
});
