/**
 * ⑦ 결과 — 겸용 §164⑦ Case A 4부분 안분 환산취득가액 산식 (2026-12-22, 교재 가평 A겸용주택)
 *
 * 종전 주택 산식은 「전체 환산취득가 C11 × 취득시 주택분 ÷ 역산 개별주택가격」이었고, C11(83,842,088)이 표 합계(85)·상세명세서(87)와
 * 달랐다. 상가 산식은 안분 전 취득시 상가부분 기준시가(84,459,249.4)를 분자로 보여 값(56,994,…)이 검산되지 않았다.
 * 이제 둘 다 부분별 환산식(양도가액 × 취득시 환산 개별주택가격 몫 ÷ 양도시 기준시가)이고 숫자는 엔진 echo 그대로다.
 */
import { describe, it, expect, afterEach } from "vitest";
import { render, cleanup } from "@testing-library/react";
import { MixedUseResultCard } from "@/components/calc/results/mixed-use/MixedUseResultCard";
import { calcMixedUseTransferTax } from "@/lib/tax-engine/transfer-tax-mixed-use";
import { makeMockRates } from "../tax-engine/_helpers/mock-rates";

afterEach(cleanup);

const asset = {
  isMixedUseHouse: true as const,
  commercialBuildingBaseArea: 80.23,
  commercialBuildingLocalStdPrice: 8_896_800,
  residentialFloorArea: 37.79,
  nonResidentialFloorArea: 80.23,
  buildingFootprintArea: 80.23,
  totalLandArea: 198.3,
  landAcquisitionDate: new Date("1985-01-01"),
  buildingAcquisitionDate: new Date("1985-01-01"),
  transferStandardPrice: {
    housingPrice: 380_000_000,
    commercialBuildingPrice: 7_300_930,
    landPricePerSqm: 3_300_000,
  },
  acquisitionStandardPrice: {
    housingPrice: undefined,
    commercialBuildingPrice: 7_615_431,
    landPricePerSqm: 570_058,
  },
  isOneHouseExempt: false,
  isMetropolitanArea: true,
  zoneType: "residential" as const,
  residencePeriodYears: 0,
  usePreHousingDisclosure: true,
  preHousingDisclosure: {
    firstDisclosureDate: new Date("2005-04-30"),
    firstDisclosureHousingPrice: 150_000_000,
    landPricePerSqmAtAcquisition: 570_058,
    buildingStdPriceAtAcquisition: 3_587_026,
    landPricePerSqmAtFirstDisclosure: 1_700_000,
    buildingStdPriceAtFirstDisclosure: 3_249_940,
    transferHousingPrice: 380_000_000,
    landPricePerSqmAtTransfer: 3_300_000,
    buildingStdPriceAtTransfer: 3_627_840,
    commercialBuildingStdPriceAtAcq: 7_615_431,
    commercialBuildingStdPriceAtFirstDisclosure: 6_899_780,
    totalTransferPriceForFourPart: 1_300_000_000,
  },
  partialUsageChange: {
    direction: "house_to_commercial" as const,
    usageChangeDate: new Date("2011-08-05"),
  },
};

describe("⑦ 겸용 PHD 4부분 — 환산취득가액 산식", () => {
  it("[R-4P-1] 주택·상가 모두 부분별 환산식 · 종전 C11 산출근거 없음", () => {
    const r = calcMixedUseTransferTax(1_300_000_000, new Date("2026-02-16"), asset, makeMockRates());
    render(<MixedUseResultCard breakdown={r} />);
    const text = document.body.textContent ?? "";
    expect(text).toContain("4부분 안분 — 주택부분 = 주택토지분 24,427,334 + 주택건물분 2,420,569");
    expect(text).toContain("시행령 §164⑦ 4부분 안분 — 토지·건물 부분별 환산의 합: 주택토지 583,546,773");
    expect(text).toContain("시행령 §164⑦ 4부분 안분 — 토지·건물 부분별 환산의 합: 상가토지 694,944,785");
    expect(text).not.toContain("산출근거: 전체 환산취득가");
    expect(text).not.toContain("§97: 상가 양도가액");
  });
});
