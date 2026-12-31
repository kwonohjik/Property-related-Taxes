/**
 * anchor: 「피상속인 경작기간 합산」 자경농지 감면(조특법 §69 · 영 §66⑪)을 받는 토지의 필지가 세율의 두 호에 걸치면
 * 본인 경작과 똑같이 호별로 산출세액과 감면세액을 산정한다(소득세법 §90① · 재산세과-3820). §66⑪은 경작기간만 더할 뿐이다.
 * 화면 ⑧ → ④ → route(⑫⑭) → 엔진. 상속 필지의 단기세율 보유기간은 피상속인 취득일부터라(§104②1호) 호는 비사업용 토지에서 갈린다 —
 * 2009.3.16.~2012.12.31. 취득 필지(기본세율)와 그 밖의 필지(8호). 기대값은 손계산이다(2027-09-10 양도).
 */
import { describe, expect, it, vi } from "vitest";
import { NextRequest } from "next/server";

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
import { buildTransferTaxRequestBody } from "@/lib/calc/transfer-tax-api";
import { collectStepIssues } from "@/lib/calc/transfer-tax-validate";
import { makeDefaultAsset } from "@/lib/stores/calc-wizard-asset-factory";
import { createDefaultTransferFormData, type TransferFormData } from "@/lib/stores/calc-wizard-store";
import { PART_DIVIDED_TYPES } from "@/lib/tax-engine/transfer-tax-aggregate-reduction-per-clause";

/* eslint-disable @typescript-eslint/no-explicit-any */
type J = any;

const LAND = { assetKind: "land", landNature: "standalone", acquisitionCause: "purchase", acquisitionArea: "300", transferArea: "300", areaScenario: "same", addressJibun: "강원 원주시 3-7", regionCode: "5113010100" };
/** 감면이 없는 1년 미만 토지 6억 / 3억 (50%) */
const SHORT = { ...LAND, addressJibun: "강원 원주시 9-9", acquisitionDate: "2026-11-15", fixedAcquisitionPrice: "300000000", actualSalePrice: "600000000" };
const parcel = (id: string, acquisitionDate: string, acquisitionPrice: string) =>
  ({ id, acquisitionDate, acquisitionPrice, acquisitionMethod: "actual", acquisitionArea: "150", transferArea: "150", areaScenario: "same", expenses: "0" });
const INHERITED = { type: "self_farming", farmingYears: "3", decedentFarmingYears: "10", heirContinuedFarming1Year: true };
const OWN = { type: "self_farming", farmingYears: "10" };
/** 상속받은 비사업용 토지 16억 — 2010년 필지(8억/7.5억 · 기본세율) + 2015년 필지(8억/7.8억 · 비사업용 중과) */
const farmland = (reduction: J) => ({
  ...LAND, acquisitionCause: "inheritance", decedentAcquisitionDate: "2000-01-01", isNonBusinessLand: true,
  actualSalePrice: "1600000000", fixedAcquisitionPrice: "", acquisitionDate: "2010-03-01", parcelMode: true,
  parcels: [parcel("1", "2010-03-01", "750000000"), parcel("2", "2015-03-01", "780000000")], reductions: [reduction],
});

async function file(assets: J[]) {
  const f = {
    ...createDefaultTransferFormData(), transferDate: "2027-09-10", filingDate: "2027-11-10",
    isOneHousehold: false, householdHousingCount: "0", bundledSaleMode: "actual", assetSplitMode: "companion", totalTransferExpense: "0",
    householdNoOtherHousesConfirmed: true, householdNoPresaleRightsConfirmed: true,
    contractTotalPrice: String(assets.reduce((s, a) => s + Number(a.actualSalePrice), 0)),
    assets: assets.map((a, i) => ({ ...makeDefaultAsset(i + 1), ...a })),
  } as unknown as TransferFormData;
  expect([0, 1, 2, 3, 4, 5, 6].flatMap((s) => collectStepIssues(s, f).map((i) => i.message))).toEqual([]);
  const res = await POST(new NextRequest("http://localhost/api/calc/transfer", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(buildTransferTaxRequestBody(f)) }));
  const json: J = await res.json();
  expect(res.status, JSON.stringify(json).slice(0, 500)).toBe(200);
  return { ...json.data.aggregated, level: json.data.lawRevisionLevel ?? json.data.aggregated.lawRevisionLevel } as J;
}
const money = (r: J) => [r.calculatedTax, r.reductionAmount, r.determinedTax, r.ruralSurtax, r.totalTax];
const rows = (r: J) => r.reductionBreakdown.map((b: J) => [b.type, b.clauseBasis, b.clauseRows?.map((c: J) => [c.calculatedTax, c.taxBase, c.raw])]);
const spanWarnings = (r: J) => r.warnings.filter((w: string) => w.includes("호에 걸쳐"));

describe("§69 상속인 경작기간 합산 — 필지가 두 호에 걸치면 호별로 산정한다", () => {
  // 1호: 3,500만 × 15% − 126만 = 3,990,000 · 8호: 1,520만 → 840,000 + 120만 × 15% + 1,520만 × 10% = 2,540,000
  // 감면 없는 단기 토지: (3억 − 250만) × 50% = 148,750,000 → 산출 155,280,000 · 감면 3,990,000 + 2,540,000
  //   합산 산식이면 155,280,000 × 50,200,000 ÷ 347,700,000 = 22,418,912 — 감면 없는 단기자산의 50% 세액이 섞인다.
  const expected = [155_280_000, 6_530_000, 148_750_000, 0, 163_625_000];
  const perClause = [[3_990_000, 35_000_000, 3_990_000], [2_540_000, 15_200_000, 2_540_000]];

  it("감면 6,530,000 · 총 163,625,000 · 합산 안내 없음", async () => {
    const r = await file([farmland(INHERITED), SHORT]);
    expect(spanWarnings(r)).toEqual([]);
    expect(rows(r)).toEqual([["self_farming_inherited", "per_clause", perClause]]);
    expect(money(r)).toEqual(expected);
    expect(r.level).toBeGreaterThanOrEqual(19);
  });
  it("대조 — 본인 경작만으로 8년을 채운 같은 신고와 같다", async () => {
    const r = await file([farmland(OWN), SHORT]);
    expect(rows(r)).toEqual([["self_farming", "per_clause", perClause]]);
    expect(money(r)).toEqual(expected);
  });
});

/** 호별로 나누지 못하는 입력의 안내 사유도 본인 경작과 같다. */
it("상속인 합산은 본인 경작과 같은 안내 사유를 쓴다", () => {
  expect(PART_DIVIDED_TYPES.has("self_farming_inherited")).toBe(PART_DIVIDED_TYPES.has("self_farming"));
});
