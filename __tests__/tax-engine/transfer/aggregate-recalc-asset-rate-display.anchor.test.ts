/**
 * anchor — 연간 합산의 자산 행은 통산·기본공제 뒤 **합산 재계산이 그 자산에 적용한** 세율·누진공제·가산율·호를 싣는다.
 *
 * [결함] `buildPropertyBreakdowns`가 `appliedRate`·`progressiveDeduction`·`surchargeRate`·`rateClause`를 통산 전 단건 값으로 싣고
 *   `refCalculatedTax`를 「통산 뒤 과세표준 × 단건 세율 − 단건 누진공제」로 냈다. 통산·기본공제로 누진구간만 바뀌어도 틀리고
 *   (기본공제만 적용한 자산 1건 15,185,000 ↔ 15,240,000), 승자 호가 뒤바뀌면 중과 세율·코드가 남는다(0.72 · 34,260,000 ↔ 0.6 · 58,500,000).
 *   신고 세액(세율군·합계)은 재계산 값이라 맞다 — 이 anchor도 고치기 전후 같은 합계를 단언한다.
 *
 * 상세명세서·신고서가 읽는 필드라 그 산식과 ③ 코드도 함께 단언한다.
 */
import { describe, it, expect } from "vitest";
import { calculateTransferTaxAggregate } from "@/lib/tax-engine/transfer-tax-aggregate";
import type { AggregateTransferInput, PerPropertyBreakdown } from "@/lib/tax-engine/types/transfer-aggregate.types";
import type { TransferTaxInput } from "@/lib/tax-engine/types/transfer.types";
import { loadFallbackTransferRates } from "@/lib/db/tax-rates";
import { buildCalculatedTaxFormula } from "@/components/calc/results/transfer/DetailedStatementFormulaBuilders";
import { resolveFilingRateCode } from "@/components/calc/results/transfer/filing-rate-code";
import { baseTransferInput } from "../_helpers/mock-rates";

const TD = new Date("2026-09-18");
const asset = (gain: number, acquiredOn: string, o: Partial<TransferTaxInput> = {}) => {
  const transferPrice = 2_000_000_000;
  return baseTransferInput({
    transferPrice, acquisitionPrice: transferPrice - gain, transferDate: TD, acquisitionDate: new Date(acquiredOn),
    residencePeriodMonths: 0, ...o,
  });
};
const house3 = { householdHousingCount: 3, isRegulatedArea: true, wasRegulatedAtAcquisition: true } as const;
const house2 = { householdHousingCount: 2, isRegulatedArea: true, wasRegulatedAtAcquisition: true } as const;
/** 사업용 토지 차손(10년 넘게 보유) */
const lossLand = (loss: number) => asset(-loss, "2014-01-01", { propertyType: "land", householdHousingCount: 0 });

const run = (...props: TransferTaxInput[]) =>
  calculateTransferTaxAggregate(
    { taxYear: 2026, annualBasicDeductionUsed: 0, properties: props.map((p, i) => ({ ...p, propertyId: `p${i + 1}`, propertyLabel: `자산 ${i + 1}` })) } as unknown as AggregateTransferInput,
    loadFallbackTransferRates(TD),
  );

const rateOf = (p: PerPropertyBreakdown) => ({
  appliedRate: p.appliedRate,
  progressiveDeduction: p.progressiveDeduction,
  surchargeRate: p.surchargeRate,
  rateClause: p.rateClause,
  surchargeShortTermClause: p.surchargeShortTermClause,
  nonBusinessLandShortTerm: p.nonBusinessLandShortTerm,
  refCalculatedTax: p.refCalculatedTax,
  refDeterminedTax: p.refDeterminedTax,
});
const codeOf = (p: PerPropertyBreakdown, assetKind: "housing" | "land" | "right_to_move_in" | "presale_right" = "housing") =>
  resolveFilingRateCode({
    rateClause: p.rateClause, assetKind, appliedRate: p.appliedRate, transferDate: "2026-09-18",
    nonBusinessLandShortTerm: p.nonBusinessLandShortTerm, surchargeShortTermClause: p.surchargeShortTermClause,
  });
const groupOf = (agg: ReturnType<typeof run>) => agg.groupTaxes.reduce((s, g) => s + g.groupCalculatedTax, 0);

describe("누진 구간만 바뀌는 자산 — 호는 같다", () => {
  it("S1 기본공제만 (자산 1건) — 35% 구간 → 24% 구간", () => {
    const agg = run(asset(90_000_000, "2024-03-01", { householdHousingCount: 2 }));
    const p = agg.properties[0];
    expect(groupOf(agg)).toBe(15_240_000);
    expect(rateOf(p)).toMatchObject({ appliedRate: 0.24, progressiveDeduction: 5_760_000, rateClause: "104-1-1", refCalculatedTax: 15_240_000, refDeterminedTax: 15_240_000 });
    expect(buildCalculatedTaxFormula(p)).toBe("87,500,000 × 24% - 5,760,000 = 15,240,000");
  });
  it("S2 누진 자산 + 차손 — 42% 구간 → 15% 구간", () => {
    const agg = run(asset(600_000_000, "2024-03-01", { householdHousingCount: 2 }), lossLand(550_000_000));
    const p = agg.properties[0];
    expect(groupOf(agg)).toBe(5_865_000);
    expect(rateOf(p)).toMatchObject({ appliedRate: 0.15, progressiveDeduction: 1_260_000, refCalculatedTax: 5_865_000 });
    expect(buildCalculatedTaxFormula(p)).toBe("47,500,000 × 15% - 1,260,000 = 5,865,000");
  });
  it("S13 3주택 2년 이상 — 중과 유지, 구간 하락", () => {
    const agg = run(asset(900_000_000, "2014-01-01", house3), lossLand(800_000_000));
    const p = agg.properties[0];
    expect(groupOf(agg)).toBe(47_935_000);
    expect(rateOf(p)).toMatchObject({ appliedRate: 0.65, progressiveDeduction: 15_440_000, surchargeRate: 0.3, rateClause: "104-7-3", refCalculatedTax: 47_935_000 });
    expect(buildCalculatedTaxFormula(p)).toBe("97,500,000 × 65% (중과 포함) - 15,440,000 = 47,935,000");
    expect(codeOf(p)).toBe("1-49");
  });
  it("S14 3주택 2년 이상 1자산 — 기본공제만", () => {
    const agg = run(asset(89_000_000, "2014-01-01", house3));
    const p = agg.properties[0];
    expect(groupOf(agg)).toBe(40_950_000);
    expect(rateOf(p)).toMatchObject({ appliedRate: 0.54, progressiveDeduction: 5_760_000, surchargeRate: 0.3, refCalculatedTax: 40_950_000 });
  });
});

describe("승자 호가 뒤바뀌는 자산", () => {
  it("S3 3주택 1~2년 — 단건 중과 → 합산 재계산 단기 60%", () => {
    const agg = run(asset(700_000_000, "2025-03-10", house3), lossLand(600_000_000));
    const p = agg.properties[0];
    expect(groupOf(agg)).toBe(58_500_000);
    expect(agg.totalTax).toBe(64_350_000);
    expect(rateOf(p)).toEqual({
      appliedRate: 0.6, progressiveDeduction: 0, surchargeRate: undefined, rateClause: "104-1-2",
      surchargeShortTermClause: "104-7-3", nonBusinessLandShortTerm: undefined, refCalculatedTax: 58_500_000, refDeterminedTax: 58_500_000,
    });
    expect(buildCalculatedTaxFormula(p)).toBe("97,500,000 × 60% - 0 = 58,500,000");
    expect(codeOf(p)).toBe("1-86");
    expect(p.refLocalBasisTax).toBeUndefined();
  });
  it("S4 비사업용 토지 1~2년 — 단건 8호 → 단기 40%", () => {
    const agg = run(
      asset(1_000_000_000, "2025-06-01", { propertyType: "land", householdHousingCount: 0, isNonBusinessLand: true }),
      lossLand(950_000_000),
    );
    const p = agg.properties[0];
    expect(groupOf(agg)).toBe(19_000_000);
    expect(rateOf(p)).toMatchObject({ appliedRate: 0.4, progressiveDeduction: 0, surchargeRate: undefined, rateClause: "104-1-2", nonBusinessLandShortTerm: true, refCalculatedTax: 19_000_000 });
    expect(codeOf(p, "land")).toBe("1-35");
  });
});

describe("대조 — 단건과 재계산이 같은 세율인 자산은 그대로", () => {
  it("S3b 2주택 1년 미만 — 단건·재계산 모두 단기 70%", () => {
    const p = run(asset(1_500_000_000, "2026-01-01", house2), lossLand(1_400_000_000)).properties[0];
    expect(rateOf(p)).toMatchObject({ appliedRate: 0.7, progressiveDeduction: 0, surchargeRate: undefined, rateClause: "104-1-3", surchargeShortTermClause: "104-7-1", refCalculatedTax: 68_250_000 });
    expect(codeOf(p)).toBe("1-84");
  });
  it("S8b 분양권 1~2년 · S11 미등기 — 단일세율", () => {
    const presale = run(asset(200_000_000, "2025-03-10", { propertyType: "presale_right" }), lossLand(100_000_000)).properties[0];
    expect(rateOf(presale)).toMatchObject({ appliedRate: 0.6, progressiveDeduction: 0, refCalculatedTax: 58_500_000 });
    const unregistered = run(asset(200_000_000, "2020-03-10", { isUnregistered: true }), lossLand(100_000_000)).properties[0];
    expect(rateOf(unregistered)).toMatchObject({ appliedRate: 0.7, progressiveDeduction: 0, refCalculatedTax: 70_000_000 });
  });
});

describe("파트 자산(토지·건물 취득일 분리) — 세율 칸도 재계산 값", () => {
  const split = baseTransferInput({
    propertyType: "building", transferPrice: 2_000_000_000, transferDate: TD, acquisitionPrice: 800_000_000,
    acquisitionDate: new Date("2020-03-01"), landAcquisitionDate: new Date("2010-01-01"),
    isOneHousehold: false, householdHousingCount: 1, residencePeriodMonths: 0, isSeparateAcquisition: true,
    landAcqMode: "actual", buildingAcqMode: "actual", landTransferPrice: 1_000_000_000, buildingTransferPrice: 1_000_000_000,
    landStandardPriceAtTransfer: 1_000_000_000, buildingStandardPriceAtTransfer: 1_000_000_000,
    landAcquisitionPrice: 400_000_000, buildingAcquisitionPrice: 400_000_000,
  } as Partial<TransferTaxInput>);

  it("S7b 차손으로 파트 구간이 42%(단건)에서 24%로 내려간 자산", () => {
    const solo = run(split).properties[0];
    const p = run(split, lossLand(800_000_000)).properties[0];
    expect(solo.appliedRate).toBe(0.42);
    expect([p.appliedRate, p.progressiveDeduction, p.refCalculatedTax]).toEqual([0.24, 0, 35_485_000]);
  });
  it("S7 단건 45%(합산 누진) → 합산 재계산 파트별(토지 0원 · 건물 40%)", () => {
    const p = run({ ...split, acquisitionDate: new Date("2025-03-01") }, lossLand(800_000_000)).properties[0];
    expect([p.appliedRate, p.progressiveDeduction, p.refCalculatedTax]).toEqual([0.4, 0, 87_000_000]);
  });
});
