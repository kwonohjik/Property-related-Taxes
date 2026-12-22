/**
 * anchor(⑥ 사이드바) — 일반건물 **원건물 실가 + 증축**: 계산 전 사이드바 취득가액·필요경비 = 계산 후 엔진 값.
 *
 * 결함(교재 정릉동 299-△ 2026 양도, Image #27): 계산 전 사이드바가 원건물 일괄 실가 200,000,000만 보이고(엔진 232,395,915 —
 * 증축분 환산취득가액 누락), 필요경비는 「-」였다(엔진 9,218,126 — 「토지·원건물 일괄 취득 시 필요경비」 8,000,000과 증축분 개산공제 누락).
 * 원인: 계산 전 일반건물 프리뷰(`previewGeneralBuildingEstimated`)가 원건물 환산일 때만 열렸고, 직접 경비 합(`directExpenseRaw`)은
 * 그 칸을 읽지 않는다. 수정: 같은 카드 빌더 프리뷰를 원건물 실가 + 증축에도 연다(route와 같은 일괄 주입).
 *
 * 함께 막은 것: 증축 기준시가가 빈 입력 중에 ④ 빌더가 던져(`buildExtensionInfo` fail-fast) 사이드바 계산이 예외로 끝났다 —
 * 원건물 환산 + 증축에서도 같았다(master 실측). 지금은 「계산 후 표시」다.
 * 기대값은 하드코딩하지 않고 **같은 폼의 route 결과**(엔진이 실제로 쓴 값)로 정한다.
 */
import { describe, it, expect, vi, beforeEach } from "vitest";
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
import { preloadTaxRates } from "@/lib/db/tax-rates";
import type { AggregateTransferResult } from "@/lib/tax-engine/types/transfer-aggregate.types";
import { computeTransferPerAssetSummary } from "@/lib/stores/transfer-per-asset-summary";
import { runSingle } from "./_helpers/single-multi-route-parity";
import { jeongneungGbExtForm as form } from "./_helpers/jeongneung-gb-ext-form";

beforeEach(() => {
  vi.mocked(preloadTaxRates).mockResolvedValue(makeMockRates());
});

const EXT_ACTUAL = { gbExtensionAcquisitionMode: "actual", gbExtensionActualAcquisitionPrice: "30000000", gbExtensionActualExpenses: "1000000" };
const CAPEX = { capitalExpenditure: "2000000", gbCapexBeforeExtension: "0", transferExpense: "3000000" };
const SPLIT_ON = {
  hasSeperateLandAcquisitionDate: true, landAcqMode: "actual", buildingAcqMode: "actual",
  landAcquisitionPrice: "160000000", buildingAcquisitionPrice: "40000000",
  landDirectExpenses: "1000000", buildingDirectExpenses: "500000", gbBuildingCapexBeforeExtension: "0",
};

async function engineTotals(f: ReturnType<typeof form>) {
  const s = await runSingle(f);
  expect(s.status, JSON.stringify(s.json).slice(0, 300)).toBe(200);
  const ag = (s.json.data as { aggregated: AggregateTransferResult }).aggregated;
  return {
    acq: ag.properties.reduce((t, p) => t + p.acquisitionPrice, 0),
    exp: ag.properties.reduce((t, p) => t + p.necessaryExpense, 0),
  };
}

describe("SP-1 교재 정릉동 — 계산 전 = 엔진", () => {
  it("증축 환산 — 232,395,915 · 9,218,126 (계산 전 「계산 후 표시」 아님)", async () => {
    const f = form();
    const row = computeTransferPerAssetSummary(f, null).rows[0];
    expect({ acq: row.acqPrice, exp: row.expense, ap: row.acqPending, ep: row.expensePending }).toEqual({ acq: 232_395_915, exp: 9_218_126, ap: false, ep: false });
    expect({ acq: row.acqPrice, exp: row.expense }).toEqual(await engineTotals(f));
  });

  it.each([
    ["증축 실가", EXT_ACTUAL],
    ["증축 실가 + 자본적지출·양도비", { ...EXT_ACTUAL, ...CAPEX }],
    ["증축 환산 + 자본적지출·양도비", CAPEX],
    ["일괄 취득 필요경비 없음", { gbBundledAcquisitionExpenses: "" }],
    ["이전 입력 형식(directExpenses)", { gbBundledAcquisitionExpenses: "", directExpenses: "8000000" }],
    ["분리 ON 두 파트 실가", SPLIT_ON],
  ])("%s", async (_n, over) => {
    const f = form(over);
    const row = computeTransferPerAssetSummary(f, null).rows[0];
    expect({ acq: row.acqPrice, exp: row.expense }).toEqual(await engineTotals(f));
  });
});

describe("SP-2 입력 미완 — 던지지 않고 「계산 후 표시」", () => {
  it.each([
    ["원건물 실가 + 증축 기준시가 빈칸", {}],
    ["원건물 환산 + 증축 기준시가 빈칸", { useEstimatedAcquisition: true, fixedAcquisitionPrice: "" }],
  ])("%s", (_n, over) => {
    const f = form({ gbTransferExtensionBuildingStdPrice: "", ...over });
    const row = computeTransferPerAssetSummary(f, null).rows[0];
    expect({ ap: row.acqPending, ep: row.expensePending, acq: row.acqPrice, exp: row.expense }).toEqual({ ap: true, ep: true, acq: 0, exp: 0 });
  });

  it("증축 없음 — 종전대로 원건물 실가", () => {
    const row = computeTransferPerAssetSummary(form({ gbHasExtension: false }), null).rows[0];
    expect({ acq: row.acqPrice, ap: row.acqPending }).toEqual({ acq: 200_000_000, ap: false });
  });
});
