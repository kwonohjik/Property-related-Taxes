/**
 * 겸용 PHD Case A 4부분 안분 — 환산취득가액 원 단위 정합 anchor (2026-12-22)
 *
 * 결함: 4부분 환산취득가액을 합계 C11 = INT(총 양도가액 × 역산 취득시 개별주택가격 ÷ 양도시 합계)로 먼저 정하고 소수 그대로 나눠
 * 부분값이 소수였다. 결과 화면 표(부분별 절사 합 83,842,085)·상세명세서(주택·상가 합 절사 83,842,087)·산출근거(C11 83,842,088)가
 * 서로 달랐고, 양도차익 표시 산식(양도가액 − 환산취득가액 − 개산공제)도 1원씩 맞지 않았다(교재 가평 A겸용주택).
 *
 * 정정: 부분마다 양도가액 × 취득시 기준시가(역산 개별주택가격 안분분) ÷ 양도시 기준시가를 원 단위로 절사하고 합계는 네 부분의 합.
 * 교재(양도코리아) 신고서도 부분별 환산의 합이다 — 교재 입력값으로 상가토지 열(51,900,286 · 996,654 · 642,047,845)이 그대로 나온다.
 * 상가건물·주택은 교재와 1원 다르다: 취득시 기준시가 안분(Row 35)을 원 단위로 절사하고 끝수를 상가건물에 두는 것(엑셀 사례 anchor)과
 * 주택을 토지·건물로 나눠 각각 절사하는 것(교재는 주택 통합계산) 때문이다 — 이번 정정 범위 밖.
 */
import { describe, it, expect } from "vitest";
import { calcMixedUseTransferTax } from "@/lib/tax-engine/transfer-tax-mixed-use";
import { makeMockRates } from "../_helpers/mock-rates";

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

describe("겸용 PHD 4부분 환산취득가액 — 합계·주택·상가·부분이 원 단위로 맞는다 (가평 · 앱 입력)", () => {
  const r = calcMixedUseTransferTax(1_300_000_000, new Date("2026-02-16"), asset, makeMockRates());
  const fp = r.housingPart.phdResult!.fourPartApportionment!;
  const parts = [fp.housingLandAcqPrice, fp.housingBuildingAcqPrice, fp.commercialLandAcqPrice, fp.commercialBuildingAcqPrice];

  it("네 부분이 모두 정수이고 합계 = 네 부분의 합 = 주택 + 상가 환산취득가액", () => {
    for (const v of parts) expect(Number.isInteger(v)).toBe(true);
    expect(fp.totalEstAcq).toBe(parts.reduce((a, b) => a + b, 0));
    expect(r.housingPart.estimatedAcquisitionPrice).toBe(fp.housingLandAcqPrice + fp.housingBuildingAcqPrice);
    expect(r.commercialPart.estimatedAcquisitionPrice).toBe(fp.commercialLandAcqPrice + fp.commercialBuildingAcqPrice);
    expect(r.housingPart.estimatedAcquisitionPrice + r.commercialPart.estimatedAcquisitionPrice).toBe(fp.totalEstAcq);
  });

  it("부분 양도차익 = 양도가액 − 환산취득가액 − 개산공제 (원 단위)", () => {
    expect(fp.housingLandGain).toBe(fp.housingLandTransferPrice - fp.housingLandAcqPrice - fp.housingLandLumpDed);
    expect(fp.housingBuildingGain).toBe(fp.housingBuildingTransferPrice - fp.housingBuildingAcqPrice - fp.housingBuildingLumpDed);
    expect(fp.commercialLandGain).toBe(fp.commercialLandTransferPrice - fp.commercialLandAcqPrice - fp.commercialLandLumpDed);
    expect(fp.commercialBuildingGain).toBe(
      fp.commercialBuildingTransferPrice - fp.commercialBuildingAcqPrice - fp.commercialBuildingLumpDed,
    );
  });

  it("값 고정 — 주택토지 24,427,334 · 주택건물 2,420,569 · 상가토지 51,855,191 · 상가건물 5,138,993 (합 83,842,087)", () => {
    expect(parts).toEqual([24_427_334, 2_420_569, 51_855_191, 5_138_993]);
    expect(fp.totalEstAcq).toBe(83_842_087);
  });
});

/** 교재 입력값(상가 취득시·최초공시 근린생활시설 용도 · 주택건물 최초공시 아파트 용도) — 교재 신고서와 대조. */
describe("겸용 PHD 4부분 환산취득가액 — 교재 입력값 대조", () => {
  const tb = {
    ...asset,
    acquisitionStandardPrice: { ...asset.acquisitionStandardPrice, commercialBuildingPrice: 6_890_152 },
    preHousingDisclosure: {
      ...asset.preHousingDisclosure,
      buildingStdPriceAtFirstDisclosure: 3_590_050,
      commercialBuildingStdPriceAtAcq: 6_890_152,
      commercialBuildingStdPriceAtFirstDisclosure: 6_257_940,
    },
  };
  const r = calcMixedUseTransferTax(1_300_000_000, new Date("2026-02-16"), tb, makeMockRates());
  const fp = r.housingPart.phdResult!.fourPartApportionment!;

  it("상가토지 = 교재 (취득 51,900,286 · 개산 996,654 · 차익 642,047,845)", () => {
    expect([fp.commercialLandAcqPrice, fp.commercialLandLumpDed, fp.commercialLandGain]).toEqual([51_900_286, 996_654, 642_047_845]);
  });

  it("상가건물 4,653,608 (교재 4,653,607) · 주택 26,871,252 (교재 통합 26,871,253) — 위 범위 밖 1원 차이", () => {
    expect([fp.commercialBuildingAcqPrice, fp.commercialBuildingLumpDed, fp.commercialBuildingGain]).toEqual([4_653_608, 89_364, 6_662_800]);
    expect([fp.housingAcqPriceSum, fp.housingLumpDedSum, fp.housingGainSum]).toEqual([26_871_252, 516_015, 566_262_176]);
  });
});
