/**
 * anchor — 연간 합산(다건)이 다필지 토지(「소득세법」 §114⑦)·가업상속 자산(§97의2④)을 계산한다 (계획서 `docs/00-pm/multi-open-five-blocked-types.plan.md` PR-1).
 *
 * 종전: ⑧·⑫가 「단건 계산기에서만 지원」으로 막았다. 차단만 풀면 다필지 산출세액이 95,988,000 대신 225,090,000이 된다(자산 단위 칸으로 계산).
 * 폼 → ④(`buildMultiItemPayload`) → ⑫ → ⑭ → 합산 엔진, 시드 세율. 대조는 단건 route와 「함께 양도」 route다.
 */
import { NextRequest } from "next/server";
import { afterEach, describe, expect, it, vi } from "vitest";

vi.mock("@/lib/db/tax-rates", async (importOriginal) => {
  const actual = await importOriginal<typeof import("@/lib/db/tax-rates")>();
  return { ...actual, preloadTaxRates: vi.fn(async (_t: unknown, d: Date) => actual.loadFallbackTransferRates(d)) };
});
vi.mock("@/lib/api/rate-limit", () => ({
  checkRateLimit: vi.fn(() => ({ allowed: true, limit: 999, remaining: 999, resetAt: 0 })),
  getClientIp: () => "127.0.0.1",
  shouldBypassRateLimit: () => true,
}));

import { POST } from "@/app/api/calc/transfer/route";
import { POST as MULTI_POST } from "@/app/api/calc/transfer/multi/route";
import { toMultiEngineItem } from "@/app/api/calc/transfer/multi/route-property-input";
import { checkRealEstateRecalc, recalcRealEstate } from "@/lib/calc/cross-104-5-recalc";
import { MULTI_GB_FAMILY_BUSINESS_UNSUPPORTED_MESSAGE } from "@/lib/calc/multi-transfer-support-messages";
import { buildMultiItemPayload } from "@/lib/calc/multi-transfer-tax-api";
import { isPropertyReady, validateMultiSupportedMode } from "@/lib/calc/multi-transfer-tax-validate";
import { PARCEL_FAMILY_BUSINESS_UNSUPPORTED_MESSAGE } from "@/lib/calc/parcel-family-business-scope";
import { buildTransferTaxRequestBody } from "@/lib/calc/transfer-tax-api";
import { collectStepIssues } from "@/lib/calc/transfer-tax-validate";
import { makeDefaultAsset } from "@/lib/stores/calc-wizard-asset-factory";
import { createDefaultTransferFormData, type TransferFormData } from "@/lib/stores/calc-wizard-store";

/* eslint-disable @typescript-eslint/no-explicit-any */
type J = any;

const DATE = "2026-06-10";
const LAND = {
  assetKind: "land", landNature: "standalone", acquisitionCause: "purchase", acquisitionDate: "2015-01-01", addressJibun: "강원 원주시 1-1", regionCode: "5113010100",
  acquisitionArea: "200", transferArea: "200", residenceInputMode: "direct", residencePeriodMonthsAsset: "0", reductions: [],
};
const parcel = (id: string, o: J = {}) => ({
  id, acquisitionDate: "2015-01-01", acquisitionMethod: "actual", acquisitionPrice: "200000000", acquisitionArea: "100", transferArea: "100",
  standardPricePerSqmAtAcq: "1000000", standardPricePerSqmAtTransfer: "2000000", expenses: "0", capitalExpenditure: "3000000", transferExpense: "0",
  useDayAfterReplotting: false, replottingConfirmDate: "", useExchangeLandReduction: false, entitlementArea: "", allocatedArea: "", priorLandArea: "",
  compensationPerSqm: "", compensationBasisStdPrice: "", ...o,
});
const PARCELS = (o: J = {}, second: J = {}) => ({ ...LAND, parcelMode: true, parcels: [parcel("a"), parcel("b", second)], fixedAcquisitionPrice: "", actualSalePrice: "800000000", ...o });
const FB_INPUT = {
  decedentAcquisitionPrice: 200_000_000, inheritanceMarketValue: 1_000_000_000, fbDeductionAppliedRate: 1 / 3, inheritanceDate: "2020-01-01",
  fbRateBasis: { kind: "deduction_ratio", deductionAmount: 40_000_000_000, businessEstateValue: 120_000_000_000 },
};
const FB = (o: J = {}) => ({
  ...LAND, acquisitionCause: "inheritance", acquisitionDate: "2020-01-01", inheritanceStartDate: "2020-01-01", decedentAcquisitionDate: "2005-01-01",
  inheritanceAssetKind: "land", publishedValueAtInheritance: "1000000000", fixedAcquisitionPrice: "1000000000", actualSalePrice: "2000000000", familyBusinessInheritance: FB_INPUT, ...o,
});
/** 2014-01-01 5천만원 취득 · 1억원 양도 토지 — 양도소득금액 38,000,000(12년 24%) */
const PLAIN = { ...LAND, acquisitionDate: "2014-01-01", fixedAcquisitionPrice: "50000000", actualSalePrice: "100000000", acquisitionArea: "100", transferArea: "100", standardPricePerSqmAtTransfer: "500000", addressJibun: "강원 원주시 3-7" };
const FARMING = { type: "self_farming", farmingYears: "10" };
const EXPRO = (cash: string) => ({ type: "public_expropriation", expropriationCash: cash, expropriationBond: "0", expropriationBondHoldingYears: "none", expropriationApprovalDate: "2025-01-02" });
const HOUSE_FB = FB({ assetKind: "housing", landNature: undefined, inheritanceAssetKind: "house_individual", standardPriceAtTransfer: "900000000", surchargeReliefHouse: "" });

const formOf = (assets: J[], o: J = {}) =>
  ({
    ...createDefaultTransferFormData(), transferDate: DATE, filingDate: "", isOneHousehold: false, householdHousingCount: assets[0].assetKind === "housing" ? "1" : "0",
    bundledSaleMode: "actual", assetSplitMode: "companion", totalTransferExpense: "0", householdNoOtherHousesConfirmed: true, householdNoPresaleRightsConfirmed: true,
    contractTotalPrice: String(assets.reduce((s, a) => s + Number(a.actualSalePrice), 0)),
    assets: assets.map((a, i) => ({ ...makeDefaultAsset(i + 1), assetId: `A${i + 1}`, ...a })), ...o,
  }) as unknown as TransferFormData;
const PENALTY = { enablePenalty: true, filingType: "none", penaltyReason: "normal", paymentDeadline: "2026-08-31", actualPaymentDate: "2026-12-31" };

const post = async (handler: typeof POST, url: string, body: unknown) => {
  const res = await handler(new NextRequest(`http://localhost${url}`, { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(body) }));
  return { status: res.status, json: (await res.json()) as J };
};
const single = async (f: TransferFormData) => {
  const r = await post(POST, "/api/calc/transfer", buildTransferTaxRequestBody(f));
  expect(r.status, JSON.stringify(r.json).slice(0, 400)).toBe(200);
  return (r.json.data.result ?? r.json.data.aggregated) as J;
};
const multiRaw = (forms: TransferFormData[], used = 0, amendment = false) =>
  post(MULTI_POST as typeof POST, "/api/calc/transfer/multi", {
    taxYear: 2026, annualBasicDeductionUsed: used,
    properties: forms.map((f, i) => ({ propertyId: `p${i + 1}`, propertyLabel: `양도 ${i + 1}번`, ...buildMultiItemPayload(f, amendment) })),
  });
const multi = async (forms: TransferFormData[], used = 0) => {
  const r = await multiRaw(forms, used);
  expect(r.status, JSON.stringify(r.json).slice(0, 400)).toBe(200);
  return r.json.data as J;
};
/** 산출 · 감면 · 결정 · 지방소득세 · 농특세 · 총세액(가산세 포함) */
const money = (r: J) => [r.calculatedTax, r.reductionAmount, r.determinedTax, r.localIncomeTax, r.ruralSpecialTax ?? r.ruralSurtax ?? 0, r.totalTax];

const SAMPLES: [string, J, number][] = [
  ["다필지", PARCELS(), 95_988_000],
  ["다필지 · 취득 시기 다름(단기 필지)", PARCELS({}, { acquisitionDate: "2025-03-01", acquisitionPrice: "300000000" }), 76_250_800],
  ["다필지 · 한 필지 환산", PARCELS({}, { acquisitionMethod: "estimated", acquisitionPrice: "" }), 95_988_000],
  ["다필지 · 비사업용", PARCELS({ isNonBusinessLand: true }), 126_470_000],
  ["다필지 · 자경농지 감면", PARCELS({ reductions: [FARMING] }), 95_988_000],
  ["다필지 · 공익수용 감면(농특세)", PARCELS({ transferCause: "public_expropriation", expropriationNoticeDate: "2025-01-02", reductions: [EXPRO("800000000")] }), 95_988_000],
  ["다필지 · 양도차손", PARCELS({ actualSalePrice: "300000000" }), 0],
  ["가업상속 토지", FB(), 385_935_000],
  ["가업상속 토지 · 자경농지 감면", FB({ reductions: [FARMING] }), 385_935_000],
  ["가업상속 주택", HOUSE_FB, 385_935_000],
];

describe("PF-1 연간 합산 1건 = 단건", () => {
  it.each(SAMPLES)("%s — 기본 · 기사용 공제 100만원 · 가산세", async (_n, asset, calculatedTax) => {
    const f = formOf([asset]);
    expect([0, 1, 2, 3, 4].flatMap((s) => collectStepIssues(s, f).map((i) => i.message))).toEqual([]);
    expect(validateMultiSupportedMode(f)).toBeNull();
    const s = await single(f);
    expect(s.calculatedTax).toBe(calculatedTax);
    expect(money(await multi([f]))).toEqual(money(s));
    const used = { ...f, annualBasicDeductionUsed: "1000000" };
    expect(money(await multi([used], 1_000_000))).toEqual(money(await single(used)));
    const late = { ...f, ...PENALTY } as TransferFormData;
    const lateSingle = await single(late);
    expect(money(await multi([late]))).toEqual(money(lateSingle));
    if (s.determinedTax > 0) expect(lateSingle.totalTax).toBeGreaterThan(s.totalTax); // 가산세가 실제로 붙은 시료인가
  });
  it("공익수용 시료는 농특세가 나온다(농특세 축의 구별력)", async () => {
    expect((await multi([formOf([SAMPLES[5][1]])])).ruralSurtax).toBeGreaterThan(0);
  });
});

describe("PF-2 연간 합산 2건 = 함께 양도(같은 날)", () => {
  it.each(SAMPLES)("%s + 차익 5천만원 토지", async (_n, asset) => {
    expect(money(await multi([formOf([asset]), formOf([PLAIN])]))).toEqual(money(await single(formOf([asset, PLAIN]))));
  });
});

describe("PF-3 다른 날 양도 · 둘 다 차익", () => {
  it("다필지(6월) + 토지(2월) — (307,320,000 + 38,000,000 − 2,500,000) × 40% − 25,940,000 · 공제는 먼저 판 토지에서(§103②)", async () => {
    const r = await multi([formOf([PARCELS()]), formOf([PLAIN], { transferDate: "2026-02-10" })]);
    expect(r.calculatedTax).toBe(111_188_000);
    const of = (id: string) => r.properties.find((p: J) => p.propertyId === id);
    expect([of("p1").incomeAfterOffset, of("p2").incomeAfterOffset]).toEqual([307_320_000, 38_000_000]);
    expect([of("p1").allocatedBasicDeduction, of("p2").allocatedBasicDeduction]).toEqual([0, 2_500_000]);
  });
});

describe("PF-4 결과 행", () => {
  it("다필지 — 취득가액 4억 · 필요경비 600만원 · 필지별 내역 2건 (종전 직접 API: 0 / 406,000,000)", async () => {
    const [p] = (await multi([formOf([PARCELS()])])).properties;
    expect(p).toMatchObject({ acquisitionPrice: 400_000_000, necessaryExpense: 6_000_000, transferGain: 394_000_000 });
    expect(p.parcelDetails).toHaveLength(2);
  });
  it("가업상속 — 의제 취득가액 733,333,332 · 상세가 실린다", async () => {
    const [p] = (await multi([formOf([FB()])])).properties;
    expect(p.acquisitionPrice).toBe(733_333_332);
    expect(p.familyBusinessDetail).toBeDefined();
  });
});

describe("PF-5 경계", () => {
  it("신고서 단위 수정신고면 건별 가산세를 싣지 않는다(G-28)", () => {
    const f = formOf([PARCELS()], PENALTY);
    expect(Object.keys(buildMultiItemPayload(f, false))).toEqual(expect.arrayContaining(["filingPenaltyDetails", "delayedPaymentDetails"]));
    const keys = Object.keys(buildMultiItemPayload(f, true));
    for (const k of ["filingPenaltyDetails", "delayedPaymentDetails", "amendment"]) expect(keys).not.toContain(k);
  });
  it("다필지 × 가업상속은 단건 ⑧이 계속 막는다 — 건별 완성 판정도 같다", () => {
    const f = formOf([PARCELS({ ...FB(), parcelMode: true, parcels: [parcel("a", { acquisitionDate: "2020-01-01" })] })]);
    expect([0, 1, 2].flatMap((s) => collectStepIssues(s, f).map((i) => i.message)).join("\n")).toContain(PARCEL_FAMILY_BUSINESS_UNSUPPORTED_MESSAGE);
    expect(isPropertyReady({ propertyId: "p1", propertyLabel: "p1", form: f, completionPercent: 100 })).toBe(false);
  });
  it("취득 원인을 매매로 바꿔 남은 가업상속 값은 싣지 않는다 — 단건과 같다", async () => {
    const f = formOf([FB({ acquisitionCause: "purchase" })]);
    expect(buildMultiItemPayload(f)).not.toHaveProperty("familyBusinessInheritance");
    expect(money(await multi([f]))).toEqual(money(await single(f)));
  });
  it("감면주택 선언은 건별 값이 우선이고, 비었을 때만 신고 단위 값을 쓴다", () => {
    const body = buildMultiItemPayload(formOf([HOUSE_FB])) as J;
    const top = [{ article: "new_99", requirementsConfirmed: true }] as J;
    const articles = (own: J) => toMultiEngineItem({ ...body, specialHouseExclusions: own }, top).specialHouseExclusions?.map((e) => e.article);
    expect([articles([]), articles([{ article: "unsold_98_7", requirementsConfirmed: true }])]).toEqual([["new_99"], ["unsold_98_7"]]);
  });
  it("직접 API — 일반건물 + 가업상속은 400", async () => {
    const body = { ...buildMultiItemPayload(formOf([PLAIN])), propertyType: "general_building", familyBusinessInheritance: FB_INPUT };
    const r = await post(MULTI_POST as typeof POST, "/api/calc/transfer/multi", { taxYear: 2026, properties: [{ propertyId: "p1", propertyLabel: "p1", ...body }] });
    expect(r.status).toBe(400);
    expect(JSON.stringify(r.json)).toContain(MULTI_GB_FAMILY_BUSINESS_UNSUPPORTED_MESSAGE);
  });
});

describe("PF-6 부동산 ↔ 기타자산 합산의 「다시 계산」(Q-3 a) — 단건 이력과 같은 세액", () => {
  afterEach(() => vi.unstubAllGlobals());
  it.each([["다필지", PARCELS()], ["가업상속", FB()]])("%s", async (_n, asset) => {
    const f = formOf([asset]);
    const s = await single(f);
    const record = { inputData: f, resultData: { mode: "single", result: s }, taxYear: 2026 } as J;
    expect(checkRealEstateRecalc(record)).toEqual({ ok: true, kind: "single" });
    vi.stubGlobal("fetch", async (url: string, init: RequestInit) => MULTI_POST(new NextRequest(`http://localhost${url}`, { method: "POST", headers: { "Content-Type": "application/json" }, body: String(init.body) })));
    expect(money(await recalcRealEstate(record))).toEqual(money(s));
  });
});
