/**
 * anchor ⑦ — 겸용주택 취득가액 총액 안분(법 §100②) 산식. 실거래가·감정/매매사례 총액 경로의 주택분·상가분 취득가액 행이
 * 환산 산식(「양도가액 × 취득시 개별주택공시가격 0 (미공시) / 양도시 …」)으로 떨어지던 결함(2026-12-04 실측) 회귀 가드.
 * ⚠️ 시료는 취득가·기준시가가 양도 쪽의 같은 배율이 **아니어야** 한다 — 같은 배율이면 틀린 산식도 금액이 우연히 맞는다(실측 사례).
 */
import { describe, it, expect, afterEach, vi } from "vitest";
import { render, cleanup } from "@testing-library/react";

vi.mock("next/navigation", () => ({ useRouter: () => ({ push: vi.fn() }) }));

import { MixedUseResultCard } from "@/components/calc/results/mixed-use/MixedUseResultCard";
import { calcMixedUseTransferTaxIdN as calc } from "../tax-engine/_helpers/mixed-use-identity-std";
import { makeMockRates } from "../tax-engine/_helpers/mock-rates";
import type { MixedUseAssetInput } from "@/lib/tax-engine/types/transfer-mixed-use.types";

afterEach(cleanup);
const D = (s: string) => new Date(s);
const asset = (over: Partial<MixedUseAssetInput> = {}): MixedUseAssetInput => ({
  isMixedUseHouse: true,
  residentialFloorArea: 150,
  nonResidentialFloorArea: 100,
  buildingFootprintArea: 100,
  totalLandArea: 200,
  landAcquisitionDate: D("2015-01-01"),
  buildingAcquisitionDate: D("2015-01-01"),
  transferStandardPrice: { housingPrice: 500_000_000, commercialBuildingPrice: 100_000_000, landPricePerSqm: 2_000_000 },
  acquisitionStandardPrice: { housingPrice: 300_000_000, commercialBuildingPrice: 70_000_000, landPricePerSqm: 1_200_000 },
  residencePeriodYears: 9,
  isMetropolitanArea: true,
  zoneType: "residential",
  isOneHouseExempt: true,
  ...over,
});
// 상가분 취득시 기준시가 = 건물 70,000,000 + 토지 1,200,000 × 80㎡(200 × 100/250) = 166,000,000 · 합계 466,000,000
const HOUSING_ACQ = Math.floor((400_000_000 * 300_000_000) / 466_000_000); // 257,510,729

describe.each([
  ["취득 실거래가", { useActualAcquisition: true }],
  ["감정가액·매매사례가액", { useAppraisalSalesAcquisition: true }],
] as const)("%s 4억 총액 안분", (label, flag) => {
  const b = calc(1_000_000_000, D("2024-06-01"), asset({ ...flag, acquisitionActualTotalPrice: 400_000_000 }), makeMockRates());

  it("엔진 — 취득가액은 §100② 안분 · echo가 그 안분 근거값", () => {
    expect(b.housingPart.estimatedAcquisitionPrice).toBe(HOUSING_ACQ);
    expect(b.commercialPart.estimatedAcquisitionPrice).toBe(400_000_000 - HOUSING_ACQ);
    expect(b.acquisitionApportionment).toEqual({ totalAcqPrice: 400_000_000, housingStd: 300_000_000, commercialStd: 166_000_000 });
  });

  it("화면 — 주택분·상가분 산식이 총액 × 취득시 기준시가 비율이다(환산 산식·「미공시」 없음)", () => {
    const t = render(<MixedUseResultCard breakdown={b} />).container.textContent ?? "";
    expect(t).toContain(`소득세법 §100 ②: ${label} 총액 400,000,000`);
    expect(t).toContain("취득시 주택분 기준시가 300,000,000");
    expect(t).toContain("취득시 상가분 기준시가 166,000,000");
    expect(t).toContain("취득시 기준시가 합계 466,000,000");
    expect(t).not.toContain("(미공시)");
    expect(t).not.toContain("§97: 상가 양도가액");
    expect(t).not.toContain("§97: 주택 양도가액");
  });
});

it("환산 경로는 echo가 없고 종전 §97 산식 그대로", () => {
  const b = calc(1_000_000_000, D("2024-06-01"), asset(), makeMockRates());
  expect(b.acquisitionApportionment).toBeUndefined();
  const t = render(<MixedUseResultCard breakdown={b} />).container.textContent ?? "";
  expect(t).toContain("§97: 주택 양도가액");
  expect(t).not.toContain("소득세법 §100 ②: ");
});
