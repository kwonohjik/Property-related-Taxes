/**
 * 부담부증여 증여가액 C — ⑧ 초과부담부 검사와 ⑥ 사이드바 채무비율이 엔진 채무비율 분모와 같은 값을 쓴다(`bgGiftValuationC`).
 *
 * 엔진 C = 지분 축소 → 증여세 평가 축 Max(`buildBurdenedGiftBreakdown` STEP 1b · `assertBurdenedGiftEligible`).
 *   기준시가 모드: 보충적(토지 + **증여일** 건물 기준시가) · 담보(보증금 + min(채권최고액, 담보채무)) · 임대 중 큰 값
 *   시가 모드: 시가 · 담보 중 큰 값(임대평가 제외 — #3988)
 *
 * 종전 차이(실측):
 *   ⑧ — 양도시 건물 기준시가 축(`companionBurdenedGiftValuations`)으로 비교. 일반건물 · 토지 1,130,370,000 · 양도시 건물 259,072,400 ·
 *        증여일 건물 459,072,400 · 담보채무 15억(최고액 1,000): 엔진 C 1,589,442,400(200 · 채무비율 0.9437…)인데 ⑧은 C 1,389,442,400로 막았다.
 *   ⑥ — 시가 모드는 시가만(담보 무시), 기준시가 모드는 양도시 기준시가 + 채권최고액 그대로(엔진은 min) — 엔진 C와 갈렸다.
 */
import { describe, it, expect, vi, beforeEach } from "vitest";
import { NextRequest } from "next/server";
import { makeMockRates } from "../tax-engine/_helpers/mock-rates";

vi.mock("@/lib/db/tax-rates", async (importOriginal) => {
  const actual = await importOriginal<typeof import("@/lib/db/tax-rates")>();
  return { ...actual, preloadTaxRates: vi.fn() };
});

import { POST } from "@/app/api/calc/transfer/route";
import { preloadTaxRates } from "@/lib/db/tax-rates";
import { RATE_LIMIT_BYPASS_HEADER } from "@/lib/api/rate-limit";
import { allIssues, captureBody } from "./_one-house-pr3a-calc-route";
import { makeDefaultAsset } from "@/lib/stores/calc-wizard-asset-factory";
import { computeTransferSummary, createDefaultTransferFormData, type AssetForm, type TransferFormData } from "@/lib/stores/calc-wizard-store";
import { asset as ownerAsset, bldg, formOf as ownerForm } from "../api/_bg-owner-split-fixtures";

beforeEach(() => {
  vi.mocked(preloadTaxRates).mockResolvedValue(makeMockRates() as never);
});

const x = (o: Record<string, unknown>) => o as unknown as Partial<AssetForm>;
/** 일반건물(기준시가 모드) — 양도시 토지 5,514,000 × 205㎡ = 1,130,370,000 · 양도시 건물 259,072,400 · 담보채무 15억(채권최고액 1,000 — 담보평가가 못 이긴다). */
const gb = (giftBuildingStd: string) =>
  Object.assign({ ...makeDefaultAsset(1) }, x({
    assetKind: "general_building", addressJibun: "서울 강남구 역삼동 1", gbAcqLandPricePerSqm: "1000000", gbAcqBuildingValue: "150000000", gbLandArea: "205", gbBuildingArea: "300", gbBuildingFootprintArea: "135",
    gbZoneType: "general_residential", gbTransferLandPricePerSqm: "5514000", gbTransferBuildingValue: "259072400", bgGiftBuildingStdPriceAtTransfer: giftBuildingStd, actualSalePrice: "1600000000",
    acquisitionCause: "purchase", gbBuildingAcquisitionCause: "purchase", hasSeperateLandAcquisitionDate: false, acquisitionDate: "2010-05-01", useEstimatedAcquisition: false,
    transferType: "burdened_gift", transferCause: "general", bgDonorRelation: "lineal_descendant",
    bgAcquisitionMethod: "actual", bgActualAcquisitionLand: "205000000", bgActualAcquisitionBuilding: "150000000", landAcquisitionDate: "2010-05-01",
    bgLendingDepositTotal: "0", bgValuationMode: "sangjeungbeop_standard", bgMortgageDebtAmount: "1,500,000,000", bgMortgageSetAmount: "1,000",
  })) as AssetForm;
/** 주택 */
const house = (o: Record<string, unknown>) =>
  Object.assign({ ...makeDefaultAsset(1) }, x({
    assetId: "h1", addressJibun: "서울 강남구 테스트동 1-1", assetKind: "housing", acquisitionCause: "purchase", acquisitionDate: "2015-03-01",
    transferType: "burdened_gift", bgDonorRelation: "lineal_descendant", standardPriceAtTransfer: "300000000", standardPriceAtAcq: "100000000",
    bgAcquisitionMethod: "actual", bgActualAcquisitionTotal: "150000000", ...o,
  })) as AssetForm;

const form = (a: AssetForm | AssetForm[], extra: Record<string, unknown> = {}) =>
  Object.assign(createDefaultTransferFormData(), {
    transferDate: "2026-02-16", filingDate: "2026-04-30", totalTransferExpense: "0", isOneHousehold: false, householdHousingCount: "2",
    householdNoOtherHousesConfirmed: true, householdNoPresaleRightsConfirmed: true, assets: Array.isArray(a) ? a : [a], ...extra,
  }) as TransferFormData;

const excessIssues = (f: TransferFormData) => allIssues(f).map(String).filter((m) => m.includes("을 초과합니다"));
async function post(f: TransferFormData) {
  const body = await captureBody(f);
  const res = await POST(new NextRequest("http://localhost/api/calc/transfer", { method: "POST", headers: { "Content-Type": "application/json", [RATE_LIMIT_BYPASS_HEADER]: "1" }, body: JSON.stringify(body) }));
  return { status: res.status, j: (await res.json()) as any }; // eslint-disable-line @typescript-eslint/no-explicit-any
}

describe("⑧ 초과부담부 — 증여일 건물 기준시가 축(엔진 C)", () => {
  it("증여일 건물 459,072,400 → C 1,589,442,400 ≥ 채무 15억: ⑧ 통과 · 엔진 200 · 채무비율 = 15억 / 1,589,442,400", async () => {
    const f = form(gb("459072400"));
    expect(excessIssues(f)).toEqual([]);
    const r = await post(f);
    expect(r.status).toBe(200);
    const b = r.j.data.transferBurdenedGiftBreakdown;
    expect(b.giftValuation.max).toBe(1_589_442_400);
    expect(b.debtRatio).toBe(1_500_000_000 / 1_589_442_400);
    // ⑥ 사이드바도 같은 분모
    expect(computeTransferSummary(f, null).burdenedGift?.debtRatio).toBe(1_500_000_000 / 1_589_442_400);
  });

  it("증여일 건물 59,072,400 → ⑧ 문구의 C = 엔진 400 문구의 C = 1,189,442,400", async () => {
    const f = form(gb("59072400"));
    expect(excessIssues(f).join()).toContain("증여가액(1,189,442,400원)");
    const r = await post(f);
    expect(r.status).toBe(400);
    expect(JSON.stringify(r.j)).toContain("C=1,189,442,400원");
  });
});

describe("⑥ 사이드바 채무비율 — 엔진 C와 같은 분모", () => {
  it("시가 모드 담보 승: 시가 3억 · 보증금 2억 + 담보채무 1.5억(최고액 2억) → C = 담보 3.5억 · 채무비율 1 · 초과 아님", () => {
    const s = computeTransferSummary(
      form(house({ bgValuationMode: "sangjeungbeop_market", bgMarketValueAtTransfer: "300000000", bgLendingDepositTotal: "200000000", bgMortgageDebtAmount: "150000000", bgMortgageSetAmount: "200000000" })),
      null,
    ).burdenedGift!;
    expect(s.debtRatio).toBe(1);
    expect(s.hasOvershoot).toBe(false);
  });

  it("기준시가 모드 채권최고액 > 채무: 기준시가 3억 · 담보채무 3.5억(최고액 4억) → 담보평가 = min(4억, 3.5억) = 3.5억 · 채무비율 1", () => {
    const s = computeTransferSummary(
      form(house({ bgValuationMode: "sangjeungbeop_standard", bgLendingDepositTotal: "0", bgMortgageDebtAmount: "350000000", bgMortgageSetAmount: "400000000" })),
      null,
    ).burdenedGift!;
    expect(s.debtRatio).toBe(1);
  });

  it("지분 1/2 주택(기준시가 모드): C = 기준시가 3억 × 1/2 = 1.5억 · 채무 1억 → 채무비율 2/3", () => {
    const s = computeTransferSummary(
      form(house({ bgValuationMode: "sangjeungbeop_standard", ownershipNumerator: "1", ownershipDenominator: "2", bgLendingDepositTotal: "0", bgMortgageDebtAmount: "100000000", bgMortgageSetAmount: "1000" })),
      null,
    ).burdenedGift!;
    expect(s.debtRatio).toBe(100_000_000 / 150_000_000);
  });

  it("축 B(지분 분할 1/2 × 2장): 물건 전체 채무 1억 / 전체 C 3억 = 1/3 — 엔진 채무비율과 같다(사이드바는 지분 축소 안 함)", async () => {
    const a1 = house({ bgValuationMode: "sangjeungbeop_standard", ownershipNumerator: "1", ownershipDenominator: "2", bgLendingDepositTotal: "0", bgMortgageDebtAmount: "100000000", bgMortgageSetAmount: "100000000" });
    const a2 = house({ assetId: "h2", bgValuationMode: "sangjeungbeop_standard", ownershipNumerator: "1", ownershipDenominator: "2" });
    const f = form([a1, a2], { assetSplitMode: "fractional" });
    expect(computeTransferSummary(f, null).burdenedGift?.debtRatio).toBe(1 / 3);
  });

  it("토지·건물 소유자 분리(건물만 증여): 사이드바 채무비율 = 엔진 채무비율", async () => {
    const f = ownerForm([ownerAsset(1, bldg("200,000,000", "80,000,000"))]) as TransferFormData;
    const r = await post(f);
    expect(r.status).toBe(200);
    const engineRatio = r.j.data.result.transferBurdenedGiftBreakdown.debtRatio; // 단건 응답 { mode, result }
    expect(computeTransferSummary(f, null).burdenedGift?.debtRatio).toBe(engineRatio);
    expect(engineRatio).toBe(0.5);
  });
});
