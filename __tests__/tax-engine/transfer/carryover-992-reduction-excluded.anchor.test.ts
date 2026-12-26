/**
 * anchor — 이월과세 증여로 받은 주택에는 §99의2를 적용하지 않는다(사용자 결정 2026-12-26 — 「최초로 매매계약」 요건, 서울고법 2018누71351).
 *
 * 종전에는 감면이 적용돼 이 파일이 「5년 이내」 판정의 날짜와 초과 토지 제외를 고정했다.
 * 배율 초과 토지 분리는 여기서 단언하지 않는다 — 두 파트 모두 이월과세가 배제되면 분리되지 않는 별건(`transfer-tax-split-carryover.ts` `isSeparateAcquisition` 재파생)이 있다.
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

describe("이월과세 × §99의2 — 감면 배제", () => {
  it.each(["2016-06-01", "2018-02-01"])("%s 양도: 감면 0 + 고지", (transferDate) => {
    const r = run(transferDate);
    expect(r.unsold992Detail).toBeUndefined();
    expect(r.reductionAmount).toBe(0);
    expect(r.warnings?.some((w: string) => w.includes("§99의2") && w.includes("이월과세"))).toBe(true);
  });
});
