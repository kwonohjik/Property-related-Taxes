/**
 * anchor — 상세명세서 취득가액·필요경비 줄의 설명 = 실제 산정방식 (문구만 · 세액 불변)
 *
 * 계획서: docs/00-pm/parcel-estimated-acq-label.plan.md · 사용자 결정 2026-12-25 Q-1~Q-5 모두 (a).
 *  · A 다필지 토지 — 환산 필지가 「(실제 거래가액)」, 개산공제가 「양도비」로 적히던 것
 *  · B 다건·함께 양도의 환산 자산 — 개산공제가 「자본적지출 + 양도비(입력하지 않은 금액)」로 쪼개지던 것
 *  · C 상속·증여 단건·이월과세 B — 평가액이 「(실제 거래가액)」으로 적히던 것
 * 경로: 폼 → ⑧ → ④ → route → 명세서. 세율은 mock. 세액·금액 기대값은 수정 전 실측값이다.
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
import { calculateMultiParcelTransfer } from "@/lib/tax-engine/multi-parcel-transfer";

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
const LOW = { ...EST, standardPricePerSqmAtAcq: "10000" };
const INH = { acquisitionCause: "inheritance", decedentAcquisitionDate: "1975-01-01" };
const y = (acquisitionDate: string, o: B) => ({ acquisitionDate, ...o });

async function run(f: TransferFormData): Promise<B> {
  const issues = [0, 1, 2, 3].flatMap((s) => collectStepIssues(s, f));
  expect(issues).toEqual([]);
  let body: B = {};
  vi.stubGlobal("fetch", vi.fn(async (_u: string, i?: RequestInit) => { body = JSON.parse(String(i?.body)); return { ok: true, json: async () => ({ data: { mode: "bundled", result: {} } }) } as unknown as Response; }));
  try { await callTransferTaxAPI(f); } finally { vi.unstubAllGlobals(); }
  return post(body);
}
async function post(body: B): Promise<B> {
  const res = await POST(new NextRequest("http://localhost/api/calc/transfer", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(body) }));
  const json = (await res.json()) as B;
  expect(res.status, JSON.stringify(json).slice(0, 400)).toBe(200);
  return json.data;
}
const text = (n: B) => renderToStaticMarkup(<div>{n}</div>).replace(/<[^>]+>/g, " ").replace(/&lt;/g, "<").replace(/\s+/g, " ").trim();
const line = (i: B) => ({ value: i.value as number, formula: text(i.formula), rows: (i.perAsset ?? []).map((r: B) => ({ value: r.value as number, formula: text(r.formula) })) });
async function single(a: B) {
  const f = mk([a]);
  const { result } = await run(f);
  const items = buildStatementItems(result, f, f.assets[0], undefined, undefined);
  return { result, acq: line(items.get("acquisitionPrice")), exp: line(items.get("expenses")), notes: filingFormAnnotations({ result, formData: f } as B).map((x) => `${x.item}: ${x.text}`) };
}
const aggLines = (ag: B, f: TransferFormData) => {
  const items = buildStatementItems(aggregateToFilingResult(ag), f, f.assets[0], { properties: ag.properties, aggregated: ag } as B, undefined);
  return { acq: line(items.get("acquisitionPrice")), exp: line(items.get("expenses")) };
};
async function bundled(assets: B[]) {
  const f = mk(assets);
  const { aggregated } = await run(f);
  return aggLines(aggregated, f);
}
async function multi(a: B) {
  const f = mk([a]);
  const m = await runMulti([f]);
  expect(m.status).toBe(200);
  return aggLines((m.json as B).data, f);
}
/** 「= 항목 a + 항목 b — 근거」의 항목 금액 합 */
const itemSum = (s: string) => s.split(" = ")[1].split(" — ")[0].split(" + ").reduce((t, x) => t + won(/([\d,]+)(?:\([^)]*\))?$/.exec(x)![1]), 0);

const L97_1A = "소득세법 §97①1호 가목";
const EST_LAW = "소득세법 §97①1호 나목 · 시행령 §176의2②";
const LUMP = "소득세법 §97 ② 2호 + 시행령 §163 ⑥";
const CAP = "소득세법 §97 ① 2호";
const COST = "소득세법 §97 ① 3호";
const PROVISO = "소득세법 §97 ② 2호 단서";
const swapNote = (no: string) => `${no}: 자본적지출·양도비를 필요경비로 적용해 환산취득가액은 차감하지 않습니다(${PROVISO})`;

/** [이름, 자산, 취득가액 줄, 필요경비 줄, 결정세액] */
const PARCELS: [string, B, string, string, number][] = [
  ["환산 + 환산", L(two(EST, EST)), `취득가액 100,000,000 = 필지 1 환산취득가 60,000,000 + 필지 2 환산취득가 40,000,000 — ${EST_LAW}`, `필요경비 3,000,000 = 필지 1 개산공제 1,800,000 + 필지 2 개산공제 1,200,000 — ${LUMP}`, 91_953_280],
  ["환산 + 실가", L(two(EST, { transferExpense: "2000000" })), `취득가액 100,000,000 = 필지 1 환산취득가 60,000,000 + 필지 2 실거래가 40,000,000 — ${EST_LAW} · ${L97_1A}`, `필요경비 3,800,000 = 필지 1 개산공제 1,800,000 + 필지 2 양도비 2,000,000 — ${LUMP} · ${COST}`, 91_740_480],
  ["실가 + 실가(자본적지출·양도비)", L(two({ capitalExpenditure: "5000000", transferExpense: "2000000" })), "취득가액 100,000,000 (실제 거래가액)", `필요경비 7,000,000 = 필지 1 자본적지출 5,000,000 + 필지 1 양도비 2,000,000 — ${CAP} · ${COST}`, 90_731_200],
  ["단서 + 실가", L(two({ ...LOW, capitalExpenditure: "30000000" })), `취득가액 40,000,000 = 필지 2 실거래가 40,000,000 — ${L97_1A} ※ ${swapNote("필지 1")}`, `필요경비 30,000,000 = 필지 1 자본적지출 30,000,000 — ${CAP} · ${PROVISO}`, 102_100_000],
  ["단서 + 단서", L(two({ ...LOW, capitalExpenditure: "30000000" }, { ...LOW, capitalExpenditure: "20000000", transferExpense: "1000000" })), `취득가액 0 — ${swapNote("필지 1·필지 2")}`, `필요경비 51,000,000 = 필지 1 자본적지출 30,000,000 + 필지 2 자본적지출 20,000,000 + 필지 2 양도비 1,000,000 — ${CAP} · ${PROVISO} · ${COST}`, 107_420_000],
  ["필지 1개 환산", L({ parcelMode: true, parcels: [P({ ...EST, acquisitionArea: "100", transferArea: "100" })] }), `취득가액 100,000,000 = 필지 1 환산취득가 100,000,000 — ${EST_LAW}`, `필요경비 3,000,000 = 필지 1 개산공제 3,000,000 — ${LUMP}`, 96_924_000],
];
/** 상속·증여 필지 — 근거 조문은 엔진 echo라 항목만 고정한다 */
const PARCELS_VALUED: [string, B, string, string, number][] = [
  ["상속 1983 ③ 환산", L({ ...two(y("1983-01-01", { acquisitionPrice: "1000000", inheritedSec164Value: "9000000", standardPricePerSqmAtTransfer: "500000" }), y("1983-01-01", { acquisitionPrice: "1000000", inheritedSec164Value: "5000000", standardPricePerSqmAtTransfer: "500000" })), ...INH, acquisitionDate: "1983-01-01" }),
    "취득가액 140,000,000 = 필지 1 환산취득가 90,000,000 + 필지 2 환산취득가 50,000,000", "필요경비 420,000 = 필지 1 개산공제 270,000 + 필지 2 개산공제 150,000", 74_758_280],
  ["상속 1988 필지 1만 ② §164④", L({ ...two(y("1988-01-01", { inheritedSec164Value: "90000000" }), y("1988-01-01", { inheritedSec164Value: "10000000" })), ...INH, decedentAcquisitionDate: "1980-01-01", acquisitionDate: "1988-01-01" }),
    "취득가액 130,000,000 = 필지 1 영 §164④ 가액 90,000,000 + 필지 2 상속개시일 평가액 40,000,000", "양도비 0 (중개수수료·법무사 비용 등)", 77_530_000],
  ["증여 2015", L({ ...two(), acquisitionCause: "gift" }), "취득가액 100,000,000 = 필지 1 증여 신고가액 60,000,000 + 필지 2 증여 신고가액 40,000,000", "양도비 0 (중개수수료·법무사 비용 등)", 92_806_000],
];

describe("A 다필지 토지", () => {
  it.each(PARCELS)("단건 — %s", async (_n, a, acq, exp, tax) => {
    const r = await single(a);
    expect([r.acq.formula, r.exp.formula, r.result.determinedTax]).toEqual([acq, exp, tax]);
    if (acq.includes(" = ")) expect(itemSum(r.acq.formula)).toBe(r.acq.value);
    expect(itemSum(r.exp.formula)).toBe(r.exp.value);
  });
  it.each(PARCELS_VALUED)("단건 — %s", async (_n, a, acq, exp, tax) => {
    const r = await single(a);
    expect(r.acq.formula.split(" — ")[0]).toBe(acq);
    expect(r.acq.formula.split(" — ")[1]).toMatch(/§163|§176조의2/);
    expect(r.exp.formula.split(" — ")[0]).toBe(exp);
    expect(itemSum(r.acq.formula)).toBe(r.acq.value);
    expect(r.result.determinedTax).toBe(tax);
  });

  it("함께 양도 — 첫째·둘째 어느 자리든 소제목과 자산 줄이 산정방식을 밝힌다", async () => {
    const a = L(two(EST, { transferExpense: "2000000" }));
    const [first, second] = [await bundled([a, OTHER]), await bundled([OTHER, a])];
    for (const [r, i] of [[first, 0], [second, 1]] as const) {
      expect(r.acq.formula).toContain("산정방식: 실거래가·환산취득가");
      expect(r.exp.formula).toContain("환산취득가·감정가액·매매사례가액 파트는 개산공제");
      expect(r.acq.rows[i].formula).toBe(PARCELS[1][2]);
      expect(r.exp.rows[i].formula).toBe(PARCELS[1][3]);
      expect([r.acq.rows[i].value, r.exp.rows[i].value]).toEqual([100_000_000, 3_800_000]);
    }
  });
  it("함께 양도 — 전 필지 실거래가·단서 필지는 소제목이 실가 축 그대로", async () => {
    for (const a of [L(two({ capitalExpenditure: "5000000" })), L(two({ ...LOW, capitalExpenditure: "30000000" }))]) {
      const r = await bundled([a, OTHER]);
      expect(r.acq.formula).toContain("자산별 실지거래가액 합계");
    }
  });
  it("Q-3 신고서 항목 주석 — 환산 필지의 자본적지출·양도비만 센다(실가 필지 200만은 차감됐다)", async () => {
    const note = (n: string) => `필요경비: 환산 필지의 자본적지출·양도비 ${n}은 필요경비개산공제로 갈음되어 차감되지 않습니다 (소득세법 시행령 §163⑥)`;
    expect((await single(L(two({ ...EST, capitalExpenditure: "1000000", transferExpense: "500000" }, { transferExpense: "2000000" })))).notes).toEqual([note("1,500,000")]);
    expect((await single(L(two(EST, EST)))).notes).toEqual([]);
    // 단서를 고른 필지는 차감됐다
    expect((await single(L(two({ ...LOW, capitalExpenditure: "30000000" })))).notes).toEqual([]);
  });

  it("나누지 않은 필요경비(legacy)는 공통 양도비가 더해져도 「자본적지출」이라 하지 않는다", () => {
    const base = { totalTransferPrice: 500_000_000, transferDate: new Date("2026-02-16"), propertyType: "land" };
    const parcel = { id: "a", transferArea: 100, acquisitionArea: 100, acquisitionDate: new Date("2015-01-01"), acquisitionMethod: "actual", acquisitionPrice: 100_000_000, expenses: 3_000_000 };
    const of = (o: B, common?: number) => calculateMultiParcelTransfer({ ...base, parcels: [{ ...parcel, ...o }], commonTransferExpense: common } as B).parcelResults[0];
    expect([of({}).capitalExpenditure, of({}, 1_000_000).capitalExpenditure, of({}, 1_000_000).expenses]).toEqual([undefined, undefined, 4_000_000]);
    expect(of({ expenses: 0, capitalExpenditure: 2_000_000 }, 1_000_000)).toMatchObject({ capitalExpenditure: 2_000_000, expenses: 3_000_000 });
    expect(of({ expenses: 0 }, 1_000_000)).toMatchObject({ capitalExpenditure: 0, expenses: 1_000_000 });
  });
  it("필지 합이 줄 금액과 다르면 필지 산식을 쓰지 않는다 — 거짓 등식 방지", async () => {
    const f = mk([L(two(EST, EST))]);
    const { result } = await run(f);
    const off = { ...result, parcelDetails: result.parcelDetails.map((p: B, i: number) => (i ? p : { ...p, acquisitionPrice: 1, estimatedDeduction: 1 })) };
    const items = buildStatementItems(off, f, f.assets[0], undefined, undefined);
    for (const k of ["acquisitionPrice", "expenses"]) expect(text(items.get(k)!.formula)).not.toContain("필지 1");
  });
  it("A-4 새 echo가 없는 옛 결과 — 환산 필지는 새 문구, 구성을 모르는 필요경비는 묶어 적는다", async () => {
    const f = mk([L(two(EST, { transferExpense: "2000000" }))]);
    const { result } = await run(f);
    const old = { ...result, parcelDetails: result.parcelDetails.map(({ capitalExpenditure: _c, notDeductedExpense: _n, acquisitionCause: _a, ...p }: B) => p) };
    const items = buildStatementItems(old, f, f.assets[0], undefined, undefined);
    expect(text(items.get("acquisitionPrice")!.formula)).toBe(PARCELS[1][2]);
    expect(text(items.get("expenses")!.formula)).toBe(`필요경비 3,800,000 = 필지 1 개산공제 1,800,000 + 필지 2 자본적지출·양도비 2,000,000 — ${LUMP} · ${CAP} · ${COST}`);
  });
});

const E = (o: B = {}) => L({ useEstimatedAcquisition: true, fixedAcquisitionPrice: "", standardPriceAtAcq: "100000000", ...o });
const H = (o: B = {}): B => ({ addressJibun: "서울 강남구 테스트동 9-1", assetKind: "housing", transferType: "regular", actualSalePrice: "1,300,000,000", fixedSalePrice: "1,300,000,000", acquisitionCause: "inheritance", acquisitionDate: "2000-06-01", inheritanceStartDate: "2000-06-01",
  publishedValueAtInheritance: "300000000", inheritanceValuationMethod: "supplementary", decedentAcquisitionDate: "1980-01-01", standardPriceAtTransfer: "900000000", inheritanceAssetKind: "house_individual", ...o });
const LAND88: B = { assetKind: "land", landNature: "standalone", acquisitionArea: "200", transferArea: "200", acquisitionDate: "1988-06-01", inheritanceStartDate: "1988-06-01", inheritanceAssetKind: "land" };
const LAND84: B = { ...LAND88, acquisitionDate: "1984-06-01", inheritanceStartDate: "1984-06-01", decedentAcquisitionDate: "1970-01-01" };
const CONV: B = { ...LAND84, standardPriceAtAcq: "500000000", useStandardPriceAtAcqOverride: true, useStandardPriceAtTransferOverride: true };
const CB = L({ assetKind: "commercial_building", useEstimatedAcquisition: true, acquisitionDate: "2015-06-03", cbEra: "", cbExclusiveArea: "36", cbSharedArea: "33.52", cbLandArea: "12.57", cbUnitPriceAtTransfer: "5000000", cbUnitPriceAtFirstOrAcq: "3000000", cbLandPricePerSqmAtAcq: "3978096", cbLandPricePerSqmAtTransfer: "15000000", standardPriceAtTransfer: "347600000" });

describe("B 다건·함께 양도의 환산 자산 — 필요경비는 개산공제", () => {
  it.each([
    ["자본적지출 없음", E(), 3_000_000],
    ["자본적지출 100만(종전 양도비 200만을 지어냄)", E({ capitalExpenditure: "1000000" }), 3_000_000],
    ["자본적지출 500만 > 개산공제", E({ capitalExpenditure: "5000000" }), 3_000_000],
    ["감정가액", L({ acquisitionMethod: "appraisal", isAppraisalAcquisition: true, useEstimatedAcquisition: false, fixedAcquisitionPrice: "200,000,000", standardPriceAtAcq: "100000000", capitalExpenditure: "1000000" }), 3_000_000],
    ["오피스텔 §164⑥", CB, 6_256_800],
    ["상속 1984 ③ 환산", H(CONV), 15_000_000],
  ] as [string, B, number][])("%s", async (_n, a, lump) => {
    const want = { value: lump, formula: `개산공제 ${lump.toLocaleString("ko-KR")} — ${LUMP}` };
    expect((await multi(a)).exp.rows[0]).toEqual(want);
    expect((await bundled([a, OTHER])).exp.rows[0]).toEqual(want);
  });
  it("V-3 전액 비과세 환산 주택(다건) — 개산공제", async () => {
    const f = mk([E({ assetKind: "housing", landNature: "", residenceInputMode: "direct", residencePeriodMonthsAsset: "120", capitalExpenditure: "1000000" })], { isOneHousehold: true, householdHousingCount: "1" });
    const m = await runMulti([f]);
    expect([m.status, m.props[0].isExempt]).toEqual([200, true]);
    expect(aggLines((m.json as B).data, f).exp.rows[0]).toEqual({ value: 3_000_000, formula: `개산공제 3,000,000 — ${LUMP}` });
  });
  it("B-2 대조 — 실가·단서는 종전 문구", async () => {
    const actual = await bundled([L({ capitalExpenditure: "5000000", transferExpense: "2000000" }), OTHER]);
    expect(actual.exp.rows[0].formula).toBe("자본적지출 5,000,000 + 양도비 2,000,000 = 7,000,000 (§97① 2호·3호)");
    expect(actual.exp.rows[1].formula).toBe(`자산별 양도비 합계 = 0 (${COST})`);
    const swap = await bundled([E({ standardPriceAtAcq: "1000000", capitalExpenditure: "30000000", transferExpense: "1000000" }), OTHER]);
    expect(swap.exp.rows[0].formula).toBe("필요경비 31,000,000 − 자본적지출 30,000,000(취득가액 흡수) = 양도비 1,000,000");
  });
});

const IND: B = { inhHouseValLandArea: "100", inhHouseValLandPricePerSqmAtTransfer: "3000000", inhHouseValLandPricePerSqmAtFirst: "1000000", inhHouseValHousePriceAtFirst: "900000000", inhHouseValLandPricePerSqmAtInheritance: "800000" };
const GRADE: B = { pre1990GradeMode: "value", pre1990Grade_current: "100000", pre1990Grade_prev: "100000", pre1990Grade_atAcq: "80000", pre1990PricePerSqm_1990: "3000000" };
const DEEMED = "취득 당시 실지거래가액으로 봄, 소득세법 시행령 §163 ⑨";
const PRE = "의제취득일 전 취득이라 비교한 금액 중 큰 금액, 소득세법 시행령 §163 ⑨";

describe("C 상속·증여 단건 — 평가액", () => {
  it.each([
    ["상속 보충적평가", H(), `취득가액 300,000,000 (상속개시일 현재 평가액 — ${DEEMED})`, 257_010_000],
    ["상속 감정평가", H({ inheritanceValuationMethod: "appraisal" }), `취득가액 300,000,000 (상속개시일 현재 평가액 — ${DEEMED})`, 257_010_000],
    ["상속 주택 ② 채택", H(IND), "취득가액 720,000,000 (상속개시일 현재 평가액과 취득 당시 기준시가 중 큰 금액 — 소득세법 시행령 §163 ⑨ 2호 · §164 ⑦)", 135_460_000],
    ["상속 토지 1988 ② 채택", H({ ...LAND88, ...GRADE }), "취득가액 480,000,000 (상속개시일 현재 평가액과 취득 당시 기준시가 중 큰 금액 — 소득세법 시행령 §163 ⑨ 1호 · §164 ④)", 204_090_000],
    ["상속 1984 ① 채택", H(LAND84), `취득가액 300,000,000 (상속개시일 현재 평가액 — ${PRE})`, 257_010_000],
    // 양도 당시 기준시가 20억 — ③ 환산(3.12억)이 ② 4.8억보다 작다
    ["상속 1984 ② 채택", H({ ...LAND84, ...GRADE, standardPriceAtTransfer: "2000000000" }), `취득가액 480,000,000 (취득 당시 기준시가(시행령 §164) — ${PRE})`, 204_090_000],
    ["상속 + 부대비용", H({ inheritanceIncidentalCost: "5000000" }), `취득가액 305,000,000 (상속개시일 현재 평가액, 취득세 등 부대비용 5,000,000 포함 — ${DEEMED})`, 255_540_000],
    ["상속 + 감가상각비", H({ depreciationAmount: "50000000" }), `취득가액 300,000,000 (상속개시일 현재 평가액 — ${DEEMED}) − 감가상각비 50,000,000 (소득세법 §97③)`, 271_710_000],
    ["상속 차손", H({ publishedValueAtInheritance: "1500000000" }), `취득가액 1,500,000,000 (상속개시일 현재 평가액 — ${DEEMED})`, 0],
    ["증여 토지 2015", L({ acquisitionCause: "gift" }), `취득가액 100,000,000 (증여일 현재 평가액 — ${DEEMED})`, 97_860_000],
  ] as [string, B, string, number][])("%s", async (_n, a, want, tax) => {
    const r = await single(a);
    expect([r.acq.formula, r.result.determinedTax]).toEqual([want, tax]);
  });
  it.each([["전액 비과세", "900,000,000"], ["고가 1주택", "1,300,000,000"]])("V-2 상속 1주택 %s", async (_n, price) => {
    const f = mk([H({ actualSalePrice: price, fixedSalePrice: price, residenceInputMode: "direct", residencePeriodMonthsAsset: "120" })], { isOneHousehold: true, householdHousingCount: "1" });
    const { result } = await run(f);
    expect(result.isExempt).toBe(price === "900,000,000");
    const acq = line(buildStatementItems(result, f, f.assets[0], undefined, undefined).get("acquisitionPrice"));
    expect(acq).toMatchObject({ value: 300_000_000, formula: `취득가액 300,000,000 (상속개시일 현재 평가액 — ${DEEMED})` });
  });
  it("Q-4 이월과세 B 채택 — 증여 당시 평가액", async () => {
    const { result } = await post({
      isRegulatedArea: false, wasRegulatedAtAcquisition: false, isUnregistered: false, isNonBusinessLand: false, isOneHousehold: false, householdHousingCount: 2, residencePeriodMonths: 0, reductions: [], annualBasicDeductionUsed: 0,
      propertyType: "land", transferPrice: 1_000_000_000, transferDate: "2026-03-01", acquisitionPrice: 0, acquisitionDate: "2024-05-01", expenses: 0, useEstimatedAcquisition: false, standardPriceAtAcquisition: 100_000_000, standardPriceAtTransfer: 240_000_000,
      acquisitionCause: "carryover_gift", donorAcquisitionDate: "2015-01-01", carryoverTaxation: { giftRegistryDate: "2024-05-01", donorAcquisitionDate: "2015-01-01", donorAcquisitionPrice: 900_000_000, useEstimatedAcquisition: false, giftTaxAmount: 0, giftDateValuation: 500_000_000 },
    });
    expect(result.carryoverTaxationDetail.adoptedScenario).toBe("B");
    const f = mk([L({ actualSalePrice: "1,000,000,000" })]);
    expect(line(buildStatementItems(result, f, f.assets[0], undefined, undefined).get("acquisitionPrice"))).toMatchObject({ value: 500_000_000, formula: "취득가액 500,000,000 (증여일 현재 평가액 — 이월과세를 적용하지 않은 계산, 소득세법 시행령 §163 ⑨)" });
  });
  it("C-2 대조 — 매매 실가는 「실제 거래가액」 · ③ 환산 채택은 환산 산식 · 채택 금액이 줄 금액과 다르면 이름을 붙이지 않는다", async () => {
    expect((await single(L())).acq.formula).toBe("취득가액 100,000,000 (실제 거래가액)");
    expect((await single(H(CONV))).acq.formula).toMatch(/^환산취득가 722,222,222 = /);
    const f = mk([H()]);
    const { result } = await run(f);
    const part = { ...result, inheritedAcquisitionDetail: { ...result.inheritedAcquisitionDetail, acquisitionPrice: 200_000_000 } };
    expect(text(buildStatementItems(part, f, f.assets[0], undefined, undefined).get("acquisitionPrice")!.formula)).toBe("취득가액 300,000,000 (실제 거래가액)");
  });
});
