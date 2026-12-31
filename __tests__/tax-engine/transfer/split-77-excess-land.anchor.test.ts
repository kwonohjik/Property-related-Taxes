/**
 * anchor — 토지·건물을 따로 취득한 주택 × 조특법 §77(수용): 토지만 취득 시기 요건을 채우면 배율 초과 부수토지의 소득도 감면대상이다
 * (사용자 승인 2026-12-25 · mock 세율).
 *
 * 종전: 5B 토지 파트의 소득에 초과분이 빠져 단건 감면이 절반이었다(6,382,187). 다건 집계는 두 토지 파트의 소득을 모두 세어 12,764,375였다.
 * 독립 검산: 이내 토지 + 초과 토지(비사업용) + 건물을 자산 세 장으로 나눠 다건 엔진에 넣은 값.
 */
import { describe, expect, it } from "vitest";
import { calculateTransferTax } from "@/lib/tax-engine/transfer-tax";
import { calculateTransferTaxAggregate } from "@/lib/tax-engine/transfer-tax-aggregate";
import type { TransferTaxInput } from "@/lib/tax-engine/types/transfer.types";
import { baseTransferInput, makeMockRates } from "../_helpers/mock-rates";

const rates = makeMockRates();
const d = (s: string) => new Date(s);
const T = "2026-02-16";
const E77 = (cash: number) => ({ type: "public_expropriation", cashCompensation: cash, bondCompensation: 0, businessApprovalDate: d("2025-06-01") });
const asset = (o: object) => baseTransferInput({ isOneHousehold: false, householdHousingCount: 2, residencePeriodMonths: 0, expenses: 0, annualBasicDeductionUsed: 0, transferDate: d(T), ...o } as Partial<TransferTaxInput>);
const aggregate = (xs: TransferTaxInput[]) =>
  calculateTransferTaxAggregate({ taxYear: 2026, properties: xs.map((x, i) => ({ ...x, propertyId: `A${i}`, propertyLabel: `A${i}` })), annualBasicDeductionUsed: 0 } as never, rates);
/** 토지 6억(취득 2.5억) · 건물 4억(취득 1.5억) · 정착면적 55㎡ × 10배 = 550㎡까지 부수토지 — `area` 1,100㎡면 절반이 초과 */
const house = (land: string, bld: string, area = 1100) =>
  asset({
    propertyType: "housing", transferPrice: 1e9, acquisitionPrice: 4e8, acquisitionDate: d(bld), landAcquisitionDate: d(land), isSeparateAcquisition: true, landAcqMode: "actual", buildingAcqMode: "actual",
    landTransferPrice: 6e8, buildingTransferPrice: 4e8, landStandardPriceAtTransfer: 6e8, buildingStandardPriceAtTransfer: 4e8, landAcquisitionPrice: 2.5e8, buildingAcquisitionPrice: 1.5e8,
    buildingFootprintArea: 55, acquisitionArea: area, appurtenantLandZone: "non_urban", reductions: [E77(1e9)],
  });
const cards = (land: string, bld: string) => [
  ...[false, true].map((nbl) => asset({ propertyType: "land", householdHousingCount: 0, transferPrice: 3e8, acquisitionPrice: 1.25e8, acquisitionDate: d(land), isNonBusinessLand: nbl, reductions: [E77(3e8)] })),
  asset({ propertyType: "housing", transferPrice: 4e8, acquisitionPrice: 1.5e8, acquisitionDate: d(bld), reductions: [E77(4e8)] }),
];
const pw = (x: TransferTaxInput) => calculateTransferTax(x, rates).publicExpropriationDetail!.partWise;

describe("§77 5B × 배율 초과 부수토지", () => {
  it("토지만 요건 충족 — 이내분 122,500,000 + 초과분 122,500,000이 감면대상이다", () => {
    const x = house("2010-01-01", "2023-12-01"), r = calculateTransferTax(x, rates);
    expect(pw(x)).toMatchObject({ eligiblePart: "land", eligibleIncome: 245_000_000, excludedIncome: 250_000_000, basicDeductionOnExcluded: 2_500_000 });
    // 495,000,000 − 2,500,000 = 492,500,000 × 40% − 25,940,000 = 171,060,000 · 감면소득 245,000,000 × 15%
    expect([r.calculatedTax, r.reductionAmount]).toEqual([171_060_000, 12_764_375]);
    for (const a of [aggregate([x]), aggregate(cards("2010-01-01", "2023-12-01"))]) expect([a.calculatedTax, a.reductionAmount]).toEqual([171_060_000, 12_764_375]);
  });
  it("건물만 요건 충족이면 초과분은 감면대상이 아니다 — 종전 값", () => {
    const x = house("2023-12-01", "2010-01-01"), r = calculateTransferTax(x, rates);
    expect(pw(x)).toMatchObject({ eligiblePart: "building", eligibleIncome: 175_000_000, excludedIncome: 350_000_000 });
    expect([r.calculatedTax, r.reductionAmount]).toEqual([183_510_000, 9_219_401]);
  });
  it("초과분이 없으면 종전 값", () => {
    expect(pw(house("2010-01-01", "2023-12-01", 550))).toMatchObject({ eligibleIncome: 245_000_000, excludedIncome: 250_000_000 });
  });
});
