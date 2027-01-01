/**
 * anchor — 부담부증여 × 이월과세의 당초 증여자 자본적지출(§97의2①2호)이 A 필요경비에 닿지 않으면 echo `donorCapexUnapplied` 를 싣는다.
 *
 * 종전: 개산공제라 세액에 반영되지 않는데도 비교 카드가 「+200,000,000」으로 적었다(2026-08 리뷰 Low).
 * 불변식: 플래그 true ⇔ 자본적지출을 넣어도 결정세액이 그대로.
 */
import { describe, it, expect, vi, beforeEach, afterEach } from "vitest";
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
import { collectStepIssues } from "@/lib/calc/transfer-tax-validate";
import { makeDefaultAsset } from "@/lib/stores/calc-wizard-asset-factory";
import { CARRYOVER_DEFAULTS } from "@/lib/stores/calc-wizard-asset-carryover";
import type { AssetForm } from "@/lib/stores/calc-wizard-asset";
import type { TransferFormData } from "@/lib/stores/calc-wizard-store";
import { sameDayBuildingDonorDate } from "./_helpers/gb-bg-building-donor-date";
import { calculateTransferTax } from "@/lib/tax-engine/transfer-tax";
import { baseTransferInput } from "../tax-engine/_helpers/mock-rates";

beforeEach(() => { vi.mocked(preloadTaxRates).mockResolvedValue(makeMockRates() as never); });
afterEach(() => vi.unstubAllGlobals());

const TRANSFER_DATE = "2026-03-01";

/** 일반건물 · 부담부증여 K-5 · 이월과세(당초 증여자 취득 시 기준시가 토지 1천만·건물 4천만 → A 채택). `co`/`over` 로 한 칸씩 바꾼다. */
function gbAsset(over: Partial<AssetForm> = {}, co: Record<string, unknown> = {}): AssetForm {
  return sameDayBuildingDonorDate({
    ...makeDefaultAsset(1),
    addressJibun: "서울 강남구 테스트동 1-1",
    assetKind: "general_building",
    acquisitionCause: "carryover_gift",
    acquisitionDate: "2024-05-01",
    gbBuildingAcquisitionCause: "purchase",
    gbLandArea: "100", gbBuildingArea: "200", gbBuildingFootprintArea: "50", gbZoneType: "general_residential",
    gbTransferLandPricePerSqm: "2,000,000", gbTransferBuildingValue: "200,000,000",
    gbAcqLandPricePerSqm: "1,000,000", gbAcqBuildingValue: "100,000,000",
    transferType: "burdened_gift", transferCause: "general", bgValuationMode: "sangjeungbeop_market",
    bgMarketValueAtTransfer: "1,000,000,000", bgDonorRelation: "lineal_descendant",
    bgLendingDepositTotal: "0", bgMortgageDebtAmount: "500,000,000", bgMortgageSetAmount: "500,000,000", bgAcquisitionMethod: "converted", bgActualAcquisitionLand: "250,000,000", bgActualAcquisitionBuilding: "250,000,000", /* K-5 이월과세 B = 양도인 증여일 평가액(소령 §163⑨) */
    bgCoDonorLandStdPriceAtAcq: "10,000,000", bgCoDonorBuildingStdPriceAtAcq: "40,000,000",
    carryover: {
      ...CARRYOVER_DEFAULTS,
      giftRegistryDate: "2024-05-01", donorAcquisitionDate: "2015-01-01", donorAcquisitionPrice: "100,000,000", giftDateValuation: "1,000,000,000",
      giftTaxAmount: "0", donorRelation: "lineal", donorSameHousehold: "no",
      ...co,
    },
    ...over,
  } as AssetForm);
}
const formOf = (assets: AssetForm[], over: Record<string, unknown> = {}): TransferFormData =>
  ({
    transferDate: TRANSFER_DATE, filingDate: "2026-05-31", assets, houses: [], presaleRights: [],
    contractTotalPrice: "1,000,000,000", totalTransferExpense: "0", householdHousingCount: "2", isOneHousehold: false, ...over,
  }) as unknown as TransferFormData;

interface Run { status: number; det?: number; message?: string; fieldErrors: string[]; a?: Record<string, any> } // eslint-disable-line @typescript-eslint/no-explicit-any
async function bodyOf(f: TransferFormData): Promise<Record<string, any>> { // eslint-disable-line @typescript-eslint/no-explicit-any
  let captured: Record<string, any> = {}; // eslint-disable-line @typescript-eslint/no-explicit-any
  vi.stubGlobal("fetch", vi.fn(async (_u: string, init: RequestInit) => {
    captured = JSON.parse(String(init.body));
    return { ok: true, status: 200, json: async () => ({ success: true, data: {} }) } as Response;
  }));
  try { await callTransferTaxAPI(f); } catch { /* body 만 필요하다 */ }
  vi.unstubAllGlobals();
  return captured;
}
async function post(body: Record<string, any>): Promise<Run> { // eslint-disable-line @typescript-eslint/no-explicit-any
  const res = await POST(new NextRequest("http://localhost/api/calc/transfer", {
    method: "POST", headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ isRegulatedArea: false, wasRegulatedAtAcquisition: false, isUnregistered: false, isNonBusinessLand: false, annualBasicDeductionUsed: 0, ...body, isOneHousehold: false, householdHousingCount: 2, residencePeriodMonths: 0 }),
  }));
  const json = (await res.json()) as { data?: { aggregated?: Record<string, any> }; error?: { message?: string; fieldErrors?: Record<string, string[]> } }; // eslint-disable-line @typescript-eslint/no-explicit-any
  const a = json.data?.aggregated;
  return { status: res.status, det: a?.determinedTax, message: json.error?.message, fieldErrors: Object.keys(json.error?.fieldErrors ?? {}), a };
}
const run = async (f: TransferFormData): Promise<Run> => post(await bodyOf(f));
const issues = (f: TransferFormData) => [0, 1, 2, 3, 4].flatMap((s) => collectStepIssues(s, f));
const ok = async (f: TransferFormData) => {
  expect(issues(f)).toEqual([]);
  const r = await run(f);
  expect(r.status, r.message).toBe(200);
  return r.a!;
};

const K7 = {
  bgAcquisitionMethod: "appraisal", bgCoDonorPresumedAcquisitionLand: "100,000,000", bgCoDonorPresumedAcquisitionBuilding: "200,000,000",
  bgActualAcquisitionLand: "300,000,000", bgActualAcquisitionBuilding: "300,000,000",
} as Partial<AssetForm>;
const landBg = (n: number) => ({
  ...makeDefaultAsset(n), assetKind: "land", addressJibun: "강원 홍천군 테스트리 1", acquisitionArea: "300", transferArea: "300", acquisitionCause: "purchase",
  acquisitionDate: "2015-01-01", transferType: "burdened_gift", bgValuationMode: "sangjeungbeop_market", bgMarketValueAtTransfer: "300,000,000",
  bgMortgageDebtAmount: "150,000,000", bgMortgageSetAmount: "150,000,000", bgLendingDepositTotal: "0", bgDonorRelation: "lineal_descendant",
  bgAcquisitionMethod: "actual", bgActualAcquisitionLand: "100,000,000", standardPriceAtTransfer: "150000000", standardPriceAtAcq: "80000000",
}) as unknown as AssetForm;
const BUNDLE = { assetSplitMode: "companion", bundledSaleMode: "actual", contractTotalPrice: "1,300,000,000" };

const K4 = { bgAcquisitionMethod: "actual", bgCoDonorActualAcquisitionLand: "100,000,000", bgCoDonorActualAcquisitionBuilding: "200,000,000", bgActualAcquisitionLand: "300,000,000", bgActualAcquisitionBuilding: "300,000,000" } as Partial<AssetForm>;
const CAPEX = (n: string) => ({ donorCapitalExpenditure: n });

describe("부담부증여 × 이월과세 — donorCapexUnapplied (표시 전용 echo)", () => {
  const SINGLE: { name: string; over: Partial<AssetForm>; capex: string; unapplied: boolean }[] = [
    { name: "감정가액(K-7) — 개산공제라 미반영", over: K7, capex: "200,000,000", unapplied: true },
    { name: "환산(K-5) 작은 지출 — 개산공제라 미반영", over: {}, capex: "10,000,000", unapplied: true },
    { name: "환산(K-5) 큰 지출 — §97②2호 단서 나목이라 반영", over: {}, capex: "900,000,000", unapplied: false },
    { name: "실지(K-4) — 실비라 반영", over: K4, capex: "200,000,000", unapplied: false },
  ];
  it.each(SINGLE)("일반건물 단건 · $name", async ({ over, capex, unapplied }) => {
    const detailOf = async (c: string) => {
      const a = await ok(formOf([gbAsset(over, CAPEX(c))]));
      return { det: a.determinedTax as number, d: a.burdenedGiftCarryoverDetail };
    };
    const zero = await detailOf("0");
    const some = await detailOf(capex);
    expect(some.d.donorCapexUnapplied === true).toBe(unapplied);
    // 플래그와 세액이 같은 말을 한다
    expect(some.d.determinedTaxA === zero.d.determinedTaxA).toBe(unapplied);
  });

  it.each([
    { name: "감정가액 — 미반영", over: K7, unapplied: true },
    { name: "실지 — 반영", over: K4, unapplied: false },
  ])("묶음 비교 단위 · $name", async ({ over, unapplied }) => {
    const a = await ok(formOf([gbAsset(over, CAPEX("200,000,000")), landBg(2)], BUNDLE));
    expect(a.burdenedGiftCarryoverUnits.primary.donorCapexUnapplied === true).toBe(unapplied);
  });

  it.each([
    { mode: "sangjeungbeop_standard", unapplied: true },
  ])("엔진 단건 · $mode", ({ mode, unapplied }) => {
    const at = (capex: number) =>
      calculateTransferTax(
        baseTransferInput({
          propertyType: "general_building", transferType: "burdened_gift", acquisitionCause: "carryover_gift",
          transferDate: new Date("2026-02-16"), acquisitionDate: new Date("2023-06-01"),
          transferPrice: 0, acquisitionPrice: 0, expenses: 0, isOneHousehold: false, householdHousingCount: 0,
          burdenedGiftInfo: {
            valuationMode: mode, lendingDepositTotal: 300_000_000, mortgageDebtAmount: 200_000_000, annualRentTotal: 0,
            landStdPriceAtTransfer: 600_000_000, buildingStdPriceAtTransfer: 200_000_000,
            landStdPriceAtAcquisition: 300_000_000, buildingStdPriceAtAcquisition: 100_000_000,
            carryoverDonorBasis: { landStdPriceAtAcquisition: 100_000_000, buildingStdPriceAtAcquisition: 50_000_000 },
          },
          carryoverTaxation: {
            donorRelation: "lineal", giftRegistryDate: new Date("2023-06-01"), donorAcquisitionDate: new Date("2010-01-01"),
            donorAcquisitionPrice: 100_000_000, useEstimatedAcquisition: false, giftTaxAmount: 0,
            giftDateValuation: 800_000_000, donorCapitalExpenditure: capex,
          },
        } as never),
        makeMockRates(),
      ).carryoverTaxationDetail!.scenarioA;
    expect(at(200_000_000).donorCapexUnapplied === true).toBe(unapplied);
  });
});
