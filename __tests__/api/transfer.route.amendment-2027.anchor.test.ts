/**
 * 2026.12.22. 공포 개정세법 고지·계산 기준 표지 — 폼 → ④ → ⑫ → route 응답 (계획서 transfer-2027-amendment §6.1 PR-1)
 *
 * - 표지(`lawRevisionLevel`)가 네 갈래 응답(단건·일괄·겸용·다건)에 모두 실린다 — 빠지면 새 결과가 이력에서 「개정 전 기준 계산」으로 표시된다.
 * - 사업용 토지 파트에는 토지 고지가 붙지 않는다(일반건물·겸용 함께 양도).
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
import { createDefaultTransferFormData } from "@/lib/stores/calc-wizard-store";
import type { AssetForm, TransferFormData } from "@/lib/stores/calc-wizard-store";
import { makeDefaultAsset } from "@/lib/stores/calc-wizard-asset-factory";
import { CURRENT_LAW_REVISION_LEVEL } from "@/lib/tax-engine/data/amendment-2027-notice";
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

describe("계산 기준 표지와 고지", () => {
  it("단건 토지", async () => {
    const d = await calc("2028-06-01", asset(1, { ...LAND, isNonBusinessLand: true }));
    expect(d.mode).toBe("single");
    expect(d.lawRevisionLevel).toBe(CURRENT_LAW_REVISION_LEVEL);
    expect(ids(d.result)).toEqual(["nbl_designated_area"]);
  });
  it("일반건물 — 토지 파트가 있어도 2026-12-01·2027년 고지 없음, 비사업용 아님 2028년도 없음", async () => {
    for (const td of ["2026-12-01", "2027-06-01", "2028-06-01"]) {
      const d = await calc(td, asset(1, GB));
      expect(d.mode).toBe("bundled");
      expect(d.lawRevisionLevel).toBe(CURRENT_LAW_REVISION_LEVEL);
      expect(d.aggregated.properties.length).toBeGreaterThan(1);
      // D-1 — 2028년부터 주택이 아닌 건물의 기업승계 고지(조특법 §30의8②)
      expect(ids(d.aggregated)).toEqual(td >= "2028" ? ["business_succession"] : []);
    }
  });
  it("겸용(§163⑨ 비교 경로) 단건과 함께 양도 — 상가 부수토지에 토지 고지가 붙지 않는다", async () => {
    const alone = await calc("2028-06-01", asset(1, MIXED));
    expect(alone.mode).toBe("mixed-use");
    expect(alone.lawRevisionLevel).toBe(CURRENT_LAW_REVISION_LEVEL);
    expect(ids(alone.result)).toEqual(["business_succession", "long_residence_deduction"]);
    const together = await calc("2028-06-01", asset(1, MIXED), asset(2, GB));
    expect(together.mode).toBe("bundled");
    expect(ids(together.aggregated)).toEqual(["long_residence_deduction", "business_succession"]);
  });
  it("겸용 일부 용도변경 — 함께 양도해도 용도변경 고지가 남는다", async () => {
    const changed = asset(1, { ...MIXED, acquisitionCause: "purchase", inheritanceStartDate: "", decedentAcquisitionDate: "", mixedHousingInheritedValueOverride: "", mixedCommercialInheritedValueOverride: "", useEstimatedAcquisition: true, hasPartialUsageChange: true, partialChangeDirection: "house_to_commercial", partialChangeDate: "2012-06-01" });
    const alone = await calc("2028-06-01", changed);
    expect(ids(alone.result)).toEqual(["business_succession", "long_residence_deduction", "usage_conversion"]);
    const together = await calc("2028-06-01", changed, asset(2, GB));
    expect(ids(together.aggregated)).toEqual(["long_residence_deduction", "usage_conversion", "business_succession"]);
  });
  it("다건", async () => {
    const body = buildTransferTaxRequestBody(form("2028-06-01", [asset(1, { ...LAND, isNonBusinessLand: true })])) as Record<string, unknown>;
    const d = await post(MULTI, { taxYear: 2028, annualBasicDeductionUsed: 0, basicDeductionAllocation: "EARLIEST_TRANSFER", properties: [{ propertyId: "p1", propertyLabel: "양도 1번", ...body }] });
    expect(d.lawRevisionLevel).toBe(CURRENT_LAW_REVISION_LEVEL);
    expect(ids(d)).toEqual(["nbl_designated_area"]);
  });
});
