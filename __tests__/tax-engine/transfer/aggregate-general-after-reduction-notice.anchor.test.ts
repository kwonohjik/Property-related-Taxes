/**
 * anchor — §104⑤1호(전체 누진)를 **감면세액을 차감한 뒤** 골랐으면 고지도 그렇게 적는다.
 *
 * [결함] 2호 29,025,000 · 1호 22,605,000인데 고지는 「1호 누진세액이 더 커서」라고 했다(감면 뒤에는 1호가 더 크다).
 */
import { describe, expect, it } from "vitest";
import { calculateTransferTaxAggregate, type TransferTaxItemInput } from "@/lib/tax-engine/transfer-tax-aggregate";
import { loadFallbackTransferRates } from "@/lib/db/tax-rates";
import { baseTransferInput } from "../_helpers/mock-rates";

const D = (s: string) => new Date(s);
const house = (id: string, answer: "yes" | "no", gain: number) =>
  ({
    ...baseTransferInput({
      transferDate: D("2027-06-01"), acquisitionDate: D("2015-01-01"), transferPrice: 100_000_000 + gain, acquisitionPrice: 100_000_000,
      householdHousingCount: 2, isRegulatedArea: true, isOneHousehold: false, residencePeriodMonths: 0, surchargeReliefHouse: answer,
    }),
    propertyId: id, propertyLabel: id,
  }) as unknown as TransferTaxItemInput;
const land = (gain: number, isNonBusinessLand = true) =>
  ({
    ...baseTransferInput({
      propertyType: "land", householdHousingCount: 0, isOneHousehold: false, isNonBusinessLand, residencePeriodMonths: 0,
      transferDate: D("2027-06-01"), acquisitionDate: D("2015-01-01"), transferPrice: 100_000_000 + gain, acquisitionPrice: 100_000_000,
      reductions: [{ type: "self_farming", farmingYears: 10 }],
    }),
    propertyId: "land", propertyLabel: "land",
  }) as unknown as TransferTaxItemInput;
const run = (gain: number) =>
  calculateTransferTaxAggregate(
    { taxYear: 2027, properties: [house("A", "yes", 10_000_000), house("B", "no", 10_000_000), land(gain)], annualBasicDeductionUsed: 0 },
    loadFallbackTransferRates(D("2027-06-01")),
  );
const textsOf = (r: ReturnType<typeof run>) => [
  ...r.warnings.filter((w) => w.includes("가산율별로")),
  ...(r.lawChangeNotices ?? []).filter((n) => n.id === "surcharge_relief_applied").map((n) => n.text),
];

describe("감면 뒤 비교로 1호를 골랐다", () => {
  const r = run(120_000_000);
  it("전제 — 1호 세액이 2호보다 작은데 1호", () => {
    expect([r.calculatedTaxByGroups, r.calculatedTaxByGeneral, r.calculatedTax, r.comparedTaxApplied]).toEqual([29_025_000, 22_605_000, 22_605_000, "general"]);
  });
  it("신고 단위 고지와 자산별 완화 고지가 「감면세액을 차감한 세액」을 말한다", () => {
    const [split, applied] = textsOf(r);
    expect(split).toContain("감면세액을 차감한 세액은 과세표준을 모두 합산한 누진세액(같은 항 1호)이 더 커서 그 금액을 적용했습니다(같은 항 본문 괄호).");
    expect(applied).toContain("감면세액을 차감한 세액은 합산 누진세액이 더 커서 그 금액을 적용했습니다. ");
    expect(textsOf(r).join("")).not.toContain("비교했으나 과세표준을 모두 합산한");
  });
});

describe("대조 — 감면 전 비교로 1호", () => {
  it("문장은 종전 그대로", () => {
    const r = calculateTransferTaxAggregate(
      { taxYear: 2027, properties: [house("A", "yes", 15_000_000), house("B", "no", 15_000_000), land(100_000_000, false)], annualBasicDeductionUsed: 0 },
      loadFallbackTransferRates(D("2027-06-01")),
    );
    expect([r.comparedTaxApplied, r.calculatedTaxByGeneral > r.calculatedTaxByGroups]).toEqual(["general", true]);
    const [split, applied] = textsOf(r);
    expect(split).toContain("비교했으나 과세표준을 모두 합산한 누진세액(같은 항 1호)이 더 커서");
    expect(applied).toContain("비교했지만 합산 누진세액이 더 커서");
  });
});
