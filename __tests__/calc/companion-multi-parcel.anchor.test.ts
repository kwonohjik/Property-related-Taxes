/**
 * anchor — 함께 양도 둘째 이후 자산의 다필지(⑧ → ④ → ⑫ → ⑭ → 엔진). 계획서: docs/00-pm/companion-multi-parcel-support.plan.md
 *
 * 주장: 같은 묶음은 다필지 토지를 첫째에 넣든 둘째에 넣든 세액·자산 행이 같다(mock 세율 · 양도 2026-02-16).
 * 종전: 둘째 자산은 ⑧이 막았고, API로 보내면 필지가 버려져 161,860,000(정답 156,740,000)이었다.
 *
 * | # | 사안 |
 * |---|---|
 * | CP-1 | 취득원인·필지 방식·안분·지분·감면 매트릭스 — 첫째 = 둘째 + 절대값 |
 * | CP-2 | 필지 1개 = 같은 날 필지 2개 = 비다필지 |
 * | CP-3·4 | 옛 자산 칸 잔재 · 자산 칸의 늦은 취득일이 세액에 닿지 않는다 |
 * | CP-5 | 총 양도비 몫이 필지에 닿는다(빠지면 155,140,000) |
 * | CP-6 | 주택부수토지 × 다필지 — 주택 있으면 ⑧·⑫ 차단 · 나눠 넣는 우회 = 한 장 · 주택 없으면 통과 · 역방향 API 차단 |
 * | CP-7 | 이월과세·부담부증여 × 다필지(둘째) — ⑧·⑫ 차단 |
 * | CP-8·9 | API 직접 — 비토지·상속 환산 필지·필지 11개 400 · 빈 목록 200 |
 * | CP-10 | 지분 분할(축 B) 둘째 지분 |
 * | CP-11 | 사이드바 — 환산 필지 계산 뒤 필요경비 확정 |
 * | CP-12 | ⑧ 통과 = ⑫ 통과 격자 |
 * | CP-13 | 비사업용 정밀판정 × 다필지 — 판정이 집계 세율에 닿는다(첫째·둘째·비다필지 같음) |
 * | CP-14 | §69 자경감면 × 다필지 |
 * | CP-15 | 토지 세율 수동 지정(둘째 자산 전용 칸) × 다필지 = 비다필지 |
 * | CP-17 | 비사업용 × 양도 시기(구 §95② 배제 · 2016년 기산 단서 · 부분 비사업용 파트 분리) × 다필지 = 비다필지 |
 * | CP-18 | 비사업용 중과 배제(2009.3.16.~2012.12.31. 취득)를 필지별로 — 첫째 = 둘째 = 필지를 자산 2장으로 |
 * | CP-16 | 다필지 토지를 주택으로 바꾼 둘째 자산 — 공익수용 환산 보상액을 그대로 요구한다 |
 */
import { beforeEach, describe, expect, it, vi } from "vitest";
import { NextRequest } from "next/server";
vi.mock("@/lib/db/tax-rates", async (o) => ({ ...(await o<typeof import("@/lib/db/tax-rates")>()), preloadTaxRates: vi.fn() }));
vi.mock("@/lib/api/rate-limit", () => ({
  checkRateLimit: vi.fn().mockReturnValue({ allowed: true, limit: 30, remaining: 29, resetAt: Date.now() + 60_000 }),
  getClientIp: vi.fn().mockReturnValue("127.0.0.1"), shouldBypassRateLimit: vi.fn().mockReturnValue(true),
}));
import { preloadTaxRates } from "@/lib/db/tax-rates";
import { makeMockRates } from "../tax-engine/_helpers/mock-rates";
import { POST } from "@/app/api/calc/transfer/route";
import { callTransferTaxAPI } from "@/lib/calc/transfer-tax-api";
import { collectStepIssues } from "@/lib/calc/transfer-tax-validate";
import { makeDefaultAsset } from "@/lib/stores/calc-wizard-asset-factory";
import { createDefaultTransferFormData } from "@/lib/stores/calc-wizard-store";
import type { TransferFormData } from "@/lib/stores/calc-wizard-store";
import { computeTransferPerAssetSummary } from "@/lib/stores/transfer-per-asset-summary";
import { PARCEL_APPURTENANT_UNSUPPORTED_MESSAGE } from "@/lib/calc/companion-parcels";
import { PARCEL_BURDENED_GIFT_UNSUPPORTED_MESSAGE } from "@/lib/calc/parcel-burdened-gift-scope";
import { PARCEL_CARRYOVER_UNSUPPORTED_MESSAGE } from "@/lib/calc/parcel-carryover-scope";
import { PARCELS_LAND_ONLY_MESSAGE } from "@/lib/api/transfer-tax-schema-parcel-refines";
import { parcelModeResetPatchForAssetKind } from "@/components/calc/transfer/asset-sections/housing-flag-reset";
import { rosterForDeclaredCount } from "@/__tests__/calc/_helpers/roster-for-declared-count";
// eslint-disable-next-line @typescript-eslint/no-explicit-any
type B = Record<string, any>;
beforeEach(() => { vi.mocked(preloadTaxRates).mockResolvedValue(makeMockRates() as never); });

const mk = (assets: B[], o: B = {}) =>
  rosterForDeclaredCount(Object.assign(createDefaultTransferFormData(), {
    transferDate: "2026-02-16", filingDate: "2026-04-30", totalTransferExpense: "0", householdHousingCount: "0", isOneHousehold: false, contractTotalPrice: "1000000000",
    householdNoOtherHousesConfirmed: true, householdNoPresaleRightsConfirmed: true, ...o, assets: assets.map((a, i) => ({ ...makeDefaultAsset(i + 1), ...a })),
  })) as unknown as TransferFormData;
const issuesOf = (f: TransferFormData): B[] => [0, 1, 2, 3].flatMap((s) => collectStepIssues(s, f)).map((i) => (typeof i === "string" ? { message: i } : (i as B)));
const messages = (f: TransferFormData) => issuesOf(f).map((i) => String(i.message));
async function bodyOf(f: TransferFormData): Promise<B> {
  let body: B = {};
  vi.stubGlobal("fetch", vi.fn(async (_u: string, i?: RequestInit) => { body = JSON.parse(String(i?.body)); return { ok: true, json: async () => ({ data: { mode: "bundled", result: {} } }) } as unknown as Response; }));
  try { await callTransferTaxAPI(f); } finally { vi.unstubAllGlobals(); }
  return body;
}
async function post(body: B) {
  const res = await POST(new NextRequest("http://localhost/api/calc/transfer", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(body) }));
  const json = (await res.json()) as B;
  return { status: res.status, text: JSON.stringify(json), data: json.data as B };
}
/** 화면 경로 — ⑧ 오류가 없어야 하고 200이어야 한다. */
async function calc(f: TransferFormData) {
  expect(messages(f)).toEqual([]);
  const r = await post(await bodyOf(f));
  expect(r.status, r.text.slice(0, 400)).toBe(200);
  return r.data;
}
const det = async (f: TransferFormData) => (await calc(f)).aggregated.determinedTax as number;
const row = (d: B, i: number) => { const p = d.aggregated.properties[i]; return [p.transferGain, p.longTermHoldingDeduction, p.acquisitionPrice, p.necessaryExpense]; };

const L = (o: B = {}): B => ({ addressJibun: "서울 강남구 테스트동 5-1", assetKind: "land", landNature: "standalone", acquisitionCause: "purchase", transferType: "regular", acquisitionDate: "2015-01-01",
  actualSalePrice: "500,000,000", fixedSalePrice: "500,000,000", fixedAcquisitionPrice: "100,000,000", acquisitionArea: "100", transferArea: "100", standardPriceAtTransfer: "500000000", ...o });
const OTHER = L({ addressJibun: "서울 강남구 테스트동 9-9", acquisitionDate: "2015-06-01", fixedAcquisitionPrice: "300,000,000" });
const P = (o: B = {}): B => ({ id: "p1", acquisitionDate: "2015-01-01", acquisitionMethod: "actual", acquisitionPrice: "60000000", acquisitionArea: "60", transferArea: "60", standardPricePerSqmAtAcq: "", standardPricePerSqmAtTransfer: "",
  expenses: "0", capitalExpenditure: "0", transferExpense: "0", useDayAfterReplotting: false, replottingConfirmDate: "", useExchangeLandReduction: false, entitlementArea: "", allocatedArea: "", priorLandArea: "",
  compensationPerSqm: "", compensationBasisStdPrice: "", areaScenario: "same", ...o });
/** 필지 60㎡ 6천만(2015) + 40㎡ 4천만(2010) */
const two = (a: B = {}, b: B = {}): B => ({ parcelMode: true, parcels: [P(a), P({ id: "p2", acquisitionDate: "2010-01-01", acquisitionPrice: "40000000", acquisitionArea: "40", transferArea: "40", ...b })] });
const SAME_DAY = two({}, { acquisitionDate: "2015-01-01" });
const EST = { acquisitionMethod: "estimated", acquisitionPrice: "", standardPricePerSqmAtAcq: "1000000", standardPricePerSqmAtTransfer: "5000000" };
const INH = { acquisitionCause: "inheritance", decedentAcquisitionDate: "1980-01-01" };
const EXPR77 = { transferCause: "public_expropriation", expropriationNoticeDate: "2022-01-01",
  reductions: [{ type: "public_expropriation", expropriationCash: "500000000", expropriationBond: "0", expropriationBondHoldingYears: "none", expropriationApprovalDate: "2023-01-01" }] };

describe("CP-1 첫째 위치 = 둘째 위치", () => {
  const cases: [string, B, B, number, number[]][] = [
    ["실가", two(), {}, 156_740_000, [400_000_000, 100_800_000, 100_000_000, 0]],
    ["CP-5 총 양도비 1천만", two(), { totalTransferExpense: "10,000,000" }, 153_644_000, [395_000_000, 99_540_000, 100_000_000, 5_000_000]],
    ["환산", two(EST), {}, 156_178_400, [398_200_000, 100_404_000, 100_000_000, 1_800_000]],
    ["환산 + 총 양도비 5천만(§97②2호 단서)", two({ ...EST, standardPricePerSqmAtAcq: "10000" }), { totalTransferExpense: "50,000,000" }, 159_980_000, [435_000_000, 107_700_000, 40_000_000, 25_000_000]],
    // 필지별 세율: 237,500,000 × 50% + (160,000,000 + 112,000,000) × 38% − 19,940,000 (종전 178,050,000 — 단기 필지에도 기본세율)
    ["단기 필지", two({ acquisitionDate: "2025-08-01" }), {}, 202_170_000, [400_000_000, 48_000_000, 100_000_000, 0]],
    ["손실 필지", two({ acquisitionPrice: "400000000" }), {}, 44_470_000, [60_000_000, 48_000_000, 440_000_000, 0]],
    ["전체 손실", two({ acquisitionPrice: "500000000" }, { acquisitionPrice: "300000000" }), {}, 0, [-300_000_000, 0, 800_000_000, 0]],
    ["상속 2015", { ...SAME_DAY, ...INH }, {}, 161_860_000, [400_000_000, 88_000_000, 100_000_000, 0]],
    ["상속 1988 §163⑨ 단서 1호", { ...two({ acquisitionDate: "1988-01-01", inheritedSec164Value: "90000000" }, { acquisitionDate: "1988-01-01", inheritedSec164Value: "10000000" }), ...INH, acquisitionDate: "1988-01-01" }, {}, 140_660_000, [370_000_000, 111_000_000, 130_000_000, 0]],
    ["증여", { ...SAME_DAY, acquisitionCause: "gift" }, {}, 161_860_000, [400_000_000, 88_000_000, 100_000_000, 0]],
    ["수용 · 환산 필지 보상액", { ...two({ ...EST, compensationPerSqm: "3000000", compensationBasisStdPrice: "2000000" }), transferCause: "public_expropriation", expropriationNoticeDate: "2025-01-01" }, {}, 128_098_400, [308_200_000, 80_604_000, 190_000_000, 1_800_000]],
    ["§77 감면", { ...two(), ...EXPR77 }, {}, 141_337_129, [400_000_000, 100_800_000, 100_000_000, 0]],
    ["지분 50%(다른 물건)", { ...two(), ownershipNumerator: "50", ownershipDenominator: "100" }, {}, 175_222_000, [283_333_333, 71_399_999, 50_000_000, 0]],
    ["안분 모드", two(), { bundledSaleMode: "apportioned" }, 156_740_000, [400_000_000, 100_800_000, 100_000_000, 0]],
    ["비사업용 토지", { ...SAME_DAY, isNonBusinessLand: true }, {}, 169_670_000, [400_000_000, 88_000_000, 100_000_000, 0]],
    ["CP-3 옛 자산 칸 잔재", { ...two(), useEstimatedAcquisition: true, standardPriceAtAcq: "400000000", capitalExpenditure: "77000000", transferExpense: "5000000", directExpenses: "3000000", fixedAcquisitionPrice: "450,000,000" }, {}, 156_740_000, [400_000_000, 100_800_000, 100_000_000, 0]],
    ["CP-4 자산 칸의 늦은 취득일", { ...two(), acquisitionDate: "2025-10-01" }, {}, 156_740_000, [400_000_000, 100_800_000, 100_000_000, 0]],
  ];
  it.each(cases)("%s", async (_n, over, formOver, tax, expected) => {
    const first = await calc(mk([L(over), OTHER], formOver));
    const second = await calc(mk([OTHER, L(over)], formOver));
    expect([first.aggregated.determinedTax, second.aggregated.determinedTax]).toEqual([tax, tax]);
    expect(row(first, 0)).toEqual(expected);
    expect(row(second, 1)).toEqual(expected);
  });
  it("두 자산 모두 다필지", async () => {
    const a = L(two());
    const b = L({ addressJibun: "서울 강남구 테스트동 9-9", ...two({ id: "q1", acquisitionPrice: "200000000" }, { id: "q2", acquisitionPrice: "100000000" }) });
    expect([await det(mk([a, b])), await det(mk([b, a]))]).toEqual([151_940_000, 151_940_000]);
  });
});

it("CP-2 필지 1개 = 같은 날 필지 2개 = 비다필지 (미등기 포함)", async () => {
  const one = { parcelMode: true, parcels: [P({ acquisitionPrice: "100000000", acquisitionArea: "100", transferArea: "100" })] };
  for (const [over, tax] of [[{}, 161_860_000], [{ isUnregistered: true }, 319_910_000]] as const)
    for (const parcels of [{}, one, SAME_DAY]) expect(await det(mk([OTHER, L({ ...over, ...parcels })]))).toBe(tax);
});

describe("CP-6 주택부수토지 × 다필지", () => {
  const HF = { isOneHousehold: true, householdHousingCount: "1" };
  const HOUSE: B = { addressJibun: "서울 강남구 테스트동 5-1", assetKind: "housing", acquisitionCause: "purchase", transferType: "regular", acquisitionDate: "2015-06-01", actualSalePrice: "500,000,000", fixedSalePrice: "500,000,000",
    fixedAcquisitionPrice: "300,000,000", acquisitionArea: "50", transferArea: "50", standardPriceAtTransfer: "500000000", buildingFootprintArea: "40", appurtenantLandZone: "metropolitan_residential", residenceInputMode: "direct", residencePeriodMonthsAsset: "120" };
  const APP = (o: B = {}) => L({ landNature: "appurtenant", ...o });
  it("⑧·⑫ 차단 — 다필지를 끄면 통과", async () => {
    const f = mk([HOUSE, APP(two())], HF);
    const hit = issuesOf(f).find((i) => String(i.message).includes(PARCEL_APPURTENANT_UNSUPPORTED_MESSAGE));
    expect(hit?.field).toContain("landNature");
    const r = await post(await bodyOf(f));
    expect([r.status, r.text.includes(PARCEL_APPURTENANT_UNSUPPORTED_MESSAGE)]).toEqual([400, true]);
  });
  it("안내한 우회 — 필지마다 부수토지 자산으로 나누면 한 장과 같다(25,555,000)", async () => {
    const card = (n: string, area: string, sale: string, acq: string) => APP({ addressJibun: `서울 강남구 테스트동 5-${n}`, acquisitionArea: area, transferArea: area, actualSalePrice: sale, fixedSalePrice: sale, fixedAcquisitionPrice: acq, standardPriceAtTransfer: sale });
    expect(await det(mk([HOUSE, APP()], HF))).toBe(25_555_000);
    expect(await det(mk([HOUSE, card("1", "60", "300000000", "60000000"), card("2", "40", "200000000", "40000000")], HF))).toBe(25_555_000);
  });
  // SR1225-29(Q-15) — 주택도 건물도 없는 묶음의 「부수토지」는 다필지 문구 대신 토지 성격 칸에서 막는다(종전 ⑧ 통과 · 156,740,000).
  //   「독립 나대지」로 바꾸면 종전 세액 그대로다.
  it("묶음에 주택이 없으면 다필지 문구로 막지 않는다 — SR-29 토지 성격 차단 · 독립 나대지면 종전 세액", async () => {
    const msgs = messages(mk([OTHER, APP(two())]));
    expect(msgs.some((m) => m.includes(PARCEL_APPURTENANT_UNSUPPORTED_MESSAGE))).toBe(false);
    expect(msgs.filter((m) => m.includes("독립 나대지"))).toHaveLength(1);
    expect(await det(mk([OTHER, APP({ ...two(), landNature: "standalone" })]))).toBe(156_740_000);
  });
  it("역방향(첫 자산이 주택부수토지)을 API로 직접 보내면 거부 — 주택 둘 이상이면 단위를 만들지 않아 받는다", async () => {
    const base = await bodyOf(mk([HOUSE, APP()], HF));
    const parcels = (await bodyOf(mk([L(two()), OTHER]))).parcels;
    const landFirst = { ...(await bodyOf(mk([L(two()), OTHER]))), landNature: "appurtenant_to_housing", parcels };
    const house = { ...base.companionAssets[0], assetKind: "housing", landNature: undefined, areaM2: undefined, buildingFootprintArea: 40 };
    const r = await post({ ...landFirst, companionAssets: [house] });
    expect([r.status, r.text.includes(PARCEL_APPURTENANT_UNSUPPORTED_MESSAGE)]).toEqual([400, true]);
    const twoHouses = await post({ ...landFirst, companionAssets: [house, { ...house, assetId: "h2" }] });
    expect(twoHouses.text).not.toContain(PARCEL_APPURTENANT_UNSUPPORTED_MESSAGE);
  });
});

it("CP-7 이월과세·부담부증여 × 다필지(둘째) — ⑧·⑫ 같은 문구로 차단", async () => {
  const wire = (await bodyOf(mk([OTHER, L(two())]))) as B;
  for (const [form, api, msg] of [
    [{ acquisitionCause: "carryover_gift" }, { acquisitionCause: "carryover_gift" }, PARCEL_CARRYOVER_UNSUPPORTED_MESSAGE],
    [{ transferType: "burdened_gift" }, { transferType: "burdened_gift" }, PARCEL_BURDENED_GIFT_UNSUPPORTED_MESSAGE],
  ] as const) {
    expect(messages(mk([OTHER, L({ ...two(), ...form })])).some((m) => m === `자산 2: ${msg}`)).toBe(true);
    const r = await post({ ...wire, companionAssets: [{ ...wire.companionAssets[0], ...api }] });
    expect([r.status, r.text.includes(msg)]).toEqual([400, true]);
  }
});

it("CP-8·9 API 직접 — 비토지 · 상속 환산 필지 · 필지 11개는 400 · 빈 목록은 비다필지", async () => {
  const wire = await bodyOf(mk([OTHER, L(two())]));
  const c = wire.companionAssets[0];
  const send = (over: B) => post({ ...wire, companionAssets: [{ ...c, ...over }] });
  const nonLand = await send({ assetKind: "building", landNature: undefined });
  expect([nonLand.status, nonLand.text.includes(PARCELS_LAND_ONLY_MESSAGE)]).toEqual([400, true]);
  const est = { ...c.parcels[0], acquisitionMethod: "estimated", standardPricePerSqmAtAcq: 1_000_000, standardPricePerSqmAtTransfer: 5_000_000 };
  const inherited = await send({ acquisitionCause: "inheritance", parcels: [est, c.parcels[1]] });
  expect([inherited.status, inherited.text.includes("환산취득가액은 쓸 수 없습니다")]).toEqual([400, true]);
  expect((await send({ parcels: Array.from({ length: 11 }, (_, i) => ({ ...c.parcels[0], id: `p${i}` })) })).status).toBe(400);
  const empty = await send({ parcels: [], acquisitionDate: "2015-01-01", fixedAcquisitionPrice: 100_000_000 });
  expect([empty.status, empty.data?.aggregated.determinedTax]).toEqual([200, 161_860_000]);
  // 필지도 취득가액도 없으면 면제되지 않는다
  expect((await send({ parcels: [], fixedAcquisitionPrice: undefined })).status).toBe(400);
});

it("CP-10 지분 분할(축 B) — 둘째 지분만 다필지여도 첫째 지분에 넣은 것과 같다", async () => {
  const share = (n: string, o: B = {}) => L({ ...o, ownershipNumerator: n, ownershipDenominator: "100" });
  const FR = { assetSplitMode: "fractional", contractTotalPrice: "500000000" };
  expect(await det(mk([share("60"), share("40")], FR))).toBe(97_860_000);
  expect(await det(mk([share("60"), share("40", SAME_DAY)], FR))).toBe(97_860_000);
  // 양도 형태는 첫 지분 값이 물건 전체에 적용된다 — 둘째 카드 저장값이 「일반 양도」여도 병합 값(부담부증여)으로 막는다
  expect(messages(mk([share("60", { transferType: "burdened_gift" }), share("40", SAME_DAY)], FR)).some((m) => m.includes(PARCEL_BURDENED_GIFT_UNSUPPORTED_MESSAGE))).toBe(true);
  expect([await det(mk([share("40", two()), share("60")], FR)), await det(mk([share("60"), share("40", two())], FR))]).toEqual([95_812_000, 95_812_000]);
});

it("CP-11 사이드바 — 계산 전에는 계산 전 표시, 계산 뒤에는 확정 금액(첫째·둘째)", async () => {
  for (const pos of [0, 1]) {
    const f = mk(pos ? [OTHER, L(two(EST))] : [L(two(EST)), OTHER]);
    const pick = (result: unknown) => { const r = computeTransferPerAssetSummary(f, result as never).rows[pos]; return [r.acqPrice, r.acqPending, r.expense, r.expensePending]; };
    expect(pick(null)).toEqual([0, true, 0, true]);
    expect(pick(await calc(f))).toEqual([100_000_000, false, 1_800_000, false]);
  }
});

it("CP-12 ⑧ 통과 = ⑫ 통과 — 취득원인 × 필지 방식 × 안분 모드, 필수 칸 비움 포함", async () => {
  const mismatch: string[] = [];
  let passed = 0;
  for (const cause of [{ acquisitionCause: "purchase" }, INH, { acquisitionCause: "gift" }])
    for (const [m, over] of [["실가", {}], ["환산", EST], ["실가 빈칸", { acquisitionPrice: "" }], ["환산 빈칸", { ...EST, standardPricePerSqmAtAcq: "" }]] as const)
      for (const mode of ["actual", "apportioned"]) {
        const f = mk([OTHER, L({ ...two(over), ...cause })], { bundledSaleMode: mode });
        const fe = messages(f).length === 0;
        const api = (await post(await bodyOf(f))).status === 200;
        if (fe && api) passed++;
        if (fe !== api) mismatch.push(`${cause.acquisitionCause} ${m} ${mode} ⑧=${fe} ⑫=${api}`);
      }
  expect(mismatch).toEqual([]);
  expect(passed).toBeGreaterThan(5);
});

it("둘째 자산 필지 오류는 어느 자산인지 밝히고, 첫 자산 문구는 그대로다", () => {
  const bad = L(two({ acquisitionPrice: "" }));
  const second = issuesOf(mk([OTHER, bad])).find((i) => String(i.message).includes("필지 1"));
  expect(second?.message).toBe("자산 2: 필지 1: 취득가액을 입력하세요.");
  expect([second?.assetIndex, second?.field]).toEqual([1, "parcels.0.acquisitionPrice"]);
  expect(messages(mk([bad, OTHER]))).toContain("필지 1: 취득가액을 입력하세요.");
});

it("CP-13 비사업용 정밀판정 — 다필지여도 비다필지와 같다(종전: 판정이 버려져 169,670,000)", async () => {
  const D = { isNonBusinessLand: true, nblUseDetailedJudgment: true, nblLandType: "other_land", nblZoneType: "general_residential", nblOtherHasBuilding: true, nblOtherPropertyTaxType: "separate",
    nblOtherBuildingValue: "50000000", nblOtherLandValue: "400000000", nblOtherStateHistoryMode: "unchanged" };
  for (const [floor, tax] of [["100", 161_860_000], ["5", 163_240_000]] as const)
    for (const parcels of [{}, SAME_DAY]) {
      const a = L({ ...D, nblOtherBuildingFloorArea: floor, ...parcels });
      expect([await det(mk([a, OTHER])), await det(mk([OTHER, a]))]).toEqual([tax, tax]);
    }
});

it("CP-17 비사업용 × 양도 시기 — 단건·첫째·둘째 모두 비다필지와 같다(종전 다필지: 2015년 단건 전량 113,800,000 · 2026년 단건 80% 122,620,000)", async () => {
  const PART = { isNonBusinessLand: true, nblUseDetailedJudgment: true, nblLandType: "other_land", nblZoneType: "general_residential", nblOtherHasBuilding: true, nblOtherPropertyTaxType: "separate",
    nblOtherBuildingValue: "50000000", nblOtherLandValue: "400000000", nblOtherStateHistoryMode: "unchanged", nblOtherBuildingFloorArea: "5" };
  const other = { ...OTHER, acquisitionDate: "2004-01-01" };
  for (const [transferDate, acquisitionDate, over, single, bundled] of [
    ["2015-06-01", "2003-01-01", { isNonBusinessLand: true }, 171_400_000, 205_500_000],
    ["2015-06-01", "2003-01-01", PART, 141_220_000, 188_080_000],
    ["2016-06-01", "2003-01-01", { isNonBusinessLand: true }, 171_400_000, 205_500_000],
    ["2016-06-01", "2003-01-01", PART, 141_220_000, 188_080_000],
    ["2026-02-16", "2015-01-01", PART, 107_884_000, 155_640_000],
  ] as const) {
    const post200 = async (f: TransferFormData) => { const r = await post(await bodyOf(f)); expect(r.status, r.text.slice(0, 300)).toBe(200); return r.data; };
    for (const parcels of [{}, two({ acquisitionDate }, { acquisitionDate })]) {
      const a = L({ ...over, ...parcels, acquisitionDate });
      const o = { transferDate, filingDate: "" };
      expect((await post200(mk([a], { ...o, contractTotalPrice: "500000000" }))).result.determinedTax).toBe(single);
      for (const assets of [[a, other], [other, a]]) expect((await post200(mk(assets, o))).aggregated.determinedTax).toBe(bundled);
    }
  }
});

it("CP-14 §69 자경감면 — 편입일 부분감면 포함, 첫째 = 둘째", async () => {
  const INC = { useSelfFarmingIncorporation: true, selfFarmingIncorporationDate: "2024-02-14", selfFarmingIncorporationZone: "residential", selfFarmingIncorporationLocation: "metro_or_city",
    selfFarmingStandardPriceAtIncorporation: "300000000", selfFarmingStandardPriceAtAcquisition: "100000000", selfFarmingStandardPriceAtTransfer: "500000000" };
  for (const [extra, same, split] of [[{}, 61_860_000, 56_740_000], [INC, 108_079_042, 105_397_097]] as const) {
    const a = (p: B) => L({ reductions: [{ type: "self_farming", farmingYears: "10", ...extra }], ...p });
    expect(await det(mk([OTHER, a({})]))).toBe(same);
    expect(await det(mk([OTHER, a(SAME_DAY)]))).toBe(same);
    expect([await det(mk([a(two()), OTHER])), await det(mk([OTHER, a(two())]))]).toEqual([split, split]);
  }
});

it("CP-15 토지 세율 수동 지정 — 둘째 자산에만 있는 칸도 다필지에서 버려지지 않는다", async () => {
  for (const [m, tax] of [["shortTermHousing70", 257_510_000], ["shortTerm60", 226_560_000], ["progressive", 161_860_000]] as const)
    for (const parcels of [{}, SAME_DAY]) expect(await det(mk([OTHER, L({ ...parcels, manualHoldingPeriodOverride: m })]))).toBe(tax);
});

describe("CP-3b 토글을 켜기 전에 넣은 자산 단위 값은 전송되지 않는다 — 깨끗한 폼과 같은 요청", () => {
  const PURCHASE: [string, B][] = [
    ["취득가액", { fixedAcquisitionPrice: "450,000,000" }], ["환산", { useEstimatedAcquisition: true }], ["감정가액", { isAppraisalAcquisition: true }], ["매매사례가액", { isSalesCaseAcquisition: true, similarSalesValue: "90000000" }],
    ["취득시 기준시가", { standardPriceAtAcq: "400000000" }], ["자본적 지출", { capitalExpenditure: "77000000" }], ["양도비", { transferExpense: "5000000" }], ["이전 형식 필요경비", { directExpenses: "3000000" }],
  ];
  const INHERITED: [string, B][] = [
    ["상속 평가액", { fixedAcquisitionPrice: "450,000,000", inheritanceValuationMethod: "market_value" }],
    ["상속 보충적 평가", { inheritanceValuationMethod: "supplementary", standardPriceAtAcq: "400000000", publishedValueAtInheritance: "400000000" }],
  ];
  const wireOf = async (over: B) => (await bodyOf(mk([OTHER, L({ assetId: "a2", ...over })]))).companionAssets[0];
  it.each(PURCHASE)("매매 — %s", async (_n, stale) => {
    expect(await wireOf({ ...two(), ...stale })).toEqual(await wireOf({ ...two(), fixedAcquisitionPrice: "" }));
  });
  it.each(INHERITED)("상속 — %s", async (_n, stale) => {
    const wire = await wireOf({ ...SAME_DAY, ...INH, ...stale });
    expect(wire.parcels).toHaveLength(2);
    expect(wire.inheritanceValuation).toBeUndefined();
    expect(wire.inheritedAcquisition).toBeUndefined();
    expect(wire.fixedAcquisitionPrice).toBeUndefined();
  });
});

it("CP-18 비사업용 중과 배제도 필지별 — 첫째 = 둘째 = 필지를 자산 2장으로(종전 156,740,000: 2015년 필지까지 배제)", async () => {
  const N = { isNonBusinessLand: true };
  const asset = L({ ...N, ...two() });
  const lots = [L({ ...N, actualSalePrice: "300,000,000", fixedSalePrice: "300,000,000", fixedAcquisitionPrice: "60,000,000", acquisitionArea: "60", transferArea: "60", standardPriceAtTransfer: "300000000" }),
    L({ ...N, addressJibun: "서울 강남구 테스트동 5-2", acquisitionDate: "2010-01-01", actualSalePrice: "200,000,000", fixedSalePrice: "200,000,000", fixedAcquisitionPrice: "40,000,000", acquisitionArea: "40", transferArea: "40", standardPriceAtTransfer: "200000000" })];
  const other = { ...OTHER, ...N };
  const [first, second, cards] = [await det(mk([asset, other])), await det(mk([other, asset])), await det(mk([...lots, other]))];
  expect([first, second]).toEqual([cards, cards]);
  expect(first).toBe(170_170_000); // (187,200,000 + 160,000,000 − 2,500,000) × 50% − 25,940,000 + 112,000,000 × 35% − 15,440,000
});

it("CP-16 다필지를 켠 토지를 주택으로 바꾼 둘째 자산 — 공익수용 환산의 보상액을 ⑧이 요구한다(토글 잔재면 통과했다)", () => {
  const land = L({ ...two(), transferCause: "public_expropriation", expropriationNoticeDate: "2025-01-01", useEstimatedAcquisition: true, standardPriceAtAcq: "100000000", fixedAcquisitionPrice: "" });
  const asks = (a: B) => messages(mk([OTHER, a], { householdHousingCount: "1" })).some((m) => m.includes("보상액 총액"));
  expect(asks({ ...land, assetKind: "housing", ...parcelModeResetPatchForAssetKind(land as never, "housing") })).toBe(true);
  expect(asks({ ...land, assetKind: "housing" })).toBe(false); // 잔재가 남은 폼 — 전환 patch가 필요한 이유
});
