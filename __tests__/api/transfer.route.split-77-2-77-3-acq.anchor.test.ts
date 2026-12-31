/**
 * anchor — 토지·건물을 따로 취득한 자산의 조특법 §77의2(대토보상)·§77의3(개발제한구역) 취득 시기 요건을 토지·건물 각각의 취득일로 판정한다
 * (사용자 결정 2026-12-25). route 경유(④ → ⑫ → ⑭ → 엔진) — 종전 값은 건물 취득일 하나로 판정한 38,024,000 / 0이다.
 */
import { describe, it, expect, vi } from "vitest";
import { NextRequest } from "next/server";
import { makeMockRates } from "@/__tests__/tax-engine/_helpers/mock-rates";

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
import { makeDefaultAsset } from "@/lib/stores/calc-wizard-asset-factory";
import type { AssetForm } from "@/lib/stores/calc-wizard-asset";
import type { TransferFormData } from "@/lib/stores/calc-wizard-store";

vi.mocked(preloadTaxRates).mockResolvedValue(makeMockRates() as never);

/** 2주택(비과세 없음) · 토지 300→500 · 건물 150→300 · 양도 2026-06-30 · 사업인정고시 2025-06-01(소급 2년 = 2023-06-01) */
const house = (over: Partial<AssetForm> = {}): AssetForm =>
  ({
    ...makeDefaultAsset(1),
    addressJibun: "제주특별자치도 강남구 테스트동 1-1",
    assetKind: "housing",
    acquisitionCause: "purchase",
    acquisitionDate: "2010-03-02",
    landAcquisitionCause: "purchase",
    landCauseHost: "purchase",
    landAcquisitionDate: "2024-01-10",
    hasSeperateLandAcquisitionDate: true,
    landAcqMode: "actual",
    buildingAcqMode: "actual",
    landAcquisitionPrice: "300,000,000",
    buildingAcquisitionPrice: "150,000,000",
    actualSalePrice: "800,000,000",
    saleSplitMode: "actual",
    landTransferPrice: "500,000,000",
    buildingTransferPrice: "300,000,000",
    landStandardPriceAtTransfer: "500,000,000",
    buildingStandardPriceAtTransfer: "300,000,000",
    acquisitionArea: "200",
    transferArea: "200",
    standardPricePerSqmAtAcq: "100000",
    ...over,
  }) as AssetForm;

const form = (a: AssetForm, over: Partial<TransferFormData> = {}): TransferFormData =>
  ({
    transferDate: "2026-06-30", filingDate: "2026-08-31", assets: [a], houses: [], presaleRights: [],
    contractTotalPrice: String(a.actualSalePrice).replace(/,/g, ""), bundledSaleMode: "actual",
    totalTransferExpense: "0", householdHousingCount: "2", isOneHousehold: false, ...over,
  }) as unknown as TransferFormData;

const PE = {
  reductions: [{ type: "public_expropriation", cashCompensation: 800_000_000, bondCompensation: 0, bondHoldingYears: null, businessApprovalDate: "2025-06-01" }],
  isOneHousehold: false, householdHousingCount: 2, transferCause: "public_expropriation",
};

// eslint-disable-next-line @typescript-eslint/no-explicit-any
async function run(f: TransferFormData, extra: Record<string, unknown> = PE): Promise<any> {
  const cap: { body?: Record<string, unknown> } = {};
  vi.stubGlobal("fetch", vi.fn(async (_u: string, init?: RequestInit) => {
    cap.body = JSON.parse(String(init?.body));
    return { ok: true, json: async () => ({ mode: "single", result: {} }) } as unknown as Response;
  }));
  await callTransferTaxAPI(f);
  vi.unstubAllGlobals();
  const body = {
    isRegulatedArea: false, wasRegulatedAtAcquisition: false, isUnregistered: false, isNonBusinessLand: false,
    annualBasicDeductionUsed: 0, ...cap.body, residencePeriodMonths: 0, ...extra,
  };
  const res = await POST(new NextRequest("http://localhost/api/calc/transfer", {
    method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(body),
  }));
  const j = await res.json();
  expect(res.status, JSON.stringify(j).slice(0, 600)).toBe(200);
  return j.data.result;
}

const RL = { type: "replacement_land_comp", cashCompensation: 0, replacementLandComp: 800_000_000, businessApprovalDate: "2025-06-01", transferCause: "public_expropriation" };
const GB = { type: "gb_designated_land", branch: "in_zone", purchaseRoute: "negotiated", designationDate: "2015-01-01", triggerDate: "2026-06-01", residedFromAcqToTrigger: true };

describe("토지·건물 따로 취득 × §77의2 · §77의3", () => {
  it.each([["§77의2", RL], ["§77의3", GB]])("%s — 요건을 채운 쪽의 소득만 감면한다", async (_n, reduction) => {
    const extra = { ...PE, reductions: [reduction] };
    const buildingOk = await run(form(house()), extra); // 건물 2010 · 토지 2024
    expect([buildingOk.calculatedTax, buildingOk.reductionAmount]).toEqual([95_060_000, 13_198_413]); // 105,000,000 × 40% ÷ 302,500,000
    const landOk = await run(form(house({ acquisitionDate: "2024-01-10", landAcquisitionDate: "2010-03-02" })), extra);
    expect([landOk.calculatedTax, landOk.reductionAmount]).toEqual([89_310_000, 17_396_034]); // 140,000,000 × 40% ÷ 287,500,000
    expect((landOk.warnings as string[]).filter((w) => w.includes("토지·건물별로 판정했습니다"))).toHaveLength(1);
    const same = await run(form(house({ landAcquisitionDate: "2010-03-02" })), extra);
    expect([same.reductionAmount, (same.warnings ?? []).some((w: string) => w.includes("토지·건물별로"))]).toEqual([28_884_000, false]);
  });
});
