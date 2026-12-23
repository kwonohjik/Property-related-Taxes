/**
 * anchor: 일반건물 수용(조특법 §77) × 비사업용 토지 — 호별 감면의 C는 **세액 계산이 그 파트에 준 기본공제**다
 *
 * 일반건물 카드는 기본공제를 세율 높은 파트부터 준다. 감면 쪽만 「소득세법」 §103② 순서로 다시 배분하면 비사업용(8호) 감면이 산출세액 × 15%를 넘는다
 * (장기거주주택 기본공제를 넣으며 한 번 끊겼다 — 2026-12-01 양도 총세액 349,362,679 → 349,204,454).
 */
import { expect, it, vi } from "vitest";
import { NextRequest } from "next/server";

vi.mock("@/lib/db/tax-rates", async (importOriginal) => {
  const actual = await importOriginal<typeof import("@/lib/db/tax-rates")>();
  return { ...actual, preloadTaxRates: vi.fn(async (_t: unknown, d: Date) => actual.loadFallbackTransferRates(d)) };
});
vi.mock("@/lib/api/rate-limit", () => ({
  checkRateLimit: vi.fn(() => ({ allowed: true, limit: 999, remaining: 999, resetAt: 0 })), getClientIp: () => "127.0.0.1", shouldBypassRateLimit: () => true,
}));

import { POST } from "@/app/api/calc/transfer/route";
import { buildTransferTaxRequestBody } from "@/lib/calc/transfer-tax-api";
import { makeDefaultAsset } from "@/lib/stores/calc-wizard-asset-factory";
import { createDefaultTransferFormData, type TransferFormData } from "@/lib/stores/calc-wizard-store";

it.each([["2026-12-01", 349_362_679], ["2027-06-01", 340_469_718]])("%s 양도 → 총 %i, 8호 감면은 산출세액 × 15% 이하", async (transferDate, total) => {
  const form = {
    ...createDefaultTransferFormData(), transferDate, contractTotalPrice: "2000000000", bundledSaleMode: "actual", isOneHousehold: false, householdHousingCount: "0",
    assets: [{
      ...makeDefaultAsset(1), assetKind: "general_building", addressJibun: "제주시 1-1", regionCode: "5011010100", acquisitionCause: "purchase", gbBuildingAcquisitionCause: "purchase",
      isSeparateAcquisition: true, hasSeperateLandAcquisitionDate: true, landAcquisitionDate: "2021-03-01", acquisitionDate: "2023-06-01", useEstimatedAcquisition: true,
      landAcqMode: "estimated", buildingAcqMode: "estimated", gbLandArea: "3000", gbBuildingFootprintArea: "100", gbZoneType: "commercial", gbBuildingArea: "300",
      gbTransferLandPricePerSqm: "1500000", gbTransferBuildingValue: "300000000", gbAcqLandPricePerSqm: "750000", gbAcqBuildingValue: "150000000",
      standardPriceAtTransfer: "1800000000", actualSalePrice: "2000000000",
    }],
  } as unknown as TransferFormData;
  const body = { ...buildTransferTaxRequestBody(form), reductions: [{ type: "public_expropriation", cashCompensation: 2_000_000_000, bondCompensation: 0, businessApprovalDate: "2025-01-01" }] };
  const res = await POST(new NextRequest("http://localhost/api/calc/transfer", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(body) }));
  const json = await res.json();
  expect(res.status, JSON.stringify(json).slice(0, 400)).toBe(200);
  const r = json.data.aggregated;
  expect(r.totalTax).toBe(total);
  for (const row of r.reductionBreakdown[0].clauseRows) expect(row.raw).toBeLessThanOrEqual(Math.floor(row.calculatedTax * 0.15));
});
