/**
 * anchor — 토지·건물 파트별 이월과세 × 배율 초과 부수토지.
 *
 * 두 파트 모두 이월과세가 배제되면 취득일이 같은 증여일이 되어(비-별개) 초과분이 분리되지 않았다(안내도 없음).
 * 파트별 평가액을 입력받았으므로 적용·배제와 무관하게 분리한다 (소득세법 §89①3호·§104의3①5호, 시행령 §154⑦).
 */
import { describe, it, expect } from "vitest";
import { calculateTransferTax } from "@/lib/tax-engine/transfer-tax";
import { composeSplitCarryover } from "@/lib/tax-engine/transfer-split-carryover-compose";
import { baseTransferInput, makeMockRates } from "../_helpers/mock-rates";

// eslint-disable-next-line @typescript-eslint/no-explicit-any
type Any = any;
const D = (s: string) => new Date(s);
const rates = makeMockRates();
const run = (giftValue: number, over: Record<string, unknown> = {}): Any => {
  const carry = composeSplitCarryover({
    carryoverGiftEvent: { giftRegistryDate: "2013-05-01", giftTaxCalculated: 0, giftTaxBase: 200_000_000, donorRelation: "lineal" },
    landCarryoverPart: { donorAcquisitionDate: "2000-03-01", donorAcquisitionPrice: 100_000_000 },
    buildingCarryoverPart: { donorAcquisitionDate: "2000-03-01", donorAcquisitionPrice: 100_000_000 },
    landAcquisitionPrice: giftValue, buildingAcquisitionPrice: giftValue,
  } as never);
  return calculateTransferTax(
    baseTransferInput({
      propertyType: "housing", transferPrice: 2_000_000_000, transferDate: D("2016-06-01"), acquisitionPrice: 0, isOneHousehold: false, householdHousingCount: 2,
      residencePeriodMonths: 0, isRegulatedArea: false, wasRegulatedAtAcquisition: false, isSeparateAcquisition: false, landAcqMode: "actual", buildingAcqMode: "actual",
      landAcquisitionPrice: giftValue, buildingAcquisitionPrice: giftValue, landStandardPriceAtTransfer: 800_000_000, buildingStandardPriceAtTransfer: 200_000_000,
      acquisitionDate: D("2013-05-01"), landAcquisitionDate: D("2013-05-01"), buildingFootprintArea: 55, acquisitionArea: 1000, appurtenantLandZone: "non_urban",
      reductions: [], acquisitionCause: "carryover_gift", landAcquisitionCause: "carryover_gift", ...carry, ...over,
    } as never),
    rates,
  );
};

describe("파트별 이월과세 × 배율 초과 부수토지", () => {
  it("두 파트 모두 배제(증여일 취득) — 450㎡ 초과분을 분리한다", () => {
    const r = run(100_000_000);
    expect(r.splitDetail.land.carryover.judgment).toBe("excluded");
    // 토지 양도차익 1,500,000,000 × 450 / 1000
    expect(r.splitDetail.nonBusinessLandPart.gain).toBe(675_000_000);
  });
  it("두 파트 모두 적용(증여자 취득일이 같음) — 종전과 같이 분리한다", () => {
    const r = run(900_000_000);
    expect(r.splitDetail.land.carryover.judgment).toBe("applied");
    expect(r.splitDetail.nonBusinessLandPart.gain).toBe(675_000_000);
  });
  it("배제 × 1세대1주택 — 초과분은 비과세에서 빠진다", () => {
    const r = run(100_000_000, { isOneHousehold: true, householdHousingCount: 1, transferPrice: 1_000_000_000, transferDate: D("2018-06-01"), residencePeriodMonths: 60 });
    expect(r.splitDetail.nonBusinessLandPart.gain).toBeGreaterThan(0);
    expect(r.totalTax).toBeGreaterThan(0);
  });
});
