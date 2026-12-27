/**
 * anchor — 자산 단독으로는 이기는 세율과 같은 호 합산에서 이기는 세율이 다른 자산의 표시(사용자 결정 2026-12-27).
 *
 * [결함] 3주택 1~2년 두 건은 각자 단기 60%가 이기지만 과세표준을 합산하면 중과(기본세율+30%p)가 이겨 신고 세액은 중과인데,
 *   자산 열은 60%·코드 1-86·「과세표준 × 60%」로 남아 열의 합(238,500,000)이 신고 세액(252,310,000)과 달랐다.
 *
 * [결정] 자산 열에는 실제 과세한 세율·③ 코드를 적는다. 참고 산출세액은 합산 산출세액을 과세표준 비율로 나누고(원 미만 절사)
 *   끝자리는 마지막 자산에 붙인다. 산식 줄은 그 배분을 그대로 적는다. 신고 세액은 바뀌지 않는다.
 *   §104⑤1호(전체 누진)가 채택된 신고와 과세표준 0원 자산은 지금 그대로다.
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
const asset = (gain: number, acquiredOn: string, o: Partial<TransferTaxInput> = {}) =>
  baseTransferInput({
    transferPrice: 2_000_000_000, acquisitionPrice: 2_000_000_000 - gain, transferDate: TD, acquisitionDate: new Date(acquiredOn),
    residencePeriodMonths: 0, ...o,
  });
const house3 = { householdHousingCount: 3, isRegulatedArea: true, wasRegulatedAtAcquisition: true } as const;
const short3 = (gain: number) => asset(gain, "2025-03-10", house3);
const land = (gain: number, acquiredOn: string, o: Partial<TransferTaxInput> = {}) =>
  asset(gain, acquiredOn, { propertyType: "land", householdHousingCount: 0, ...o });
const nbl = (gain: number, o: Partial<TransferTaxInput> = {}) => land(gain, "2025-06-01", { isNonBusinessLand: true, ...o });

const run = (...props: TransferTaxInput[]) =>
  calculateTransferTaxAggregate(
    { taxYear: 2026, annualBasicDeductionUsed: 0, properties: props.map((p, i) => ({ ...p, propertyId: `p${i + 1}`, propertyLabel: `자산 ${i + 1}` })) } as unknown as AggregateTransferInput,
    loadFallbackTransferRates(TD),
  );
const codeOf = (p: PerPropertyBreakdown, assetKind: "housing" | "land" = "housing") =>
  resolveFilingRateCode({
    rateClause: p.rateClause, assetKind, appliedRate: p.appliedRate, transferDate: "2026-09-18",
    nonBusinessLandShortTerm: p.nonBusinessLandShortTerm, surchargeShortTermClause: p.surchargeShortTermClause,
  });
const rateOf = (p: PerPropertyBreakdown) => [p.appliedRate, p.progressiveDeduction, p.surchargeRate, p.rateClause, p.surchargeShortTermClause];
const HEAD = "소득세법 §104⑤ 2호 — 같은 호의 자산 과세표준을 합산한 ";

describe("단독은 단기세율, 합산은 중과", () => {
  const agg = run(short3(200_000_000), short3(200_000_000));
  const [a, b] = agg.properties;

  it("신고 세액은 그대로 — 합산 397,500,000 중과", () => {
    expect([agg.calculatedTax, agg.totalTax]).toEqual([252_310_000, 277_541_000]);
  });
  it("두 자산 열 — 중과 세율·호·③ 코드", () => {
    expect(rateOf(a)).toEqual([0.7, 25_940_000, 0.3, "104-7-3", undefined]);
    expect(rateOf(b)).toEqual([0.7, 25_940_000, 0.3, "104-7-3", undefined]);
    // 단건에서 중과가 이기는 자산(4억)의 코드와 같고, 단기 코드(1-86)가 아니다
    const single = run(short3(400_000_000)).properties[0];
    expect(codeOf(a)).toBe(codeOf(single));
    expect(codeOf(a)).not.toBe("1-86");
    expect(a.shortTermNote).toBe(single.shortTermNote);
  });
  it("참고 산출세액 — 과세표준 비율, 끝자리는 마지막 자산, 합은 합산 산출세액", () => {
    expect([a.refCalculatedTax, b.refCalculatedTax]).toEqual([125_361_572, 126_948_428]);
    expect([a.refDeterminedTax, b.refDeterminedTax]).toEqual([125_361_572, 126_948_428]);
    expect(a.refLocalBasisTax).toBeUndefined();
  });
  it("산식 줄은 배분을 적는다", () => {
    expect(buildCalculatedTaxFormula(a)).toBe(
      `${HEAD}397,500,000원에 기본세율+30%p를 적용한 산출세액 252,310,000원을 과세표준 비율로 나눈 몫: 252,310,000 × (197,500,000 ÷ 397,500,000) = 125,361,572 (원 미만 절사)`,
    );
    expect(buildCalculatedTaxFormula(b)).toBe(
      `${HEAD}397,500,000원에 기본세율+30%p를 적용한 산출세액 252,310,000원을 과세표준 비율로 나눈 몫: 252,310,000 − 다른 몫의 합 125,361,572 = 126,948,428 (과세표준 비율 200,000,000 ÷ 397,500,000 · 원 미만 끝자리 포함)`,
    );
  });
  it("세 자산 — 합이 1원까지 같다", () => {
    const agg3 = run(short3(200_000_007), short3(150_000_013), short3(90_000_011));
    expect(agg3.calculatedTax).toBe(280_310_021);
    expect(agg3.properties.map((p) => p.refCalculatedTax)).toEqual([126_539_947, 96_106_294, 57_663_780]);
    expect(agg3.properties.map((p) => p.rateClause)).toEqual(["104-7-3", "104-7-3", "104-7-3"]);
  });
});

describe("차손 통산이 있는 합산 — 같은 버킷의 두 주택만 나눈다", () => {
  const agg = run(short3(200_000_000), short3(200_000_000), land(300_000_000, "2022-01-01"), asset(-100_000_000, "2025-03-10", { householdHousingCount: 2 }));
  it("주택 두 열은 배분, 누진 토지·차손 주택은 그대로", () => {
    const [a, b, c, d] = agg.properties;
    expect(agg.calculatedTax).toBe(267_300_000);
    expect([a.refCalculatedTax, b.refCalculatedTax, c.refCalculatedTax, d.refCalculatedTax]).toEqual([90_413_781, 91_946_219, 84_940_000, 0]);
    expect([a.rateClause, b.rateClause]).toEqual(["104-7-3", "104-7-3"]);
    expect(buildCalculatedTaxFormula(c)).toBe("276,000,000 × 38% - 19,940,000 = 84,940,000");
    expect(d.refCalculatedTaxNote).toBeUndefined();
  });
});

describe("비사업용 토지 — 단독 단기 40%, 합산 8호", () => {
  it("③ 코드와 몫", () => {
    const agg = run(nbl(200_000_000), nbl(200_000_000));
    const [a, b] = agg.properties;
    expect(agg.calculatedTax).toBe(172_810_000);
    expect([a.refCalculatedTax, b.refCalculatedTax]).toEqual([85_861_572, 86_948_428]);
    expect([a.rateClause, a.nonBusinessLandShortTerm, a.surchargeRate]).toEqual(["104-1-8", undefined, 0.1]);
    expect(codeOf(a, "land")).toBe(codeOf(run(nbl(400_000_000)).properties[0], "land"));
  });
  it("한 필지 중 일부만 비사업용인 토지 — 비사업용 파트만 배분하고 나머지 파트는 그대로 더한다", () => {
    const agg = run(nbl(400_000_000, { nonBusinessLandAreaRatio: 0.5 }), nbl(200_000_000));
    const [a, b] = agg.properties;
    expect(agg.calculatedTax).toBe(252_810_000);
    expect([a.refCalculatedTax, b.refCalculatedTax]).toEqual([165_861_572, 86_948_428]);
    expect(a.splitPartRateClauses).toEqual([
      { kind: "non_business_land", rateClause: "104-1-8", taxed: true },
      { kind: "land", rateClause: "104-1-2", taxed: true },
    ]);
    expect(buildCalculatedTaxFormula(a)).toBe(
      `비사업용 토지분: ${HEAD}397,500,000원에 기본세율+10%p를 적용한 산출세액 172,810,000원을 과세표준 비율로 나눈 몫: 172,810,000 × (197,500,000 ÷ 397,500,000) = 85,861,572 (원 미만 절사) / 토지분: 80,000,000 / 합계 165,861,572`,
    );
    expect(a.shortTermNote).toBe(a.refCalculatedTaxNote);
  });
});

describe("대조 — 바뀌지 않는다", () => {
  it("§104⑤1호(전체 누진)가 채택된 신고 — 자산 열은 종전 값", () => {
    const agg = run(nbl(150_000_000), nbl(150_000_000), land(1_000_000_000, "2022-01-01"));
    expect(agg.comparedTaxApplied).toBe("general");
    expect(agg.properties.slice(0, 2).map((p) => [p.rateClause, p.appliedRate, p.refCalculatedTaxNote])).toEqual([
      ["104-1-2", 0.4, undefined],
      ["104-1-2", 0.4, undefined],
    ]);
    expect(agg.properties.slice(0, 2).map((p) => p.refCalculatedTax)).toEqual([59_000_000, 60_000_000]);
  });
  it("호가 같고 누진 구간만 다른 합산 — 자산 단독 참고값 그대로", () => {
    const [a] = run(land(100_000_000, "2022-01-01"), land(100_000_000, "2022-01-01")).properties;
    expect(a.refCalculatedTaxNote).toBeUndefined();
    expect(buildCalculatedTaxFormula(a)).toBe("89,500,000 × 35% - 15,440,000 = 15,885,000");
  });
});
