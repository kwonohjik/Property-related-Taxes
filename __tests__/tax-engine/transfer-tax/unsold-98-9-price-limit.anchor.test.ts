/**
 * §98의9 취득가액 한도의 취득일별 적용 anchor
 *
 * 조특령 §98의8①2호 — 7억원(대통령령 제36127호, 2026.2.27.). 부칙 제21조: 「이 영 시행 이후 준공 후
 * 미분양주택을 취득하는 경우부터 적용」. 그 전 취득분은 6억원(제35347·36055호 시행본 원문).
 * 계획서: docs/00-pm/transfer-98-9-price-limit-by-acquisition-date.plan.md
 */
import { describe, it, expect } from "vitest";
import { evaluateUnsold989, unsold989PriceLimit } from "@/lib/tax-engine/transfer-reductions/unsold-98-9";
import { unsoldPriceLimit } from "@/lib/tax-engine/comprehensive-rate-count-requirements";
import { calculateTransferTax } from "@/lib/tax-engine/transfer-tax";
import { makeMockRates, baseTransferInput } from "../_helpers/mock-rates";

const decl = (acq: string, price: number) => ({
  type: "unsold_98_9" as const,
  unsoldHouseAcquisitionDate: new Date(acq),
  unsoldHouseAcquisitionPrice: price,
  unsoldHouseExclusiveArea: 84,
  isNonCapitalRegion: true,
  wasOneHouseholdAtAcquisition: true,
  meetsSellerAndContractRequirement: true,
});

const evaluate = (acq: string, price: number) => {
  const { type, ...rest } = decl(acq, price);
  return evaluateUnsold989({
    id: type,
    generalHouseAcquisitionDate: new Date("2014-01-01"),
    transferDate: new Date("2028-06-01"),
    ...rest,
  });
};

const exceeded = (r: ReturnType<typeof evaluateUnsold989>) =>
  r.isEligible ? undefined : r.ineligibleReasons.find((x) => x.code === "PRICE_EXCEEDED")?.message;

describe("§98의9 취득가액 한도 — 취득일 경계", () => {
  it("T-1: 2026.2.26. 취득 — 6억 적용 / 6억 1원 초과", () => {
    expect(evaluate("2026-02-26", 600_000_000).isEligible).toBe(true);
    const over = evaluate("2026-02-26", 600_000_001);
    expect(over.isEligible).toBe(false);
    expect(exceeded(over)).toContain("6억원");
    expect(exceeded(over)).toContain("부칙 §21");
  });

  it("T-2: 2026.2.27. 취득 — 7억 적용 / 7억 1원 초과", () => {
    expect(evaluate("2026-02-27", 700_000_000).isEligible).toBe(true);
    const over = evaluate("2026-02-27", 700_000_001);
    expect(over.isEligible).toBe(false);
    expect(exceeded(over)).toContain("7억원");
  });

  it("T-5: 종합부동산세 쪽 한도와 값이 같다", () => {
    for (const d of ["2024-01-10", "2026-02-26", "2026-02-27", "2027-12-31"]) {
      expect(unsold989PriceLimit(new Date(d)), d).toBe(unsoldPriceLimit(d));
    }
  });
});

describe("§98의9 취득가액 한도 — 계산 전체 (T-3)", () => {
  const run = (transferPrice: number, acq: string) =>
    calculateTransferTax(
      baseTransferInput({
        propertyType: "housing",
        transferPrice,
        acquisitionPrice: 500_000_000,
        acquisitionDate: new Date("2014-01-01"),
        transferDate: new Date("2026-06-01"),
        isOneHousehold: true,
        householdHousingCount: 2,
        isRegulatedArea: false,
        residencePeriodMonths: 120,
        reductions: [decl(acq, 650_000_000)],
      }),
      makeMockRates(),
    );

  // 손계산(지방소득세 포함)
  // 10억: 5억 − 1.2억(24%) − 250만 = 3억7,750만 × 40% − 2,594만 = 125,060,000
  // 15억: 10억 − 2.4억 − 250만 = 7억5,750만 × 42% − 3,594만 = 282,210,000
  it.each([
    [1_000_000_000, "2024-06-01", 137_566_000],
    [1_500_000_000, "2024-06-01", 310_431_000],
    [1_000_000_000, "2026-02-27", 0],
    [1_500_000_000, "2026-02-27", 4_801_500],
  ])("양도 %i · 미분양 %s 취득 6.5억 → %i", (tp, acq, total) => {
    expect(run(tp, acq).totalTax).toBe(total);
  });
});
