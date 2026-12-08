/**
 * RO2612 pdf-transfer-09 — 일괄 PDF 신고서 머리·코드 행의 자산 열 라벨에 토지 성격(독립 나대지·부수토지).
 * 종전: PDF용 aggregate 메타에 landNatureMap이 없어 «양도가액 — 자산 2»로 찍혔다(화면 열은 «자산 2 (독립 나대지)»).
 * 화면 신고서 표와 PDF가 같은 맵(`bundledLandNatureMap`)을 쓴다. 값은 그대로 — 라벨만.
 */
import { it, expect } from "vitest";
import { calculateTransferTaxAggregate } from "@/lib/tax-engine/transfer-tax-aggregate";
import { makeMockRates, baseTransferInput } from "@/__tests__/tax-engine/_helpers/mock-rates";
import { aggregateToFilingResult } from "@/components/calc/results/BundledAllocationCard";
import { bundledLandNatureMap } from "@/components/calc/results/BundledAllocationCard";
import { buildFilingHeadPdfRows } from "@/components/calc/results/transfer/filing-head-pdf-rows";
import type { TransferFormData } from "@/lib/stores/calc-wizard-store";

it("독립 나대지 토지 자산 → PDF 머리 행 «양도가액 — 자산 2 (독립 나대지)»", () => {
  const base = (id: string, label: string, over: Record<string, unknown>) => ({ ...baseTransferInput({ isOneHousehold: false, householdHousingCount: 0, ...over } as never), propertyId: id, propertyLabel: label });
  const agg = calculateTransferTaxAggregate({ taxYear: 2024, annualBasicDeductionUsed: 0, properties: [
    base("primary", "자산 1", { propertyType: "housing", householdHousingCount: 2, transferPrice: 600_000_000, acquisitionPrice: 400_000_000, acquisitionDate: new Date("2015-01-01"), transferDate: new Date("2024-06-01") }),
    base("asset-2", "자산 2", { propertyType: "land", transferPrice: 300_000_000, acquisitionPrice: 100_000_000, acquisitionDate: new Date("2015-01-01"), transferDate: new Date("2024-06-01") }),
  ] } as never, makeMockRates());
  const formData = { assets: [{ assetId: "primary", assetKind: "housing" }, { assetId: "asset-2", assetKind: "land", landNature: "standalone" }] } as unknown as TransferFormData;
  const landNatureMap = bundledLandNatureMap(agg, formData);
  expect(landNatureMap?.get("asset-2")).toBe("standalone");
  const rows = buildFilingHeadPdfRows({ result: aggregateToFilingResult(agg), aggregate: { properties: agg.properties, aggregated: agg, landNatureMap } as never });
  expect(rows.map((r) => r.label)).toContain("양도가액 — 자산 2 (독립 나대지)");
  // 토지 성격 입력이 없으면 맵 자체가 없다(라벨 suffix 없음 — 종전 화면 규칙)
  expect(bundledLandNatureMap(agg, { assets: [{ assetId: "primary", assetKind: "housing" }, { assetId: "asset-2", assetKind: "land" }] } as unknown as TransferFormData)).toBeUndefined();
});
