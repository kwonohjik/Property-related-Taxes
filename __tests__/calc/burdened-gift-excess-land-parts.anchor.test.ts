/**
 * 부담부증여 × 토지·건물 취득일 다름 × 배율 초과 부수토지 — 초과분(비사업용 토지)을 분리한다
 *
 * 계획서: docs/02-design/features/burdened-gift-excess-land.plan.md §3.1 (PR-A)
 * 시료: 시가 20억(토지 14억 · 건물 6억) · 채무 8억 · 토지 1,000㎡ · 정착면적 55㎡(도시지역 밖 10배 → 초과 450㎡).
 * 손계산: 토지 파트 차익 = 5.6억 − 3.6억 = 2억 → 초과분 9,000만(전액 과세) · 한도 내 토지 2억×0.4 − 9,000만 < 0 → 0 ·
 * 건물 2억×0.4 = 8,000만 → 과세 양도차익 1.7억(분리 전 1.6억).
 */
import { describe, it, expect, vi, beforeEach } from "vitest";
import { makeMockRates } from "../tax-engine/_helpers/mock-rates";

vi.mock("@/lib/db/tax-rates", async (o) => ({ ...(await o<typeof import("@/lib/db/tax-rates")>()), preloadTaxRates: vi.fn() }));
vi.mock("@/lib/api/rate-limit", () => ({
  checkRateLimit: vi.fn().mockReturnValue({ allowed: true, limit: 30, remaining: 29, resetAt: Date.now() + 60_000 }),
  getClientIp: vi.fn().mockReturnValue("127.0.0.1"),
  shouldBypassRateLimit: vi.fn().mockReturnValue(true),
}));

import { preloadTaxRates } from "@/lib/db/tax-rates";
import { runCalc } from "./_helpers/redev-one-house-route";
import { createDefaultTransferFormData } from "@/lib/stores/calc-wizard-store";
import { makeDefaultAsset } from "@/lib/stores/calc-wizard-asset-factory";
import type { AssetForm } from "@/lib/stores/calc-wizard-asset";

beforeEach(() => {
  vi.mocked(preloadTaxRates).mockResolvedValue(makeMockRates() as never);
});

const BG = {
  transferType: "burdened_gift", bgValuationMode: "sangjeungbeop_market", bgMarketValueAtTransfer: "2000000000", bgDonorRelation: "lineal_descendant",
  bgMortgageDebtAmount: "800000000", bgMortgageSetAmount: "960000000", bgMarketValueLand: "1400000000", bgMarketValueBuilding: "600000000",
  bgAcquisitionMethod: "actual", bgActualAcquisitionLand: "900000000", bgActualAcquisitionBuilding: "100000000",
} as Partial<AssetForm>;

const house = (o: Partial<AssetForm> = {}) =>
  ({
    ...makeDefaultAsset(1), addressJibun: "서울 강남구 테스트동 1-1", assetKind: "housing", acquisitionCause: "purchase", acquisitionDate: "2010-03-01",
    landAcquisitionDate: "2020-03-01", hasSeperateLandAcquisitionDate: true, landAcqMode: "actual", buildingAcqMode: "actual",
    landAcquisitionPrice: "900,000,000", buildingAcquisitionPrice: "100,000,000", actualSalePrice: "2,000,000,000", saleSplitMode: "actual",
    landTransferPrice: "1,400,000,000", buildingTransferPrice: "600,000,000", landStandardPriceAtTransfer: "1,400,000,000",
    buildingStandardPriceAtTransfer: "600,000,000", standardPriceAtTransfer: "2,000,000,000", ...BG, ...o,
  }) as unknown as AssetForm;

const form = (assets: AssetForm[], extra: Record<string, unknown> = {}) =>
  ({
    ...createDefaultTransferFormData(), transferDate: "2025-01-15", filingDate: "2025-03-31", contractTotalPrice: "2000000000", isOneHousehold: true, householdHousingCount: "1",
    householdNoOtherHousesConfirmed: true, householdNoPresaleRightsConfirmed: true, residencePeriodMonths: "0", assets, ...extra,
  }) as never;

const residence = { residenceInputMode: "interval", residencePeriods: [{ moveInDate: "2010-06-01", moveOutDate: "2015-05-31" }] } as Partial<AssetForm>;

const EXCESS = { acquisitionArea: "1000", transferArea: "1000", buildingFootprintArea: "55", appurtenantLandZone: "non_urban" } as Partial<AssetForm>;
const TWO_HOUSES = { isOneHousehold: false, householdHousingCount: "2" };
const SAME_DAY = {
  landAcquisitionDate: "", hasSeperateLandAcquisitionDate: false, residenceInputMode: "direct", residencePeriods: [], residencePeriodMonthsAsset: "60",
  acquisitionPrice: "1,000,000,000", bgActualAcquisitionTotal: "1000000000", standardPriceAtAcq: "500000000",
} as unknown as Partial<AssetForm>;

type Part = { excessArea: number; gain: number; taxableGainAfterProration: number };
type Res = { taxableGain: number; calculatedTax: number; warnings?: string[]; splitDetail?: { nonBusinessLandPart?: Part } };
const run = async (over: Partial<AssetForm>, extra: Record<string, unknown> = {}) => {
  const r = await runCalc(form([house({ ...residence, ...over })], extra));
  expect(r.status, JSON.stringify(r.json?.error ?? {})).toBe(200);
  return r.result as Res;
};
const unseparated = (r: Res) => (r.warnings ?? []).filter((w) => w.includes("초과분 미분리"));

describe("부담부증여 × 취득일 다름 × 배율 초과 토지", () => {
  it("1세대1주택 — 초과분 9,000만 분리 · 과세 양도차익 1.7억 · 미분리 고지 없음", async () => {
    const r = await run(EXCESS);
    expect(r.splitDetail!.nonBusinessLandPart).toMatchObject({ excessArea: 450, gain: 90_000_000, taxableGainAfterProration: 90_000_000 });
    expect(r.taxableGain).toBe(170_000_000);
    expect(unseparated(r)).toEqual([]);
  });

  it("2주택 — 초과분에 비사업용 중과가 붙는다(파트별 합이 §104⑤ 비교에서 큰 시료)", async () => {
    // 건물 차익 0 · 초과 4,450㎡ — 초과분 1.78억(장특 8% → 163,760,000). 전체 누진 49,030,000 < 파트별 합.
    // 파트별 합: (163,760,000 − 기본공제 2,500,000) × 48% − 19,940,000 = 57,464,800 · 나머지 20,240,000 × 15% − 1,260,000 = 1,776,000 → 59,240,800.
    const noBuildingGain = { bgActualAcquisitionBuilding: "600000000" } as Partial<AssetForm>;
    const big = { ...EXCESS, acquisitionArea: "5000", transferArea: "5000" } as Partial<AssetForm>;
    const r = await run({ ...big, ...noBuildingGain }, TWO_HOUSES);
    expect(r.splitDetail!.nonBusinessLandPart!.gain).toBe(178_000_000);
    expect(r.calculatedTax).toBe(59_240_800);
  });

  it("취득일이 같으면 아직 분리하지 않고, 비과세가 아니어도 미분리를 알린다", async () => {
    const r = await run({ ...EXCESS, ...SAME_DAY }, TWO_HOUSES);
    expect(r.splitDetail?.nonBusinessLandPart).toBeUndefined();
    expect(unseparated(r)).toHaveLength(1);
  });

  it("배율 한도 이내면 분리도 고지도 없다", async () => {
    const r = await run({}, TWO_HOUSES);
    expect(r.splitDetail?.nonBusinessLandPart).toBeUndefined();
    expect(unseparated(r)).toEqual([]);
  });
});
