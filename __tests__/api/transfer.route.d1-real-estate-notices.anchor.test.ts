/**
 * D-1 — 폼 → ④ → ⑫ → route: 기업승계 고지의 자산 갈래(상가 · 일반건물 · 겸용 단건 · 함께 양도 · 다건)와 토지 제외, 입력 화면 고지.
 */
import { describe, it, expect, vi } from "vitest";
import { NextRequest } from "next/server";

vi.mock("@/lib/api/rate-limit", () => ({
  checkRateLimit: vi.fn().mockReturnValue({ allowed: true, limit: 30, remaining: 29, resetAt: Date.now() + 60_000 }),
  getClientIp: vi.fn().mockReturnValue("127.0.0.1"),
  shouldBypassRateLimit: vi.fn().mockReturnValue(false),
}));
vi.stubEnv("NEXT_PUBLIC_SUPABASE_URL", "");

import { POST as SINGLE } from "@/app/api/calc/transfer/route";
import { POST as MULTI } from "@/app/api/calc/transfer/multi/route";
import { buildTransferTaxRequestBody } from "@/lib/calc/transfer-tax-api";
import { amendment2027FormNotices } from "@/lib/calc/amendment-2027-form-notices";
import { createDefaultTransferFormData } from "@/lib/stores/calc-wizard-store";
import type { AssetForm, TransferFormData } from "@/lib/stores/calc-wizard-store";
import { makeDefaultAsset } from "@/lib/stores/calc-wizard-asset-factory";
import type { Amendment2027Notice } from "@/lib/tax-engine/data/amendment-2027-notice";

const post = async (handler: (r: NextRequest) => Promise<Response>, body: unknown) => {
  const res = await handler(new NextRequest("http://l/api", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(body) }));
  const json = await res.json();
  expect(res.status, JSON.stringify(json).slice(0, 600)).toBe(200);
  return json.data;
};
const ids = (r: { lawChangeNotices?: Amendment2027Notice[] }) => (r.lawChangeNotices ?? []).map((n) => n.id);

const asset = (n: number, over: Partial<AssetForm>) => ({ ...makeDefaultAsset(n), noResidenceDeclared: true, ...over }) as AssetForm;
const LAND = { assetKind: "land", acquisitionCause: "purchase", acquisitionDate: "2015-01-01", actualSalePrice: "300000000", fixedAcquisitionPrice: "100000000", acquisitionArea: "100", transferArea: "100" } as Partial<AssetForm>;
const GB = {
  assetKind: "general_building", acquisitionCause: "purchase", gbBuildingAcquisitionCause: "purchase", acquisitionDate: "2009-03-01",
  useEstimatedAcquisition: false, landAcqMode: "actual", buildingAcqMode: "actual", fixedAcquisitionPrice: "200000000", actualSalePrice: "1000000000",
  gbLandArea: "100", gbBuildingArea: "200", gbBuildingFootprintArea: "50", gbTransferLandPricePerSqm: "2,000,000", gbTransferBuildingValue: "200,000,000",
  gbAcqLandPricePerSqm: "1,000,000", gbAcqBuildingValue: "100,000,000", gbZoneType: "general_residential",
} as Partial<AssetForm>;
const MIXED = {
  assetKind: "housing", isMixedUseHouse: true, mixedCommercialBaseArea: "99999", acquisitionCause: "inheritance", acquisitionDate: "2008-03-01",
  inheritanceStartDate: "2008-03-01", decedentAcquisitionDate: "1970-01-01", residentialFloorArea: "100", nonResidentialFloorArea: "100",
  buildingFootprintArea: "100", mixedUseTotalLandArea: "200", mixedZoneType: "general_residential", mixedTransferHousingPrice: "1600000000",
  mixedTransferHousingBuildingStdPrice: "800000000", mixedTransferLandPricePerSqm: "12000000", mixedTransferCommercialBuildingPrice: "100000000",
  mixedAcqHousingPrice: "400000000", mixedAcqHousingBuildingStdPrice: "380000000", mixedAcqCommercialBuildingPrice: "80000000", mixedAcqLandPricePerSqm: "1200000",
  mixedHousingInheritedValueOverride: "450000000", mixedCommercialInheritedValueOverride: "100000000", actualSalePrice: "3000000000",
} as Partial<AssetForm>;

function form(transferDate: string, assets: AssetForm[]): TransferFormData {
  return {
    ...createDefaultTransferFormData(), transferDate, filingDate: transferDate, householdHousingCount: "2", isOneHousehold: false,
    contractTotalPrice: String(assets.reduce((s, a) => s + Number(a.actualSalePrice), 0)), bundledSaleMode: "actual", assets,
  } as TransferFormData;
}
const calc = (transferDate: string, ...assets: AssetForm[]) => post(SINGLE, buildTransferTaxRequestBody(form(transferDate, assets)));

describe("기업승계 고지 — 자산 갈래", () => {
  it("일반건물(토지·건물 카드): 2027-12-31 없음 · 2028-01-01 있음", async () => {
    expect(ids((await calc("2027-12-31", asset(1, GB))).aggregated)).not.toContain("business_succession");
    expect(ids((await calc("2028-01-01", asset(1, GB))).aggregated)).toContain("business_succession");
    expect(ids(amendmentForm("2028-01-01", GB))).toContain("business_succession");
  });

  it("단독 토지는 없다", async () => {
    expect(ids((await calc("2028-06-01", asset(1, LAND))).result)).not.toContain("business_succession");
    expect(ids(amendmentForm("2028-06-01", LAND))).not.toContain("business_succession");
  });

  it("겸용 단건과 함께 양도 — 상가분이 있으면 둘 다 싣는다", async () => {
    const alone = await calc("2028-06-01", asset(1, MIXED));
    expect(alone.mode).toBe("mixed-use");
    expect(ids(alone.result)).toContain("business_succession");
    const together = await calc("2028-06-01", asset(1, MIXED), asset(2, LAND));
    expect(together.mode).toBe("bundled");
    expect(ids(together.aggregated)).toContain("business_succession");
    expect(ids(amendmentForm("2028-06-01", MIXED))).toContain("business_succession");
  });

  it("다건", async () => {
    const body = buildTransferTaxRequestBody(form("2028-06-01", [asset(1, GB)])) as Record<string, unknown>;
    const d = await post(MULTI, { taxYear: 2028, annualBasicDeductionUsed: 0, basicDeductionAllocation: "EARLIEST_TRANSFER", properties: [{ propertyId: "p1", propertyLabel: "양도 1번", ...body }] });
    expect(ids(d)).toContain("business_succession");
  });
});

function amendmentForm(transferDate: string, over: Partial<AssetForm>) {
  return { lawChangeNotices: amendment2027FormNotices(form(transferDate, [asset(1, over)])) };
}
