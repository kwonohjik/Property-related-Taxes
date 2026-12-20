/**
 * anchor — ⑥ 사이드바 환산취득가 미리보기(계산 전) = 엔진(계산 후) · 소득세법 시행령 §164⑨ 양도당시 기준시가 특례
 * 계획서: docs/00-pm/sidebar-estimated-preview-164-9.plan.md
 *
 * 종전에는 계산 전 미리보기가 환산 분모로 §164⑧까지만 반영한 양도시 기준시가를 써서, §164⑨(수용 보상액·보상 기초 기준시가,
 * 공매·경락가액)가 발동하는 경우 취득가액을 작게 보였다(공주 협의매도 사례 150,000,000 vs 엔진 210,000,000).
 * 각 경우를 폼 → ④ → route → 엔진으로 실제 계산해 「계산 전 사이드바 = 계산 후 사이드바(엔진 echo)」를 단언한다.
 */
import { describe, it, expect, vi, beforeEach } from "vitest";
import { NextRequest } from "next/server";
import { makeMockRates } from "../tax-engine/_helpers/mock-rates";

vi.mock("@/lib/db/tax-rates", async (importOriginal) => {
  const actual = await importOriginal<typeof import("@/lib/db/tax-rates")>();
  return { ...actual, preloadTaxRates: vi.fn() };
});
vi.mock("@/lib/api/rate-limit", () => ({
  checkRateLimit: vi.fn().mockReturnValue({ allowed: true, limit: 30, remaining: 29, resetAt: Date.now() + 60_000 }),
  getClientIp: vi.fn().mockReturnValue("127.0.0.1"),
  shouldBypassRateLimit: vi.fn().mockReturnValue(false),
}));

import { POST } from "@/app/api/calc/transfer/route";
import { preloadTaxRates } from "@/lib/db/tax-rates";
import { callTransferTaxAPI } from "@/lib/calc/transfer-tax-api";
import { computeTransferPerAssetSummary } from "@/lib/stores/transfer-per-asset-summary";
import { createDefaultTransferFormData, type TransferFormData } from "@/lib/stores/calc-wizard-store";
import { makeDefaultAsset } from "@/lib/stores/calc-wizard-asset-factory";
import type { AssetForm } from "@/lib/stores/calc-wizard-asset";

beforeEach(() => { vi.mocked(preloadTaxRates).mockResolvedValue(makeMockRates() as never); });

const TRANSFER_DATE = "2026-02-16";

const formOf = (a: AssetForm, over: Record<string, unknown> = {}): TransferFormData =>
  ({
    ...createDefaultTransferFormData(),
    assets: [a], transferDate: TRANSFER_DATE, filingDate: "2026-04-30", contractTotalPrice: a.actualSalePrice,
    ...over,
  }) as unknown as TransferFormData;

/** 공주 협의매도 사례 — 나대지 500㎡, 취득시 300,000/㎡ · 양도시 1,400,000/㎡ · 보상 기초 1,000,000/㎡, 전액 현금 7억 */
const exprLand = (over: Partial<AssetForm> = {}): AssetForm =>
  ({
    ...makeDefaultAsset(1),
    assetKind: "land", landNature: "standalone", addressJibun: "충청남도 공주시 웅진동 100",
    acquisitionCause: "purchase", acquisitionDate: "2002-04-24", acquisitionArea: "500", transferArea: "500",
    useEstimatedAcquisition: true, actualSalePrice: "700000000",
    standardPriceAtAcq: "150000000", standardPricePerSqmAtAcq: "300000",
    standardPriceAtTransfer: "700000000", standardPricePerSqmAtTransfer: "1400000",
    transferCause: "public_expropriation", expropriationNoticeDate: "2018-04-23",
    reductions: [{ type: "public_expropriation", expropriationCash: "700000000", expropriationBond: "0", expropriationBondHoldingYears: "none", expropriationApprovalDate: "" }],
    compensationPerSqm: "1400000", compensationBasisStdPrice: "1000000",
    ...over,
  }) as AssetForm;

const general: Partial<AssetForm> = { transferCause: "general", reductions: [] } as Partial<AssetForm>;

/** 폼 → ④(callTransferTaxAPI가 만든 body) → route → 응답 data(결과 envelope) */
async function calc(f: TransferFormData): Promise<unknown> {
  let captured: Record<string, unknown> = {};
  const orig = global.fetch;
  global.fetch = (async (_u: unknown, init: { body?: string }) => {
    captured = JSON.parse(init?.body ?? "{}");
    return { ok: true, status: 200, json: async () => ({ success: true, data: {} }) };
  }) as unknown as typeof fetch;
  try { await callTransferTaxAPI(f); } catch { /* body만 필요하다 */ }
  global.fetch = orig;
  const res = await POST(new NextRequest("http://localhost/api/calc/transfer", {
    method: "POST", headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ isRegulatedArea: false, wasRegulatedAtAcquisition: false, isUnregistered: false, annualBasicDeductionUsed: 0, ...captured }),
  }));
  const json = (await res.json()) as { data?: unknown; error?: unknown };
  expect(res.status, JSON.stringify(json.error)).toBe(200);
  return json.data;
}

const before = (f: TransferFormData) => computeTransferPerAssetSummary(f, null).rows[0];
const after = async (f: TransferFormData) =>
  computeTransferPerAssetSummary(f, (await calc(f)) as Parameters<typeof computeTransferPerAssetSummary>[1]).rows[0];

describe("C-1~C-4 단건 공통 환산 — 계산 전 = 계산 후", () => {
  it("C-1 토지 수용 §164⑨1호 — 분모 min(1,400,000·1,400,000·1,000,000) × 500㎡ = 500,000,000 → 210,000,000", async () => {
    const f = formOf(exprLand());
    expect(before(f).acqPrice).toBe(210_000_000);
    expect((await after(f)).acqPrice).toBe(210_000_000);
  });
  it("C-2 토지 공매·경락 §164⑨2호 — 경락가 500,000,000 < 기준시가 700,000,000 → 210,000,000", async () => {
    const f = formOf(exprLand({ ...general, isAuctionTransfer: true, auctionPrice: "500000000" }));
    expect(before(f).acqPrice).toBe(210_000_000);
    expect((await after(f)).acqPrice).toBe(210_000_000);
  });
  it("C-4 건물(토지 제외) 수용 원/㎡ 트랙 — 토지와 같은 분모", async () => {
    const f = formOf(exprLand({ assetKind: "building" }));
    const b = before(f).acqPrice;
    expect(b).toBe(210_000_000);
    expect((await after(f)).acqPrice).toBe(b);
  });
});

describe("C-3 주택 수용 총액 트랙", () => {
  it("보상 기초 총액 500,000,000 < 개별주택가격 700,000,000 → 210,000,000", async () => {
    const f = formOf(
      exprLand({
        assetKind: "housing", compensationPerSqm: "", compensationBasisStdPrice: "", standardPricePerSqmAtTransfer: "",
        housingCompensationTotal: "700000000", housingCompensationBasisTotal: "500000000",
      } as Partial<AssetForm>),
      { householdHousingCount: "2", isOneHousehold: false },
    );
    const b = before(f).acqPrice;
    expect(b).toBe(210_000_000);
    expect((await after(f)).acqPrice).toBe(b);
  });
});

describe("대조군 — §164⑨가 발동하지 않으면 종전 값 그대로", () => {
  it("일반 양도(수용·공매 아님) — 분모 700,000,000 → 150,000,000", async () => {
    const f = formOf(exprLand(general));
    expect(before(f).acqPrice).toBe(150_000_000);
    expect((await after(f)).acqPrice).toBe(150_000_000);
  });
  it("2009.2.4. 전 양도 — 보상 칸이 숨겨져 ④가 보내지 않는다 → 특례 없음(계산 전 = 계산 후)", async () => {
    const f = formOf(exprLand({ reductions: [] } as Partial<AssetForm>), { transferDate: "2008-12-01", filingDate: "2009-02-28" });
    const b = before(f).acqPrice;
    expect((await after(f)).acqPrice).toBe(b);
  });
});

/** 상가(§164⑥ 최초고시 전 취득) — `commercial-first-disclosure.anchor.test.ts`의 픽스처 + 수용 보상 칸 */
const cbAsset = (over: Partial<AssetForm> = {}): AssetForm =>
  ({
    ...makeDefaultAsset(1),
    assetKind: "commercial_building", addressJibun: "서울 강남구 테스트동 1-1", acquisitionCause: "purchase", useEstimatedAcquisition: true,
    cbEra: "pre_disclosure", acquisitionDate: "2015-06-01", cbFirstDisclosureDate: "2023-01-01",
    cbExclusiveArea: "60", cbSharedArea: "20", cbLandArea: "20", cbUnitPriceAtTransfer: "3000000", cbUnitPriceAtFirstOrAcq: "2500000",
    cbLandPricePerSqmAtTransfer: "3000000", cbLandPricePerSqmAtAcq: "2000000", cbLandPricePerSqmAtFirst: "2000000",
    cbBuildingStdPriceAtAcq: "60000000", cbBuildingStdPriceAtFirst: "60000000", cbBuildingStdPriceAtTransfer: "70000000", cbPrevStdPriceSum: "90000000",
    actualSalePrice: "500000000",
    transferCause: "public_expropriation", expropriationNoticeDate: "2018-04-23",
    reductions: [{ type: "public_expropriation", expropriationCash: "500000000", expropriationBond: "0", expropriationBondHoldingYears: "none", expropriationApprovalDate: "" }],
    compensationPerSqm: "6250000", compensationBasisStdPrice: "2000000",
    ...over,
  }) as AssetForm;

/** 일반건물(토지+건물 일괄) 환산 — `transfer.route.gb-carryover-donor-built.pipeline.anchor.test.ts` 픽스처에서 이월과세를 뺀 매매 */
const gbAsset = (over: Partial<AssetForm> = {}): AssetForm =>
  ({
    ...makeDefaultAsset(1),
    addressJibun: "서울 강남구 테스트동 1-1", assetKind: "general_building", acquisitionCause: "purchase",
    acquisitionDate: "2015-05-01", useEstimatedAcquisition: true, landAcqMode: "estimated", buildingAcqMode: "estimated",
    gbLandArea: "100", gbBuildingArea: "200", gbBuildingFootprintArea: "50",
    gbTransferLandPricePerSqm: "2,000,000", gbTransferBuildingValue: "200,000,000", gbZoneType: "general_residential",
    gbAcqLandPricePerSqm: "1,000,000", gbAcqBuildingValue: "100,000,000",
    actualSalePrice: "1000000000",
    transferCause: "public_expropriation", expropriationNoticeDate: "2018-04-23",
    reductions: [{ type: "public_expropriation", expropriationCash: "1000000000", expropriationBond: "0", expropriationBondHoldingYears: "none", expropriationApprovalDate: "" }],
    compensationPerSqm: "5000000", compensationBasisStdPrice: "1500000",
    ...over,
  }) as AssetForm;

describe("C-5·C-6 전용 환산 프리뷰(상가·일반건물) — 계산 전 = 계산 후", () => {
  it("C-5 상가 수용 — 보상 기초 2,000,000/㎡ < 호별고시가 3,000,000/㎡이면 계산 전 값이 엔진과 같고, 보상 칸이 없을 때와 다르다", async () => {
    const f = formOf(cbAsset(), { transferDate: "2026-05-01", filingDate: "2026-07-31" });
    const b = before(f);
    expect(b.acqPending).toBe(false);
    expect((await after(f)).acqPrice).toBe(b.acqPrice);
    const plain = formOf(cbAsset(general), { transferDate: "2026-05-01", filingDate: "2026-07-31" });
    expect(before(plain).acqPrice).not.toBe(b.acqPrice);
    expect((await after(plain)).acqPrice).toBe(before(plain).acqPrice);
  });
  it("C-6 일반건물 수용(토지분) — 보상 기초 1,500,000/㎡ < 토지 공시지가 2,000,000/㎡이면 계산 전 값이 엔진과 같고, 보상 칸이 없을 때와 다르다", async () => {
    const f = formOf(gbAsset(), { transferDate: "2026-03-01", filingDate: "2026-05-31" });
    const b = before(f);
    expect(b.acqPending).toBe(false);
    expect((await after(f)).acqPrice).toBe(b.acqPrice);
    const plain = formOf(gbAsset(general), { transferDate: "2026-03-01", filingDate: "2026-05-31" });
    expect(before(plain).acqPrice).not.toBe(b.acqPrice);
    expect((await after(plain)).acqPrice).toBe(before(plain).acqPrice);
  });
});
