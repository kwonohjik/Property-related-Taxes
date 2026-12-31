/**
 * anchor (T27-35): 공공매입임대 건설용 토지 감면(조특법 §97의10)을 받는 토지의 필지 · 부분이 세율의 두 호에 걸치면
 * 호별로 산출세액과 감면세액을 산정한다(소득세법 §90① · 재산세과-3820) — 소득 전부가 한 감면율이라 §69 · §77과 같다.
 * 화면 ⑧ → ④ → route(⑫⑭) → 엔진. 기대값은 손계산이다(2027-09-10 양도 · 세율 40% 구간 누진공제 25,940,000).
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
const PRL = { type: "public_rental_land", prlQualified: "yes", prlRule: "" };
/** 감면이 없는 다른 토지 4.5억 / 2.5억 (2014-02-02 취득 · 기본세율) */
const OTHER = { ...LAND, addressJibun: "강원 원주시 9-9", acquisitionDate: "2014-02-02", fixedAcquisitionPrice: "250000000", actualSalePrice: "450000000" };
const parcel = (id: string, acquisitionDate: string, acquisitionPrice: string) =>
  ({ id, acquisitionDate, acquisitionPrice, acquisitionMethod: "actual", acquisitionArea: "150", transferArea: "150", areaScenario: "same", expenses: "0" });
/** 16억 토지 — 2010년 취득 필지(8억/3억 · 기본세율) + 1년 미만 필지(8억 · 50%) */
const parcels = (date2: string, price2: string) => ({
  ...LAND, actualSalePrice: "1600000000", fixedAcquisitionPrice: "", acquisitionDate: "2010-03-01", parcelMode: true,
  parcels: [parcel("1", "2010-03-01", "300000000"), parcel("2", date2, price2)], reductions: [PRL],
});
const card = (acquisitionDate: string, fixedAcquisitionPrice: string, addressJibun: string) =>
  ({ ...LAND, addressJibun, actualSalePrice: "800000000", acquisitionDate, fixedAcquisitionPrice, reductions: [PRL] });

async function file(transferDate: string, assets: J[]) {
  const f = {
    ...createDefaultTransferFormData(), transferDate, filingDate: transferDate.startsWith("2027") ? "2027-11-10" : "2026-09-30",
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

describe("§97의10 — 취득일이 다른 필지가 두 호에 걸치면 호별로 산정한다", () => {
  // 1호: 3.5억 + 1.48억 − 250만 = 4.955억 → 172,260,000 × 52,500,000 ÷ 495,500,000 = 18,251,564
  // 3호(50%): 3억 → 150,000,000 × 45,000,000 ÷ 300,000,000 = 22,500,000
  const expected = [322_260_000, 40_751_564, 281_508_436, 8_150_312, 321_884_748];

  it("다른 토지와 함께 양도 — 감면 40,751,564 · 총 321,884,748", async () => {
    const r = await file("2027-09-10", [parcels("2026-11-15", "500000000"), OTHER]);
    expect(spanWarnings(r)).toEqual([]);
    expect(rows(r)).toEqual([["public_rental_land", "per_clause", [[172_260_000, 495_500_000, 18_251_564], [150_000_000, 300_000_000, 22_500_000]]]]);
    expect(money(r)).toEqual(expected);
    expect(r.level).toBeGreaterThanOrEqual(18);
  });
  it("같은 필지를 자산 두 장으로 넣은 신고와 같다", async () => {
    const r = await file("2027-09-10", [card("2010-03-01", "300000000", "강원 원주시 3-7"), card("2026-11-15", "500000000", "강원 원주시 3-8"), OTHER]);
    expect(money(r)).toEqual(expected);
  });
  // 1호: 114,060,000 × 15% = 17,109,000 · 3호: (1억 + 단기자산 3억 − 250만) 198,750,000 × 15,000,000 ÷ 397,500,000 = 7,500,000
  //   합산 산식이면 312,810,000 × 67,500,000 ÷ 747,500,000 = 28,247,056 — 감면 없는 단기자산의 50% 세액이 섞인다.
  it("감면 없는 단기 토지와 함께 — 그 토지의 50% 세액은 감면에 섞이지 않는다", async () => {
    const short = { ...LAND, addressJibun: "강원 원주시 9-9", acquisitionDate: "2026-11-15", fixedAcquisitionPrice: "300000000", actualSalePrice: "600000000" };
    const r = await file("2027-09-10", [parcels("2026-11-15", "700000000"), short]);
    expect(money(r)).toEqual([312_810_000, 24_609_000, 288_201_000, 4_921_800, 324_403_800]);
  });
  // 2026-07-10 — 1호: 4.995억 → 173,860,000 × 35,000,000 ÷ 499,500,000 = 12,182,382 · 3호: 15,000,000
  it("종전 규정 10% 적용분(public_rental_land_prior)도 같다", async () => {
    const r = await file("2026-07-10", [parcels("2025-09-15", "500000000"), OTHER]);
    expect(rows(r)[0].slice(0, 2)).toEqual(["public_rental_land_prior", "per_clause"]);
    expect(money(r)).toEqual([323_860_000, 27_182_382, 296_677_618, 5_436_476, 331_781_855]);
  });
});

describe("§97의10 — 일부만 비사업용인 한 필지가 두 호에 걸쳐도 호별로 산정한다", () => {
  // 주택 부수토지 300㎡ · 정착 42㎡ × 5배 = 210㎡ 안 → 초과 30%. 양도소득 7억 전부가 50%(1년 미만) 두 호
  //   245,000,000 × 15% = 36,750,000 · 105,000,000 × 15% = 15,750,000 → 52,500,000
  it("감면 52,500,000 · 총 382,033,500", async () => {
    const half = {
      ...LAND, acquisitionDate: "2026-11-15", fixedAcquisitionPrice: "300000000", actualSalePrice: "1000000000", reductions: [PRL],
      isNonBusinessLand: true, nblUseDetailedJudgment: true, nblLandType: "housing_site", nblZoneType: "general_residential",
      nblIsMetropolitanArea: "no", nblHousingFootprint: "42", nblOtherStateHistoryMode: "unchanged",
    };
    const r = await file("2027-09-10", [half, OTHER]);
    expect(spanWarnings(r)).toEqual([]);
    expect(money(r)).toEqual([385_485_000, 52_500_000, 332_985_000, 10_500_000, 382_033_500]);
  });
});

/** 호별로 나누지 못하는 §97의10 입력은 재현되지 않아 집합으로 고정한다 — 이 집합에 들면 «현금·채권 보상» 사유가 붙는다. */
it("§97의10은 «현금·채권 보상 · 일부 감면» 사유를 적는 유형이 아니다", () => {
  expect(PART_DIVIDED_TYPES.has("public_rental_land")).toBe(false);
  expect(PART_DIVIDED_TYPES.has("public_rental_land_prior")).toBe(false);
});
