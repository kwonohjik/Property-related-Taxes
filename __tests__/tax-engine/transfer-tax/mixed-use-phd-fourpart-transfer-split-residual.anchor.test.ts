/**
 * 겸용 PHD Case A 4부분 안분 — 양도가액 끝수 정합 anchor (2026-12-22)
 *
 * 결함: 4부분 양도가액을 「총 양도가액 × 각 부분 기준시가 ÷ 합계」로 네 번 따로 절사하고 끝수를 상가건물 하나에 몰았다.
 * 바깥 안분(`apportionTransferPrice` — 주택분을 절사하고 상가분 = 총액 − 주택분)과 절사 지점이 달라
 * 주택 토지분 + 주택 건물분이 주택 양도가액보다 1원 작고, 상가 토지분 + 상가 건물분이 상가 양도가액보다 1원 컸다
 * (교재 가평 A겸용주택: 주택 593,649,443 ↔ 4부분 합 593,649,442 · 상가건물 11,405,773 ↔ 교재 11,405,772).
 *
 * 정정: 주택·상가 양도가액을 바깥 안분과 같은 값으로 먼저 정하고, 각각을 토지·건물로 다시 나눈다(끝수는 건물분).
 * 입력은 교재 사례를 앱 화면(건물기준시가 일괄 계산 — 취득시·최초공시 상가는 당시 주택 용도, 재일46014-2396)으로 넣은 값.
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

describe("겸용 PHD 4부분 안분 — 양도가액 끝수 정합 (가평 A겸용주택)", () => {
  const r = calcMixedUseTransferTax(1_300_000_000, new Date("2026-02-16"), asset, makeMockRates());
  const fp = r.housingPart.phdResult!.fourPartApportionment!;

  it("바깥 안분: 주택 593,649,443 · 상가 706,350,557", () => {
    expect(r.apportionment.housingTransferPrice).toBe(593_649_443);
    expect(r.apportionment.commercialTransferPrice).toBe(706_350_557);
  });

  it("주택 토지분 + 건물분 = 주택 양도가액", () => {
    expect(fp.housingLandTransferPrice + fp.housingBuildingTransferPrice).toBe(r.apportionment.housingTransferPrice);
    expect(fp.housingTransferPriceSum).toBe(r.apportionment.housingTransferPrice);
  });

  it("상가 토지분 + 건물분 = 상가 양도가액 (교재 694,944,785 · 11,405,772)", () => {
    expect(fp.commercialLandTransferPrice).toBe(694_944_785);
    expect(fp.commercialBuildingTransferPrice).toBe(11_405_772);
    expect(fp.commercialTransferPriceSum).toBe(r.apportionment.commercialTransferPrice);
  });

  it("주택 토지분 583,546,773 · 건물분 10,102,670 (끝수는 건물분)", () => {
    expect(fp.housingLandTransferPrice).toBe(583_546_773);
    expect(fp.housingBuildingTransferPrice).toBe(10_102_670);
  });
});

/**
 * 바깥 안분 값 주입(`housingTransferPriceForFourPart`)을 지키는 anchor.
 * 바깥 안분은 상가부수토지 기준시가를 원 단위로 절사(`multiplyByArea`)하고 4부분은 단가 × 면적 원값을 쓴다.
 * ㎡당 3,300,003원이면 상가부수토지가 444,840,404.4원이라 두 식의 주택 양도가액이 1원 갈린다
 * (바깥 593,649,155 · 4부분 자체 계산 593,649,154) — 주입이 빠지면 이 케이스만 어긋난다.
 */
describe("겸용 PHD 4부분 안분 — 주택 양도가액은 바깥 안분 값을 쓴다", () => {
  const lp = 3_300_003;
  const r = calcMixedUseTransferTax(
    1_300_000_000,
    new Date("2026-02-16"),
    {
      ...asset,
      transferStandardPrice: { ...asset.transferStandardPrice, landPricePerSqm: lp },
      preHousingDisclosure: { ...asset.preHousingDisclosure, landPricePerSqmAtTransfer: lp },
    },
    makeMockRates(),
  );
  const fp = r.housingPart.phdResult!.fourPartApportionment!;

  it("주택 593,649,155 = 4부분 주택 토지+건물 · 상가 = 4부분 상가 토지+건물", () => {
    expect(r.apportionment.housingTransferPrice).toBe(593_649_155);
    expect(fp.housingLandTransferPrice + fp.housingBuildingTransferPrice).toBe(593_649_155);
    expect(fp.commercialLandTransferPrice + fp.commercialBuildingTransferPrice).toBe(
      r.apportionment.commercialTransferPrice,
    );
  });
});

/**
 * 함께 양도(묶음) 경로 — 겸용 서브엔진은 이 자산 몫(`allocatedSalePrice`)을 양도가액으로 받지만
 * API의 `totalTransferPriceForFourPart`는 묶음 전체 계약가(`form.contractTotalPrice`)다(`buildMixedUsePayload` 공유).
 * 4부분 총액은 이 자산의 양도가액(바깥 주택 + 상가)이어야 한다 — 종전에는 묶음 전체 계약가를 4부분으로 나눠
 * 이 자산의 양도차익이 묶음 전체 기준으로 커졌다.
 */
describe("겸용 PHD 4부분 안분 — 함께 양도 몫 650,000,000 (API 총액은 묶음 전체 1,300,000,000)", () => {
  const r = calcMixedUseTransferTax(650_000_000, new Date("2026-02-16"), asset, makeMockRates());
  const fp = r.housingPart.phdResult!.fourPartApportionment!;

  it("4부분 합 = 이 자산 양도가액, 주택·상가 각각 바깥 안분과 같다", () => {
    expect(r.apportionment.housingTransferPrice + r.apportionment.commercialTransferPrice).toBe(650_000_000);
    expect(fp.housingLandTransferPrice + fp.housingBuildingTransferPrice).toBe(r.apportionment.housingTransferPrice);
    expect(fp.commercialLandTransferPrice + fp.commercialBuildingTransferPrice).toBe(
      r.apportionment.commercialTransferPrice,
    );
  });
});
