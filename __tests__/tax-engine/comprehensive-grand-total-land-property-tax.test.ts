/**
 * anchor: RO2612 view-acq-prop-comp-16 (X-comp-total) — 종부세 결과 「재산세 (참고)」·「종합 납부 합계」에 토지분 재산세 포함
 *
 * 사용자 결정: 최상위 totalPropertyTax(참고 표시용 재산세)와 grandTotal에 토지분(종합합산·별도합산) 재산세도 넣는다.
 * 토지분 재산세 = 토지분 결과의 ②ⓐ 재산세 부과세액(propertyTaxCredit.propertyTaxAmount).
 * 종부세(주택분·토지분 결정세액·공제할 재산세액)는 바뀌지 않는다 — 공제용 재산세(ⓐ·⑪)는 그대로다.
 *
 * 리뷰 반영: 주택분이 종부세 비대상 주택의 재산세도 참고로 넣는 것과 똑같이, 기본공제 이하(종부세 비대상) 토지도
 * 사용자가 입력한(또는 필지로 계산된) 재산세를 참고 값으로 넣는다. 공제용 ⓐ(비대상이면 0)와는 섞지 않고
 * 토지 결과의 참고 echo(referencePropertyTaxAmount)를 쓴다.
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

describe("X-comp-total 리뷰 반영 — 종부세 비대상 토지의 입력 재산세도 「재산세 (참고)」·「종합 납부 합계」에 들어간다", () => {
  // 종합합산 기본공제 5억 «이하»(경계값) — 종부세 비대상
  const AGG_UNDER = { totalOfficialValue: 500_000_000, propertyTaxBase: 350_000_000, propertyTaxAmount: 1_000_000 };
  // 별도합산 기본공제 80억 «이하»(경계값) — 종부세 비대상, 두 필지 재산세 합 10,000,000
  const SEP_UNDER = [
    { landId: "s1", publicPrice: 5_000_000_000, propertyTaxBase: 3_500_000_000, propertyTaxAmount: 6_000_000 },
    { landId: "s2", publicPrice: 3_000_000_000, propertyTaxBase: 2_100_000_000, propertyTaxAmount: 4_000_000 },
  ];

  it("주택 + 비대상 종합합산(5억): 재산세 (참고) = 주택분 + 1,000,000 · 공제용 ⓐ는 0 그대로 · 종부세 불변", () => {
    const base = { assessmentYear: 2022, isOneHouseOwner: false, properties: HOUSES } as ComprehensiveTaxInput;
    const housingOnly = calculateComprehensiveTax(base);
    const r = calculateComprehensiveTax({ ...base, landAggregate: AGG_UNDER });
    const agg = r.aggregateLandTax!;
    expect(agg.isSubjectToTax, "전제: 비대상").toBe(false);
    expect(agg.totalTax).toBe(0);
    expect(agg.propertyTaxCredit.propertyTaxAmount, "공제용 ⓐ는 비대상이면 0 — 섞지 않는다").toBe(0);
    expect(agg.propertyTaxCredit.creditAmount).toBe(0);
    expect(agg.referencePropertyTaxAmount).toBe(1_000_000);
    expect(r.totalPropertyTax).toBe(sumHousing(r) + 1_000_000);
    expect(r.grandTotal).toBe(r.totalHousingTax + r.totalPropertyTax);
    expect(r.determinedHousingTax).toBe(housingOnly.determinedHousingTax);
    expect(r.totalHousingTax).toBe(housingOnly.totalHousingTax);
    expect(r.propertyTaxCredit.creditAmount).toBe(housingOnly.propertyTaxCredit.creditAmount);
    expect(r.grandTotal).toBe(housingOnly.grandTotal + 1_000_000);
  });

  it("토지만 비대상 별도합산(80억): 재산세 (참고) = 종합 납부 합계 = 10,000,000 · 토지분 종부세 0", () => {
    const r = calculateComprehensiveTax({
      assessmentYear: 2022,
      isOneHouseOwner: false,
      properties: [],
      landSeparate: SEP_UNDER,
    } as ComprehensiveTaxInput);
    const sep = r.separateLandTax!;
    expect(sep.isSubjectToTax, "전제: 비대상").toBe(false);
    expect(sep.totalTax).toBe(0);
    expect(sep.propertyTaxCredit.propertyTaxAmount, "공제용 ⓐ는 비대상이면 0 — 섞지 않는다").toBe(0);
    expect(sep.referencePropertyTaxAmount).toBe(10_000_000);
    expect(r.totalHousingTax).toBe(0);
    expect(r.totalPropertyTax).toBe(10_000_000);
    expect(r.grandTotal).toBe(10_000_000);
  });

  it("필지 모드 비대상 종합합산(3억): 재산세 (참고) = 지자체별 부과 재산세 합", () => {
    const r = calculateComprehensiveTax({
      assessmentYear: 2022,
      isOneHouseOwner: false,
      properties: [],
      landAggregateParcels: [
        { parcelId: "a1", jurisdiction: "경기 용인시", area: 1_000, shareRatio: 1, officialPricePerSqm: 300_000 },
      ],
    } as ComprehensiveTaxInput);
    const agg = r.aggregateLandTax!;
    expect(agg.isSubjectToTax, "전제: 비대상").toBe(false);
    const imposed = (agg.perJurisdiction ?? []).reduce((s, j) => s + j.imposedTax, 0);
    expect(imposed, "전제: 필지 재산세 있음").toBeGreaterThan(0);
    expect(r.totalPropertyTax).toBe(imposed);
    expect(r.grandTotal).toBe(imposed);
  });

  it("과세 대상 토지: 참고 echo = 공제용 ⓐ (종전 값과 같음)", () => {
    const r = calculateComprehensiveTax({
      assessmentYear: 2022,
      isOneHouseOwner: false,
      properties: [],
      landAggregate: AGG,
      landSeparateParcels: SEP,
    } as ComprehensiveTaxInput);
    expect(r.aggregateLandTax!.referencePropertyTaxAmount).toBe(5_800_000);
    expect(r.separateLandTax!.referencePropertyTaxAmount).toBe(140_400_000);
    expect(r.totalPropertyTax).toBe(5_800_000 + 140_400_000);
  });
});
