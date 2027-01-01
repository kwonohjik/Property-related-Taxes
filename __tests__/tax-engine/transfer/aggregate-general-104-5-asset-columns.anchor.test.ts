/**
 * anchor — §104⑤1호(전체 누진)를 채택한 연간 합산의 자산 열에는 «실제 과세한 값»을 적는다(사용자 결정).
 *
 * [결함] 자산 열이 채택하지 않은 2호 계산의 값(단기 40%·단독 누진)이라 열의 합(469,460,000)이 신고 산출세액(481,935,000)과 달랐다.
 *
 * [결정] 신고 산출세액을 자산 과세표준 비율로 나누고(원 미만 절사) 끝자리는 마지막 자산에 붙인다. 세율·누진공제·③ 코드·가산율은
 *   1호 계산의 것이고, 산식 줄은 그 배분을 그대로 적는다. 신고 세액은 바뀌지 않는다. 2호를 채택한 신고의 열은 그대로다.
 */
import { describe, it, expect, vi } from "vitest";
import { calculateTransferTaxAggregate } from "@/lib/tax-engine/transfer-tax-aggregate";
import type { AggregateTransferInput, PerPropertyBreakdown } from "@/lib/tax-engine/types/transfer-aggregate.types";
import type { TransferTaxInput } from "@/lib/tax-engine/types/transfer.types";
import { loadFallbackTransferRates } from "@/lib/db/tax-rates";
import { buildCalculatedTaxFormula } from "@/components/calc/results/transfer/DetailedStatementFormulaBuilders";
import { resolveFilingRateCode } from "@/components/calc/results/transfer/filing-rate-code";
import { breakdownToFilingResult } from "@/components/calc/results/MultiTransferPropertyBreakdown";
import { buildRows, deriveColumns } from "@/components/calc/results/transfer/FilingFormTableHelpers";
import { createDefaultTransferFormData } from "@/lib/stores/calc-wizard-store";
import { makeDefaultAsset } from "@/lib/stores/calc-wizard-asset-factory";
import { baseTransferInput } from "../_helpers/mock-rates";

// 지방 완화(§103의3⑪)를 끈 전제 — 국세와 지방의 세율이 갈리는 경로의 안전망(helper 머리 주석)
vi.mock("@/lib/tax-engine/data/local-surcharge-rate-history", async (orig) =>
  (await import("@/__tests__/tax-engine/_helpers/national-only-relief")).withoutLocalRelief(await orig()));

const TD = new Date("2026-09-18");
const asset = (gain: number, acquiredOn: string, o: Partial<TransferTaxInput> = {}) =>
  baseTransferInput({
    transferPrice: 2_000_000_000, acquisitionPrice: 2_000_000_000 - gain, transferDate: TD, acquisitionDate: new Date(acquiredOn),
    residencePeriodMonths: 0, ...o,
  });
const land = (gain: number, acquiredOn: string, o: Partial<TransferTaxInput> = {}) =>
  asset(gain, acquiredOn, { propertyType: "land", householdHousingCount: 0, ...o });
const nbl = (gain: number, o: Partial<TransferTaxInput> = {}) => land(gain, "2025-06-01", { isNonBusinessLand: true, ...o });
const big = (o: Partial<TransferTaxInput> = {}) => land(1_000_000_000, "2022-01-01", o);

const run = (...props: TransferTaxInput[]) =>
  calculateTransferTaxAggregate(
    { taxYear: 2026, annualBasicDeductionUsed: 0, properties: props.map((p, i) => ({ ...p, propertyId: `p${i + 1}`, propertyLabel: `자산 ${i + 1}` })) } as unknown as AggregateTransferInput,
    loadFallbackTransferRates(TD),
  );
const rateOf = (p: PerPropertyBreakdown) => [p.appliedRate, p.progressiveDeduction, p.surchargeRate, p.rateClause, p.nonBusinessLandShortTerm];
const GENERAL = [0.45, 65_940_000, undefined, "104-1-1", undefined];
const codeOf = (p: PerPropertyBreakdown, assetKind: "land" | "presale_right" | "housing" = "land") =>
  resolveFilingRateCode({
    rateClause: p.rateClause, specialRateBasis: p.specialRateBasis, assetKind, appliedRate: p.appliedRate, transferDate: "2026-09-18",
    nonBusinessLandShortTerm: p.nonBusinessLandShortTerm, surchargeShortTermClause: p.surchargeShortTermClause,
  });
const sum = (xs: number[]) => xs.reduce((s, v) => s + v, 0);
const HEAD = "소득세법 §104⑤ 1호 — 과세표준 합계 1,217,500,000원에 소득세법 §55 ①의 누진세율(45%, 누진공제 65,940,000원)을 적용한 산출세액 481,935,000원을 과세표준 비율로 나눈 몫: ";

describe("비사업용 토지 1.5억 2건 + 일반 토지 10억 — 신고 481,935,000", () => {
  const agg = run(nbl(150_000_000), nbl(150_000_000), big());
  const [a, b, c] = agg.properties;

  it("신고 세액은 그대로", () => {
    expect([agg.comparedTaxApplied, agg.calculatedTaxByGroups, agg.calculatedTax, agg.determinedTax, agg.localIncomeTax, agg.totalTax])
      .toEqual(["general", 473_320_000, 481_935_000, 481_935_000, 48_193_500, 530_128_500]);
  });
  it("자산 열 — 과세표준 비율 몫, 끝자리는 마지막 자산, 합은 신고 산출세액", () => {
    expect(agg.properties.map((p) => p.refCalculatedTax)).toEqual([58_386_375, 59_375_975, 364_172_650]);
    expect(agg.properties.map((p) => p.refDeterminedTax)).toEqual([58_386_375, 59_375_975, 364_172_650]);
    expect(agg.properties.every((p) => p.refLocalBasisTax === undefined)).toBe(true);
  });
  it("세율·누진공제·③ 코드 — 1호 계산의 것", () => {
    expect([a, b, c].map(rateOf)).toEqual([GENERAL, GENERAL, GENERAL]);
    expect([a, b, c].map((p) => codeOf(p))).toEqual(["1-10", "1-10", "1-10"]);
    expect([a, b, c].map((p) => p.shortTermNote)).toEqual([undefined, undefined, undefined]);
  });
  it("산식 줄은 배분을 적는다", () => {
    expect(buildCalculatedTaxFormula(a)).toBe(`${HEAD}481,935,000 × (147,500,000 ÷ 1,217,500,000) = 58,386,375 (원 미만 절사)`);
    expect(buildCalculatedTaxFormula(c)).toBe(
      `${HEAD}481,935,000 − 다른 몫의 합 117,762,350 = 364,172,650 (과세표준 비율 920,000,000 ÷ 1,217,500,000 · 원 미만 끝자리 포함)`,
    );
  });
  it("건별 신고서 어댑터도 같은 값", () => {
    const f = breakdownToFilingResult(a);
    expect([f.calculatedTax, f.determinedTax, f.appliedRate, f.rateClause, f.localIncomeTax]).toEqual([58_386_375, 58_386_375, 0.45, "104-1-1", 5_838_637]);
  });
});

describe("끝자리 · 파트 · 과세표준 0원", () => {
  it("끝자리가 남는 금액 — 합이 1원까지 같다", () => {
    const agg = run(nbl(150_000_007), nbl(150_000_013), land(1_000_000_011, "2022-01-01"));
    expect(agg.calculatedTax).toBe(481_935_013);
    expect(agg.properties.map((p) => p.refCalculatedTax)).toEqual([58_386_378, 59_375_980, 364_172_655]);
  });
  it("일부만 비사업용인 토지 — 파트 호도 1호의 것", () => {
    const [a] = run(nbl(150_000_000, { nonBusinessLandAreaRatio: 0.5 }), nbl(150_000_000), big()).properties;
    expect(a.refCalculatedTax).toBe(58_386_375);
    expect(a.splitPartRateClauses).toEqual([
      { kind: "non_business_land", rateClause: "104-1-1", taxed: true },
      { kind: "land", rateClause: "104-1-1", taxed: true },
    ]);
    expect([a.surchargeRate, a.shortTermNote]).toEqual([undefined, undefined]);
  });
  it("과세표준 0원 자산 — 몫 0, 세율은 1호의 것, 산식에 등식을 지어내지 않는다", () => {
    const agg = run(nbl(2_000_000), nbl(300_000_000), big());
    const [a] = agg.properties;
    expect(agg.calculatedTax).toBe(482_835_000);
    expect(agg.properties.map((p) => p.refCalculatedTax)).toEqual([0, 118_580_633, 364_254_367]);
    expect(rateOf(a)).toEqual(GENERAL);
    expect(buildCalculatedTaxFormula(a)).toBe("소득세법 §104⑤ 1호 — 과세표준이 0원이라 합산 산출세액에서 나눌 몫이 없습니다 = 0");
  });
  it("분양권 — 1호는 누진세율이라 ③ 일반세율 코드(1-10)", () => {
    const agg = run(nbl(150_000_000), nbl(150_000_000), big(), asset(10_000_000, "2022-01-01", { propertyType: "presale_right", householdHousingCount: 0 }));
    expect(agg.comparedTaxApplied).toBe("general");
    const d = agg.properties[3];
    expect(codeOf(d, "presale_right")).toBe("1-10");
    // 건별 신고서(단일 열)도 같은 코드
    const form = { ...createDefaultTransferFormData(), transferDate: "2026-09-18", assets: [{ ...makeDefaultAsset(1), assetKind: "presale_right" as const }] };
    const result = breakdownToFilingResult(d);
    const rows = buildRows(result, deriveColumns(result).mode, form);
    expect(rows.find((x) => x.label.trim() === "세율구분 코드")?.values).toMatchObject({ total: "1-10" });
    expect(sum(agg.properties.map((p) => p.refCalculatedTax))).toBe(agg.calculatedTax);
  });
});

describe("감면 · 20% 특례", () => {
  it("감면이 있어도 열의 합은 신고 산출세액·결정세액", () => {
    const agg = run(nbl(150_000_000), nbl(150_000_000), big({ reductions: [{ type: "self_farming", farmingYears: 10 }] }));
    expect([agg.comparedTaxApplied, agg.calculatedTax, agg.determinedTax]).toEqual(["general", 481_935_000, 381_935_000]);
    expect(agg.properties.map((p) => p.refCalculatedTax)).toEqual([58_386_375, 59_375_975, 364_172_650]);
    expect(sum(agg.properties.map((p) => p.refDeterminedTax))).toBe(agg.determinedTax);
  });
  it("§98①1호 20% 자산은 20% 세액 그대로, 나머지를 비율로 나눈다", () => {
    const r98 = asset(600_000_000, "1996-06-01", {
      householdHousingCount: 2, isOneHousehold: false,
      reductions: [{
        type: "unsold_98", contractDate98: new Date("1996-06-01"), isResident98: true, isNationalScale98: true, isOutsideSeoul98: true,
        isUnsoldConfirmed98: true, isNotRentalHousing98: true, isFirstBuyerNoOccupancy98: true, rentedFor5Years98: true,
      }],
    });
    const agg = run(r98, nbl(150_000_000), nbl(150_000_000), big());
    expect(agg.comparedTaxApplied).toBe("general");
    const [h, ...rest] = agg.properties;
    expect([h.specialRateBasis, h.appliedRate]).toEqual(["unsold_98", 0.2]);
    expect(sum(rest.map((p) => p.refCalculatedTax))).toBe(agg.calculatedTax - h.refCalculatedTax);
    expect(sum(agg.properties.map((p) => p.refCalculatedTax))).toBe(agg.calculatedTax);
    expect(buildCalculatedTaxFormula(rest[0])).toContain("1호 — 100분의 20 세율 자산을 뺀 과세표준 합계 ");
  });
});

describe("지방 기준 — 국세는 1호, 지방만 2호(§104⑧ 완화는 국세에만 있다)", () => {
  const D = new Date("2027-06-01");
  const at2027 = (o: Partial<TransferTaxInput>, id: string) => ({
    ...baseTransferInput({
      transferDate: D, acquisitionDate: new Date("2015-01-01"), acquisitionPrice: 100_000_000, isOneHousehold: false, residencePeriodMonths: 0, ...o,
    }),
    propertyId: id,
    propertyLabel: id,
  });
  const house = (answer: "yes" | "no", id: string) =>
    at2027({ transferPrice: 115_000_000, householdHousingCount: 2, isRegulatedArea: true, surchargeReliefHouse: answer }, id);
  const agg = calculateTransferTaxAggregate(
    {
      taxYear: 2027, annualBasicDeductionUsed: 0,
      properties: [house("yes", "A"), house("yes", "B"), at2027({ propertyType: "land", householdHousingCount: 0, transferPrice: 200_000_000 }, "L")],
    } as unknown as AggregateTransferInput,
    loadFallbackTransferRates(D),
  );

  it("자산별 지방 기준은 그 자산의 지방 2호 값 — 종전과 같다", () => {
    expect([agg.comparedTaxApplied, agg.calculatedTax, agg.localIncomeTax]).toEqual(["general", 20_785_000, 2_084_500]);
    expect(agg.properties.map((p) => p.refCalculatedTax)).toEqual([2_510_265, 3_012_318, 15_262_417]);
    expect(agg.properties.map((p) => p.refLocalBasisTax)).toEqual([3_250_000, 3_990_000, 12_480_000]);
  });
});

describe("대조 — 2호를 채택한 신고의 열은 바꾸지 않는다", () => {
  it("호가 같고 누진 구간만 다른 합산 — 자산 단독 참고값 그대로", () => {
    const agg = run(land(100_000_000, "2022-01-01"), land(100_000_000, "2022-01-01"));
    const [a] = agg.properties;
    expect(agg.comparedTaxApplied).not.toBe("general");
    expect(a.refCalculatedTaxNote).toBeUndefined();
    expect(buildCalculatedTaxFormula(a)).toBe("89,500,000 × 35% - 15,440,000 = 15,885,000");
  });
});
