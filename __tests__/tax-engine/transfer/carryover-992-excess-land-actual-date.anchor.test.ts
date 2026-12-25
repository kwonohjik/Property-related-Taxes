/**
 * anchor — 이월과세 주택의 §99의2 「취득 후 5년 이내」 판정(배율 초과 토지 제외)은 **실제 취득일**(증여 등기접수일)로 한다.
 *
 * §77 감면의 취득 시기를 위해 분리 감면 입력에 증여자 취득일을 얹는데(`withAdoptedAcquisitionDates`), §99의2 판정까지 그 날짜를 읽으면
 * 「5년 경과」로 보여 초과 토지가 감면에 남는다(총세액 51,402,000 — 본 감면 판정은 증여일 기준이라 감면은 그대로 적용된다).
 */
import { describe, it, expect } from "vitest";
import { calculateTransferTax } from "@/lib/tax-engine/transfer-tax";
import { composeSplitCarryover } from "@/lib/tax-engine/transfer-split-carryover-compose";
import { baseTransferInput, makeMockRates } from "../_helpers/mock-rates";

// eslint-disable-next-line @typescript-eslint/no-explicit-any
type Any = any;
const D = (s: string) => new Date(s);
const rates = makeMockRates();
const R992 = {
  type: "unsold_99_2", houseType992: "existing_one_house", contractDate992: D("2013-04-10"), acquisitionPrice992: 200_000_000, exclusiveAreaSqm992: 84,
  meetsHouseTypeRequirement992: true, meetsOneHouseSellerRequirement992: true, isNotRecontract992: true, hasConfirmationSeal992: true, isOfficetel992: false,
  standardPriceAtAcquisition992: 200_000_000, standardPriceAt5Years992: 300_000_000, standardPriceAtTransfer992: 500_000_000,
};
const DONOR = { donorAcquisitionDate: "2000-03-01", donorAcquisitionPrice: 100_000_000 };
const carryover = composeSplitCarryover({
  carryoverGiftEvent: { giftRegistryDate: "2013-05-01", giftTaxCalculated: 0, giftTaxBase: 200_000_000, donorRelation: "lineal" },
  landCarryoverPart: DONOR, buildingCarryoverPart: DONOR, landAcquisitionPrice: 100_000_000, buildingAcquisitionPrice: 100_000_000,
} as never);

const run = (transferDate: string): Any =>
  calculateTransferTax(
    baseTransferInput({
      propertyType: "housing", transferPrice: 1_000_000_000, transferDate: D(transferDate), acquisitionPrice: 0, isOneHousehold: false, householdHousingCount: 2,
      residencePeriodMonths: 0, isRegulatedArea: false, wasRegulatedAtAcquisition: false, isSeparateAcquisition: true, landAcqMode: "actual", buildingAcqMode: "actual",
      landAcquisitionPrice: 100_000_000, buildingAcquisitionPrice: 100_000_000, landStandardPriceAtTransfer: 800_000_000, buildingStandardPriceAtTransfer: 200_000_000,
      acquisitionDate: D("2013-05-01"), landAcquisitionDate: D("2013-05-01"), buildingFootprintArea: 55, acquisitionArea: 1000, appurtenantLandZone: "non_urban",
      reductions: [R992], acquisitionCause: "carryover_gift", landAcquisitionCause: "carryover_gift", ...carryover,
    } as never),
    rates,
  );

describe("이월과세 × §99의2 5년 이내 — 배율 초과 토지 제외", () => {
  it.each([
    ["2016-06-01", 153_469_053, 144_588_851],
    ["2018-02-01", 150_200_356, 141_062_679],
  ] as const)("%s 양도: 증여일부터 5년 이내라 초과 토지를 감면에서 뺀다", (transferDate, reduction, total) => {
    const r = run(transferDate);
    expect(r.splitDetail.nonBusinessLandPart.gain).toBe(315_000_000);
    expect(r.unsold992Detail.partWise.excludedIncome).toBeGreaterThan(0);
    expect(r.reductionAmount).toBe(reduction);
    expect(r.totalTax).toBe(total);
  });
});
