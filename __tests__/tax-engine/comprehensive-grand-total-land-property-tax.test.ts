/**
 * anchor: RO2612 view-acq-prop-comp-16 (X-comp-total) — 종부세 결과 「재산세 (참고)」·「종합 납부 합계」에 토지분 재산세 포함
 *
 * 사용자 결정: 최상위 totalPropertyTax(참고 표시용 재산세)와 grandTotal에 토지분(종합합산·별도합산) 재산세도 넣는다.
 * 토지분 재산세 = 토지분 결과의 ②ⓐ 재산세 부과세액(propertyTaxCredit.propertyTaxAmount).
 * 종부세(주택분·토지분 결정세액·공제할 재산세액)는 바뀌지 않는다 — 공제용 재산세(ⓐ·⑪)는 그대로다.
 */
import { describe, it, expect } from "vitest";
import { calculateComprehensiveTax } from "@/lib/tax-engine/comprehensive-tax";
import type { ComprehensiveTaxInput, LandParcelInput } from "@/lib/tax-engine/types/comprehensive.types";

// 교재 사례11 별도합산 필지 — ②ⓐ 140,400,000 (comprehensive-land-case10-11 LD-A2)
const SEP: LandParcelInput[] = [
  { parcelId: "pc1", jurisdiction: "강원 평창군", area: 100_000, shareRatio: 0.5, officialPricePerSqm: 180_000 },
  { parcelId: "y1", jurisdiction: "경기 용인시", name: "용인-1", area: 100_000, shareRatio: 1, officialPricePerSqm: 140_000 },
  { parcelId: "y2", jurisdiction: "경기 용인시", name: "용인-2", area: 200_000, shareRatio: 1, officialPricePerSqm: 140_000 },
];

const HOUSES: ComprehensiveTaxInput["properties"] = [
  { propertyId: "H1", assessedValue: 1_500_000_000, exclusionType: "none" },
  { propertyId: "H2", assessedValue: 800_000_000, exclusionType: "none" },
];

// 종합합산 집계 직접입력 — ②ⓐ 5,800,000 (교재 사례10 값)
const AGG = { totalOfficialValue: 1_800_000_000, propertyTaxBase: 1_260_000_000, propertyTaxAmount: 5_800_000 };

const sumHousing = (r: ReturnType<typeof calculateComprehensiveTax>) =>
  r.properties.reduce((s, p) => s + p.propertyTax, 0);

describe("X-comp-total — 토지분 재산세가 「재산세 (참고)」·「종합 납부 합계」에 들어간다", () => {
  it("토지만(사례11 별도합산·직전 총세액 1.5억 상한): 재산세 (참고) = 140,400,000 · 종합 납부 합계 = 토지분 종부세 + 140,400,000", () => {
    const r = calculateComprehensiveTax({
      assessmentYear: 2022,
      isOneHouseOwner: false,
      properties: [],
      landSeparateParcels: SEP,
      landSeparatePreviousYearTotalTax: 150_000_000,
    } as ComprehensiveTaxInput);
    const sep = r.separateLandTax!;
    expect(sep.propertyTaxCredit.propertyTaxAmount, "전제: 사례11 ②ⓐ").toBe(140_400_000);
    expect(sep.totalTax, "종부세 불변: 별도합산 총납부세액").toBe(101_520_000);
    expect(r.totalPropertyTax).toBe(140_400_000);
    expect(r.grandTotal).toBe(101_520_000 + 140_400_000);
  });

  it("주택 + 토지(종합합산 집계·사례11 별도합산): 재산세 (참고) = 주택분 + 종합합산 ⓐ + 별도합산 ⓐ", () => {
    const r = calculateComprehensiveTax({
      assessmentYear: 2022,
      isOneHouseOwner: false,
      properties: HOUSES,
      landAggregate: AGG,
      landSeparateParcels: SEP,
    } as ComprehensiveTaxInput);
    const housingPt = sumHousing(r);
    expect(housingPt, "전제: 주택분 재산세 있음").toBeGreaterThan(0);
    expect(r.aggregateLandTax!.propertyTaxCredit.propertyTaxAmount).toBe(5_800_000);
    expect(r.totalPropertyTax).toBe(housingPt + 5_800_000 + 140_400_000);
    expect(r.grandTotal).toBe(
      r.totalHousingTax + r.aggregateLandTax!.totalTax + r.separateLandTax!.totalTax + r.totalPropertyTax,
    );
    // 공제용 재산세(주택분 ⓐ)는 토지분을 섞지 않는다 — 세액 불변
    expect(r.propertyTaxCredit.totalPropertyTax).toBe(housingPt);
  });

  it("주택만: 재산세 (참고) = 주택분 재산세 합 (종전과 같음)", () => {
    const r = calculateComprehensiveTax({
      assessmentYear: 2022,
      isOneHouseOwner: false,
      properties: HOUSES,
    } as ComprehensiveTaxInput);
    expect(r.totalPropertyTax).toBe(sumHousing(r));
    expect(r.grandTotal).toBe(r.totalHousingTax + r.totalPropertyTax);
  });

  it("주택 + 토지: 종부세(주택분·토지분)는 토지 유무로 바뀌지 않는다", () => {
    const base = { assessmentYear: 2022, isOneHouseOwner: false, properties: HOUSES } as ComprehensiveTaxInput;
    const housingOnly = calculateComprehensiveTax(base);
    const withLand = calculateComprehensiveTax({ ...base, landAggregate: AGG, landSeparateParcels: SEP });
    expect(withLand.determinedHousingTax).toBe(housingOnly.determinedHousingTax);
    expect(withLand.totalHousingTax).toBe(housingOnly.totalHousingTax);
    expect(withLand.propertyTaxCredit.creditAmount).toBe(housingOnly.propertyTaxCredit.creditAmount);
  });
});
