/**
 * anchor — 2028.1.1. 이후 양도 비사업용 토지 +20%p · 장기보유 소득공제 배제 (계획서 `transfer-2027-amendment.plan.md` PR-10)
 *
 * [법령] 소득세법(2026.12.22. 공포) §104①8호 · 9호(+20%p) · §95④3호(비사업용 토지 공제 배제) — 2028.1.1. 이후 양도분(부칙 §1 1호·§11).
 *   지방세법 §103의3①8호 · 9호는 +1천분의 10 그대로라 개인지방소득세는 국세의 10%가 아니다.
 * 배제 조건은 「2028.1.1. 이후 양도이고 비사업용 토지로 보지 않는 토지(deemedBusiness)가 아님」이다. 가산율 0(위기취득)은 배제 조건이 아니다.
 * 기대값은 전부 법정 산식 손계산이다.
 */
import { describe, it, expect } from "vitest";
import { NextRequest } from "next/server";
import { calculateTransferTax, type TransferTaxInput } from "@/lib/tax-engine/transfer-tax";
import { calculateStockTransferTax } from "@/lib/tax-engine/stock-transfer/stock-transfer-tax";
import type { StockTransferInput } from "@/lib/tax-engine/stock-transfer/types/stock-transfer.types";
import { calculateProgressiveTax } from "@/lib/tax-engine/tax-utils";
import type { MixedUseAssetInput } from "@/lib/tax-engine/types/transfer-mixed-use.types";
import { POST as crossPOST } from "@/app/api/calc/cross-104-5/route";
import { RATE_LIMIT_BYPASS_HEADER } from "@/lib/api/rate-limit";
import { calcMixedUseTransferTaxIdN } from "../_helpers/mixed-use-identity-std";
import { makeMockRates, baseTransferInput } from "../_helpers/mock-rates";
import { splitNonBusinessLandNotes } from "@/components/calc/results/transfer/FilingFormTableFinancials";
import { passingBlockShareholderGate } from "../stock-transfer/_block-shareholder-fixture";

const rates = makeMockRates();
const D = (s: string) => new Date(s);

/** 비사업용 토지 단건 — 차익 = 양도가액 − 취득가액 */
const nblLand = (date: string, o: Partial<TransferTaxInput> = {}) =>
  baseTransferInput({
    propertyType: "land", isNonBusinessLand: true, transferDate: D(date), acquisitionDate: D("2014-06-01"),
    transferPrice: 1_000_000_000, acquisitionPrice: 500_000_000, expenses: 0, householdHousingCount: 0,
    isOneHousehold: false, residencePeriodMonths: 0, annualBasicDeductionUsed: 0, ...o,
  });

describe("N-1 · L-7 — 단건 비사업용 토지", () => {
  it("N-1: 2027-12-31은 종전(+10%p · 표1 26%) — 국세 157,810,000 · 지방 15,781,000", () => {
    const r = calculateTransferTax(nblLand("2027-12-31"), rates);
    // 5억 − 공제 1억3천만 − 250만 = 3억6,750만 × 50% − 25,940,000
    expect(r.longTermHoldingDeduction).toBe(130_000_000);
    expect(r.calculatedTax).toBe(157_810_000);
    expect(r.surchargeRate).toBe(0.1);
    expect(r.localIncomeTax).toBe(15_781_000);
  });
  it("N-1: 2028-01-01은 +20%p · 공제 0 — 국세 272,560,000 · 지방 22,281,000", () => {
    const r = calculateTransferTax(nblLand("2028-01-01"), rates);
    // 4억9,750만 × 60% − 25,940,000 = 272,560,000 / 지방(국세 눈금 50%) 222,810,000 ÷ 10
    expect(r.longTermHoldingDeduction).toBe(0);
    expect(r.lthdExclusionReason).toBe("non_business_land_2028");
    expect(r.taxBase).toBe(497_500_000);
    expect(r.calculatedTax).toBe(272_560_000);
    expect(r.surchargeRate).toBe(0.2);
    expect(r.localIncomeTax).toBe(22_281_000);
  });
  it("L-7: 20억/5억 · 10년 · 2028-06-01 — 국세 907,435,000 · 지방 75,768,500", () => {
    const r = calculateTransferTax(
      nblLand("2028-06-01", { acquisitionDate: D("2018-06-01"), transferPrice: 2_000_000_000 }),
      rates,
    );
    expect(r.calculatedTax).toBe(907_435_000);
    expect(r.localIncomeTax).toBe(75_768_500);
  });
  it("위기취득(2009.3.16.~2012.12.31.) 토지는 가산 0이어도 공제는 배제한다", () => {
    const r = calculateTransferTax(nblLand("2028-06-01", { acquisitionDate: D("2010-06-01") }), rates);
    expect(r.nblSurchargeExcluded).toBe(true);
    expect(r.longTermHoldingDeduction).toBe(0);
    // 4억9,750만 × 40% − 25,940,000
    expect(r.calculatedTax).toBe(173_060_000);
  });
  it("일부만 비사업용(70%) — 비사업용 파트만 공제 0, 그 밖의 파트는 표1 26%", () => {
    const i = nblLand("2028-06-01", { nonBusinessLandAreaRatio: 0.7 });
    const r = calculateTransferTax(i, rates);
    // 사업용 1억5천만 × 28%(2014-06-01 → 2028-06-01 = 14년)
    expect(r.longTermHoldingDeduction).toBe(42_000_000);
    expect(r.nblPartLthd?.nonBusinessDeduction).toBe(0);
  });
});

/** 토지·건물 취득일이 다른 자산 — 토지만 비사업용 */
const splitNbl = (date: string) =>
  baseTransferInput({
    propertyType: "building", isNonBusinessLand: true, isOneHousehold: false, householdHousingCount: 0, residencePeriodMonths: 0,
    transferDate: D(date), acquisitionDate: D("2015-01-01"), landAcquisitionDate: D("2005-06-01"), isSeparateAcquisition: true,
    landAcqMode: "actual", buildingAcqMode: "actual", transferPrice: 900_000_000, acquisitionPrice: 400_000_000,
    landTransferPrice: 600_000_000, buildingTransferPrice: 300_000_000, landAcquisitionPrice: 200_000_000, buildingAcquisitionPrice: 200_000_000,
    landStandardPriceAtTransfer: 600_000_000, buildingStandardPriceAtTransfer: 300_000_000, expenses: 0,
  });

describe("분리취득 — 배제는 토지 파트에만(건물은 비사업용 토지가 아니다)", () => {
  it("2028-06-01: 토지 0 · 건물 13년 26%", () => {
    const r = calculateTransferTax(splitNbl("2028-06-01"), rates);
    expect(r.splitDetail?.land.longTermDeduction).toBe(0);
    expect(r.splitDetail?.building.longTermDeduction).toBe(26_000_000);
    expect(r.longTermHoldingDeduction).toBe(26_000_000);
  });
  it("2027-12-31: 토지 30% · 건물 26% (종전)", () => {
    const r = calculateTransferTax(splitNbl("2027-12-31"), rates);
    expect(r.splitDetail?.land.longTermDeduction).toBe(120_000_000);
    expect(r.splitDetail?.building.longTermDeduction).toBe(26_000_000);
  });
});

const rentalException: NonNullable<TransferTaxInput["rentalHousingException"]> = {
  applyException: true, scenario: "A",
  rentalUnits: [{
    businessRegistrationDate: D("2018-06-01"), rentalRegistrationDate: D("2018-06-01"), rentalCategory: "long_general",
    rentalAcquisitionType: "purchase", isApartment: false, region: "non-metro", isExcluded918Rule: false,
    standardPriceAtRentalStart: 250_000_000, hasMinimum2Units: false, rentalMonths: 96, rentalAutoTermination: false, requirementsConfirmed: true,
  }],
};
/** 배율 초과 60㎡ 고가 거주주택 — 초과분 차익 = 14억 × 60/660 = 127,272,727 */
const excessHouse = (date: string, rhe: boolean, o: Partial<TransferTaxInput> = {}) =>
  baseTransferInput({
    transferPrice: 2_000_000_000, acquisitionPrice: 300_000_000, landTransferPrice: 1_600_000_000, buildingTransferPrice: 400_000_000,
    landStandardPriceAtTransfer: 1_600_000_000, buildingStandardPriceAtTransfer: 400_000_000, landAcquisitionPrice: 200_000_000,
    buildingAcquisitionPrice: 100_000_000, acquisitionDate: D("2014-09-01"), landAcquisitionDate: D("2008-07-01"), transferDate: D(date),
    isSeparateAcquisition: true, landAcqMode: "actual", buildingAcqMode: "actual", buildingFootprintArea: 60, acquisitionArea: 660,
    appurtenantLandZone: "non_urban", residencePeriodMonths: 60, isOneHousehold: true, householdHousingCount: 1, expenses: 0,
    annualBasicDeductionUsed: 0, ...(rhe ? { rentalHousingException: rentalException } : {}), ...o,
  } as Partial<TransferTaxInput>);

describe("X-2 — 배율 초과 토지분의 공제", () => {
  for (const rhe of [false, true]) {
    const label = rhe ? "§155⑳ 특례" : "일반 분리취득";
    it(`${label}: 2027-12-31은 표1 30% = 38,181,818`, () => {
      const nb = calculateTransferTax(excessHouse("2027-12-31", rhe), rates).splitDetail!.nonBusinessLandPart!;
      expect([nb.gain, nb.longTermRate, nb.longTermDeduction]).toEqual([127_272_727, 0.3, 38_181_818]);
    });
    it(`${label}: 2028-01-01은 0`, () => {
      const nb = calculateTransferTax(excessHouse("2028-01-01", rhe), rates).splitDetail!.nonBusinessLandPart!;
      expect([nb.gain, nb.longTermRate, nb.longTermDeduction]).toEqual([127_272_727, 0, 0]);
    });
    it(`${label}: 수용 의제(비사업용 토지로 보지 않음) 초과분은 2028년에도 표1을 유지한다`, () => {
      const nb = calculateTransferTax(
        excessHouse("2028-06-01", rhe, { transferCause: "public_expropriation", appurtenantExcessFacts: { expropriationNoticeDate: D("2019-01-01") } } as Partial<TransferTaxInput>),
        rates,
      ).splitDetail!.nonBusinessLandPart!;
      expect(nb.deemedBusiness).toBeDefined();
      expect(nb.longTermDeduction).toBe(38_181_818);
    });
  }

  /** 겸용 1세대1주택 — 초과 100㎡ 파트만 과세 */
  const mixed: MixedUseAssetInput = {
    isMixedUseHouse: true, residentialFloorArea: 150, nonResidentialFloorArea: 100, buildingFootprintArea: 100, totalLandArea: 400,
    landAcquisitionDate: D("2015-06-01"), buildingAcquisitionDate: D("2015-06-01"),
    transferStandardPrice: { housingPrice: 500_000_000, commercialBuildingPrice: 100_000_000, landPricePerSqm: 2_000_000 },
    acquisitionStandardPrice: { housingPrice: 350_000_000, commercialBuildingPrice: 80_000_000, landPricePerSqm: 1_500_000 },
    residencePeriodYears: 10, isMetropolitanArea: true, zoneType: "residential", isOneHouseExempt: true, buildingUnit: "gu",
  };
  const BRACKETS = [
    { min: 0, max: 14_000_000, rate: 0.06, deduction: 0 }, { min: 14_000_001, max: 50_000_000, rate: 0.15, deduction: 1_260_000 },
    { min: 50_000_001, max: 88_000_000, rate: 0.24, deduction: 5_760_000 }, { min: 88_000_001, max: 150_000_000, rate: 0.35, deduction: 15_440_000 },
    { min: 150_000_001, max: 300_000_000, rate: 0.38, deduction: 19_940_000 },
  ];
  const oracle = (income: number, add: number) =>
    calculateProgressiveTax(income - 2_500_000, BRACKETS) + Math.floor((income - 2_500_000) * add);

  it("겸용: 2027-12-31은 표1 24% · +10%p", () => {
    const r = calcMixedUseTransferTaxIdN(1_000_000_000, D("2027-12-31"), mixed, rates);
    const nb = r.nonBusinessLandPart!;
    expect([nb.longTermDeductionRate, nb.additionalRate]).toEqual([0.24, 0.1]);
    expect(r.total.transferTax).toBe(oracle(nb.incomeAmount, 0.1));
  });
  it("겸용: 2028-01-01은 공제 0 · +20%p", () => {
    const r = calcMixedUseTransferTaxIdN(1_000_000_000, D("2028-01-01"), mixed, rates);
    const nb = r.nonBusinessLandPart!;
    expect([nb.longTermDeductionRate, nb.longTermDeductionAmount, nb.additionalRate]).toEqual([0, 0, 0.2]);
    expect(nb.incomeAmount).toBe(nb.transferGain);
    expect(r.total.transferTax).toBe(oracle(nb.incomeAmount, 0.2));
  });
});

describe("N-2 — §104①9호 주식", () => {
  const stock = (date: string): StockTransferInput => ({
    marketType: "other_asset", isMajorShareholder: false, selfShareRatio: 0, selfMarketCap: 0, isLargestShareholderGroup: false,
    combinedShareRatio: 0, combinedMarketCap: 0, priorYearEndDate: D("2027-12-31"), ...passingBlockShareholderGate(D(date)),
    isHeavyRealEstateForRate: false, isHeavyRealEstateForValuation: false, isSmallMediumEnterprise: false, isMidsizeEnterprise: false,
    isListedSmallShareholder: false, isVentureCompany: false, isKOTCTrading: false, acquisitionDate: D("2020-01-01"), transferDate: D(date),
    shareCount: 100, totalIssuedShares: 1_000_000, acquisitionCause: "purchase", transferPriceMode: "actual", perShareTransferPrice: 3_010_000,
    acquisitionMode: "actual", perShareAcquisitionPrice: 10_000, acquiredBeforeListing: false, tradingHaltAtTransfer: false, bookLost: false,
    expenseMode: "actual", actualExpenses: 0, filingType: "preliminary", filingDate: D("2028-08-31"), isElectronicFiling: false,
    filingViolation: "none", isFraudulent: false, isInternationalTransaction: false, realEstateGroupBasicDeductionUsed: 0,
    nblRatioOfCorpAssets: 0.6,
  });
  it.each([
    ["2027-12-31", 122_860_000],
    ["2028-01-01", 152_610_000],
  ])("과세표준 2억9,750만 · %s — 국세 %i · 지방 12,286,000", (date, national) => {
    const r = calculateStockTransferTax(stock(date));
    expect([r.calculatedTax, r.localIncomeTax]).toEqual([national, 12_286_000]);
  });
});

describe("§104⑤ 크로스 — 8호 + 9호", () => {
  const side = (taxBase: number, tax: number) => ({
    taxBase, clause1TaxBase: 0, clause1Tax: 0, nblClauseTaxBase: taxBase, nblClauseTax: tax, clause2Tax: tax,
  });
  const run = async (taxYear: number) => {
    const res = await crossPOST(new NextRequest("http://localhost/api/calc/cross-104-5", {
      method: "POST",
      headers: { "content-type": "application/json", [RATE_LIMIT_BYPASS_HEADER]: "1" },
      body: JSON.stringify({ taxYear, realEstate: side(497_500_000, 222_810_000), otherAsset: side(297_500_000, 122_860_000) }),
    }));
    return (await res.json()).data;
  };
  it("2027 과세기간 377,460,000 · 2028 과세기간 456,960,000", async () => {
    // 795,000,000 × 52%(2027) − 35,940,000 / × 62%(2028) − 35,940,000
    expect((await run(2027)).merged89Tax).toBe(377_460_000);
    expect((await run(2028)).merged89Tax).toBe(456_960_000);
  });
});

describe("배제를 말하는 표시 — 공제 0인 파트를 「표1」이라 적지 않는다", () => {
  it.each([false, true])("배율 초과분 echo(§155⑳ %s): 2028년에만 배제 표지", (rhe) => {
    const nb = (date: string) => calculateTransferTax(excessHouse(date, rhe), rates).splitDetail!.nonBusinessLandPart!;
    expect(nb("2027-12-31").lthdExcluded2028).toBeUndefined();
    const part = nb("2028-01-01");
    expect(part.lthdExcluded2028).toBe(true);
    const land = calculateTransferTax(excessHouse("2028-01-01", rhe), rates).splitDetail!.land;
    const note = splitNonBusinessLandNotes(land, part).ltDeduction;
    expect(note).toContain("§95④3호");
    expect(note).not.toContain("표1");
  });
  it("일부만 비사업용(토지 면적 50%)인 분리 자산 — 산식이 공제액 60,000,000을 만든다", () => {
    // 토지 차익 4억 중 비사업용 2억은 공제 0 · 남은 2억 × 30%
    const r = calculateTransferTax({ ...splitNbl("2028-06-01"), nonBusinessLandAreaRatio: 0.5 }, rates);
    expect(r.splitDetail!.land.longTermDeduction).toBe(60_000_000);
    const formula = r.steps.find((s) => s.label === "장기보유특별공제")!.formula;
    expect(formula).toContain("(400,000,000 − 비사업용분 200,000,000) × 30% = 60,000,000");
  });
});
