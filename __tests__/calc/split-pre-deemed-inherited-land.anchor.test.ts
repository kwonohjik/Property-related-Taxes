/**
 * anchor — 배율 분리(한도 내·한도 초과 두 카드) × 상속·증여 토지 취득가액(소령 §163⑨) 이중 공제 (V-17).
 *
 * 계획서 docs/00-pm/split-pre-deemed-inherited-land-double-deduction.plan.md §7 (T-1~T-11).
 * 화면 경로: ⑧ `validateStepDetailed` → ④ `callTransferTaxAPI`(fetch 본문 가로챔) → route → 사이드바. 세율 mock.
 *
 * 한 필지를 면적으로 두 카드로 나누면, 취득가액(①②③ 중 자산 전체 기준으로 채택한 값)과 개산공제(§163⑥)도
 * 면적 비율로 나뉘어 두 카드 합 = 한 필지 값이어야 한다. 종전에는 카드마다 자산 전체 값을 공제했다.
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
import { CARRYOVER_DEFAULTS } from "@/lib/stores/calc-wizard-asset-carryover";
import { buildGbExpenseFormula } from "@/components/calc/results/transfer/DetailedStatementFormulaBuilders";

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
  const d = json.data as Body;
  const props = d.aggregated.properties as Body[];
  const within = props.find((p) => String(p.propertyId).endsWith("__appurtenant"));
  const excess = props.find((p) => String(p.propertyId).endsWith("__excess"));
  const side = computeTransferPerAssetSummary(f, d as never).rows[1];
  return { d, props, within, excess, side, tax: d.aggregated.determinedTax as number };
}

const HOUSE: A = {
  addressJibun: "서울 강남구 테스트동 1-1", assetKind: "housing", acquisitionCause: "purchase", transferType: "regular", acquisitionDate: "2015-06-01",
  actualSalePrice: "500,000,000", fixedSalePrice: "500,000,000", fixedAcquisitionPrice: "300,000,000", standardPriceAtTransfer: "500000000",
  buildingFootprintArea: "100", appurtenantLandZone: "metropolitan_residential",
};
/** 정착면적 100㎡ × 3배 = 한도 300㎡ — 600㎡면 한도 내 300㎡ · 초과 300㎡(면적 비율 1/2) */
const LAND = (o: A = {}): A => ({
  addressJibun: "서울 강남구 테스트동 5-1", assetKind: "land", landNature: "appurtenant", acquisitionCause: "purchase", transferType: "regular", acquisitionDate: "2010-06-01",
  actualSalePrice: "500,000,000", fixedSalePrice: "500,000,000", fixedAcquisitionPrice: "200,000,000", acquisitionArea: "600", transferArea: "600", standardPriceAtTransfer: "500000000", ...o,
});
const AREA = (m2: string): A => ({ acquisitionArea: m2, transferArea: m2 });
const INH = (date: string, val: string, o: A = {}): A => ({
  acquisitionCause: "inheritance", inheritanceAssetKind: "land", acquisitionDate: date, inheritanceStartDate: date, decedentAcquisitionDate: "1970-01-01",
  publishedValueAtInheritance: val, fixedAcquisitionPrice: "", ...o,
});
const GIFT = (date: string, val: string): A => ({ acquisitionCause: "gift", inheritanceAssetKind: "land", acquisitionDate: date, fixedAcquisitionPrice: val });
const GRADE = { pre1990Enabled: true, pre1990PricePerSqm_1990: "200000", pre1990Grade_current: "150", pre1990Grade_prev: "150", pre1990Grade_atAcq: "120", pre1990GradeMode: "number" };
const PRE_PURCHASE = (std: string): A => ({
  acquisitionDate: "1985-01-01", preDeemedOriginalAcquisitionDate: "1984-06-01", preDeemedActualPrice: "100,000,000",
  useEstimatedAcquisition: true, fixedAcquisitionPrice: "", standardPriceAtAcq: std, pre1990Enabled: false,
});
const EST = (std: string, o: A = {}) => LAND({ useEstimatedAcquisition: true, fixedAcquisitionPrice: "", standardPriceAtAcq: std, ...o });

/** 배우자등 이월과세(§97의2) — 증여자 취득가액 모름 → 증여자 취득시 기준시가로 환산(시나리오 A 필요경비 = 개산공제) */
const CARRY_EST = (std: string, o: A = {}): A => ({
  acquisitionCause: "carryover_gift", acquisitionDate: "2022-06-01", fixedAcquisitionPrice: "",
  carryover: {
    ...CARRYOVER_DEFAULTS, giftRegistryDate: "2022-06-01", donorAcquisitionDate: "2010-06-01", useEstimatedAcquisition: true, estimationMode: "general",
    donorStandardPriceAtAcquisition: std, donorStandardPriceAtTransfer: "500000000", giftDateValuation: "400000000", giftTaxAmount: "0", donorRelation: "spouse", donorSameHousehold: "no",
  },
  ...o,
});

/** T-10 — 카드마다 양도가액 − 취득가액 − 필요경비 = 양도차익, 필요경비 ≥ 0 */
function expectCardIdentity(cards: Body[]) {
  for (const c of cards) {
    expect(c.transferPrice - c.acquisitionPrice - c.necessaryExpense, String(c.propertyId)).toBe(c.transferGain);
    expect(c.necessaryExpense, String(c.propertyId)).toBeGreaterThanOrEqual(0);
  }
}

describe("V-17 배율 분리 × 상속·증여 토지 취득가액 — 두 카드 합 = 한 필지 값", () => {
  it("대조 S0 매매 2010 실가 2억 — 121,060,000", async () => {
    const r = await run(mk([HOUSE, LAND()]));
    expect(r.tax).toBe(121_060_000);
    expect(r.within!.acquisitionPrice + r.excess!.acquisitionPrice).toBe(200_000_000);
  });

  it("T-1 S1 상속 2010 ① 2억 — 카드 각 1억 · 사이드바 2억 · 결정세액 = S0", async () => {
    const r = await run(mk([HOUSE, LAND(INH("2010-06-01", "200000000"))]));
    expect(r.tax).toBe(121_060_000);
    expect(r.within!.acquisitionPrice).toBe(100_000_000);
    expect(r.excess!.acquisitionPrice).toBe(100_000_000);
    expect(r.side.acqPrice).toBe(200_000_000);
    expect(r.side.expense).toBe(0);
    // Q-4 — echo도 카드 몫이고, 자산 전체 값과 면적 비율을 함께 남긴다
    for (const [c, area] of [[r.within!, 300], [r.excess!, 300]] as const) {
      expect(c.inheritedAcquisitionDetail.acquisitionPrice).toBe(100_000_000);
      expect(c.inheritedAcquisitionDetail.areaSplit).toMatchObject({ wholeAcquisitionPrice: 200_000_000, cardAreaM2: area, totalAreaM2: 600 });
    }
    expectCardIdentity([r.within!, r.excess!]);
  });

  it("T-2 S2 증여 2010 ① 2억 — 121,060,000", async () => {
    const r = await run(mk([HOUSE, LAND(GIFT("2010-06-01", "200,000,000"))]));
    expect(r.tax).toBe(121_060_000);
    expect(r.within!.acquisitionPrice + r.excess!.acquisitionPrice).toBe(200_000_000);
    expectCardIdentity([r.within!, r.excess!]);
  });

  it("T-3 S3 상속 1980 ① 5천만 — 163,060,000 · S4 증여 1980도 같다", async () => {
    const r = await run(mk([HOUSE, LAND(INH("1980-05-01", "50000000"))]));
    expect(r.tax).toBe(163_060_000);
    expect(r.within!.acquisitionPrice).toBe(25_000_000);
    expectCardIdentity([r.within!, r.excess!]);
    const g = await run(mk([HOUSE, LAND(GIFT("1980-05-01", "50,000,000"))]));
    expect(g.tax).toBe(163_060_000);
  });

  it("T-3 S3i 상속 1980 ① 5천만 + 부대비용 300만 — 162,220,000 · 카드 26,500,000", async () => {
    const r = await run(mk([HOUSE, LAND(INH("1980-05-01", "50000000", { inheritanceIncidentalCost: "3,000,000" }))]));
    expect(r.tax).toBe(162_220_000);
    expect(r.within!.acquisitionPrice).toBe(26_500_000);
    expect(r.excess!.acquisitionPrice).toBe(26_500_000);
    expectCardIdentity([r.within!, r.excess!]);
  });

  it("T-4 S10 ② §164④ 채택 — 169,271,688 · 카드 13,907,700", async () => {
    const r = await run(mk([HOUSE, LAND(INH("1980-05-01", "1", GRADE))]));
    expect(r.tax).toBe(169_271_688);
    expect(r.within!.acquisitionPrice).toBe(13_907_700);
    expect(r.excess!.acquisitionPrice).toBe(13_907_700);
    expect(r.within!.inheritedAcquisitionDetail.preDeemedBreakdown.selectedMethod).toBe("sec164");
    expectCardIdentity([r.within!, r.excess!]);
  });

  it("T-5 S11 ③ 환산 채택 — 172,090,960 · 카드 17,384,625 · 개산공제 각 417,231", async () => {
    const r = await run(mk([HOUSE, LAND(INH("1980-05-01", "1", { ...GRADE, standardPriceAtTransfer: "300000000" }))]));
    expect(r.tax).toBe(172_090_960);
    expect(r.within!.inheritedAcquisitionDetail.preDeemedBreakdown.selectedMethod).toBe("converted");
    for (const c of [r.within!, r.excess!]) {
      expect(c.acquisitionPrice).toBe(17_384_625);
      expect(c.necessaryExpense).toBe(417_231);
    }
    expectCardIdentity([r.within!, r.excess!]);
  });

  it("T-6 S9c 의제취득일 전 매수 ② 실가 — 148,664,760", async () => {
    const r = await run(mk([HOUSE, LAND(PRE_PURCHASE("50000000"))]));
    expect(r.tax).toBe(148_664_760);
    expectCardIdentity([r.within!, r.excess!]);
  });

  it("T-6 S9 의제취득일 전 매수 — 자산 전체로 비교해 ① 채택 · 119,380,000(= E0)", async () => {
    const r = await run(mk([HOUSE, LAND(PRE_PURCHASE("200000000"))]));
    expect(r.tax).toBe(119_380_000);
    for (const c of [r.within!, r.excess!]) {
      expect(c.acquisitionPrice).toBe(100_000_000);
      expect(c.necessaryExpense).toBe(3_000_000);
    }
  });

  it("T-7 E1 매매 환산 600㎡ — 개산공제 합 6,000,000 · 119,380,000(= E0)", async () => {
    const r = await run(mk([HOUSE, EST("200000000")]));
    expect(r.tax).toBe(119_380_000);
    expect(r.within!.necessaryExpense + r.excess!.necessaryExpense).toBe(6_000_000);
    expect(r.side.expense).toBe(6_000_000);
    expectCardIdentity([r.within!, r.excess!]);
  });

  it("T-7 감정 600㎡(V-7) — 개산공제 합 = 취득시 기준시가 1억 × 3% = 3,000,000", async () => {
    const r = await run(mk([HOUSE, LAND({ isAppraisalAcquisition: true, fixedAcquisitionPrice: "150,000,000", standardPriceAtAcq: "100000000" })]));
    expect(r.within!.acquisitionPrice + r.excess!.acquisitionPrice).toBe(150_000_000);
    expect(r.within!.necessaryExpense + r.excess!.necessaryExpense).toBe(3_000_000);
    expectCardIdentity([r.within!, r.excess!]);
  });

  it("대조 E0 매매 환산 300㎡(분리 없음) — 119,380,000 · 대조 S8 상속 2010 300㎡ — 121,060,000", async () => {
    const e0 = await run(mk([HOUSE, EST("200000000", AREA("300"))]));
    expect(e0.tax).toBe(119_380_000);
    expect(e0.within).toBeUndefined();
    const s8 = await run(mk([HOUSE, LAND(INH("2010-06-01", "200000000", AREA("300")))]));
    expect(s8.tax).toBe(121_060_000);
  });

  it("T-9 합 보존 — ① 2억 · 450㎡(초과 비율 1/3) · 나머지는 한도 내 카드", async () => {
    const r = await run(mk([HOUSE, LAND(INH("2010-06-01", "200000000", AREA("450")))]));
    // 초과 = floor(200,000,000 × 1/3) = 66,666,666 · 한도 내 = 나머지 133,333,334
    expect(r.excess!.acquisitionPrice).toBe(66_666_666);
    expect(r.within!.acquisitionPrice).toBe(133_333_334);
    expect(r.excess!.inheritedAcquisitionDetail.acquisitionPrice).toBe(66_666_666);
    expect(r.within!.inheritedAcquisitionDetail.acquisitionPrice).toBe(133_333_334);
    expectCardIdentity([r.within!, r.excess!]);
  });

  it("T-11 개산공제 합 보존 — E2 900㎡ · 기준시가 123,456,789 · 한 필지 공제액 3,703,703", async () => {
    const r = await run(mk([HOUSE, EST("123456789", AREA("900"))]));
    expect(r.within!.necessaryExpense).toBe(1_234_568);
    expect(r.excess!.necessaryExpense).toBe(2_469_135);
    expect(r.tax).toBe(141_455_063);
    expectCardIdentity([r.within!, r.excess!]);
  });

  /**
   * T-12 이월과세 × 배율 분리 × 증여자 환산 — 시나리오 A의 개산공제도 한 필지 공제액의 카드 몫이다(Q-6 a가 이 경로에도 닿는다).
   * 명세서 자산별 필요경비 줄은 「한 필지 개산공제 × (이 카드 ㎡) / (필지 전체 ㎡)」로 적어 적힌 값이 성립해야 한다
   * (종전: 「개산공제 3,000,000 = 취득시 기준시가 200,000,000 × 3%」 — 우변이 6,000,000이라 거짓 등식).
   */
  it("T-12 이월과세 증여자 환산 600㎡ — 카드 개산공제 3,000,000씩 · 결정세액 = 분리 없는 300㎡ · 명세서 등식 성립", async () => {
    const r = await run(mk([HOUSE, LAND(CARRY_EST("200000000"))]));
    const c0 = await run(mk([HOUSE, LAND(CARRY_EST("200000000", AREA("300")))]));
    expect(c0.within).toBeUndefined();
    expect(r.tax).toBe(c0.tax);
    expect(r.tax).toBe(119_380_000);
    for (const c of [r.within!, r.excess!]) {
      expect(c.carryoverTaxationDetail.adoptedScenario).toBe("A");
      expect(c.necessaryExpense).toBe(3_000_000);
      expect(c.carryoverTaxationDetail.scenarioA.lumpDeductionAreaSplit).toEqual({ wholeDeduction: 6_000_000, cardAreaM2: 300, totalAreaM2: 600, part: c === r.within ? "appurtenant" : "excess" });
      expect(buildGbExpenseFormula(c as never, undefined, undefined)).toBe(
        "개산공제 3,000,000 = 한 필지 개산공제 6,000,000 × (이 카드 300㎡) / (필지 전체 600㎡) — 한 필지 개산공제 = 취득시 기준시가 200,000,000 × 3% (시행령 §163⑥)",
      );
    }
    expect(r.side.expense).toBe(6_000_000);
    expectCardIdentity([r.within!, r.excess!]);
    // 분리 없는 카드는 종전 등식 그대로(몫 echo 없음)
    const one = c0.props.find((p) => p.carryoverTaxationDetail)!;
    expect(one.carryoverTaxationDetail.scenarioA.lumpDeductionAreaSplit).toBeUndefined();
    expect(buildGbExpenseFormula(one as never, undefined, undefined)).toBe("개산공제 6,000,000 = 취득시 기준시가 200,000,000 × 3% — 시행령 §163⑥");
  });

  it("T-12b 이월과세 증여자 환산 합 보존 — 900㎡ · 기준시가 123,456,789 · 한 필지 3,703,703", async () => {
    const r = await run(mk([HOUSE, LAND(CARRY_EST("123456789", AREA("900")))]));
    expect(r.within!.necessaryExpense).toBe(1_234_568);
    expect(r.excess!.necessaryExpense).toBe(2_469_135);
    for (const c of [r.within!, r.excess!]) {
      expect(c.carryoverTaxationDetail.scenarioA.lumpDeductionAreaSplit.wholeDeduction).toBe(3_703_703);
    }
    expect(buildGbExpenseFormula(r.excess as never, undefined, undefined)).toBe(
      "개산공제 2,469,135 = 한 필지 개산공제 3,703,703 × (이 카드 600㎡) / (필지 전체 900㎡) — 한 필지 개산공제 = 취득시 기준시가 123,456,789 × 3% (시행령 §163⑥)",
    );
    expectCardIdentity([r.within!, r.excess!]);
  });
});
