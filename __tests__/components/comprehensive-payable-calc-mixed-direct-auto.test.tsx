/**
 * HousingPayableTaxCalcCard — 혼재(일부 주택만 고지서 직접입력) ⓐ 산출근거.
 * 직접입력 합계는 직접입력 주택만, 자동 산출 주택은 별도 행 + 세부담 상한 행(자동분에만).
 * 종전에는 자동분을 더한 6,770,000원을 「직접입력 합계」라고 표시했다.
 * 값: __tests__/tax-engine/comprehensive-direct-input-g5-min-mixed.test.ts M-1(손계산)과 같은 입력.
 */
import { describe, it, expect, afterEach } from "vitest";
import { render, screen, fireEvent, cleanup } from "@testing-library/react";
import { HousingPayableTaxCalcCard } from "../../components/calc/results/comprehensive-payable-calc";
import { calculateComprehensiveTax } from "../../lib/tax-engine/comprehensive-tax";
import type { ComprehensiveTaxInput } from "../../lib/tax-engine/types/comprehensive.types";

afterEach(cleanup);

function mixed(priorValues: number[]): ComprehensiveTaxInput {
  return {
    assessmentYear: 2022,
    isOneHouseOwner: false,
    properties: [
      { propertyId: "p1", assessedValue: 1_500_000_000, exclusionType: "none", propertyTaxAmount: 5_000_000 },
      { propertyId: "p2", assessedValue: 1_000_000_000, exclusionType: "none" },
    ],
    previousYearAuto: {
      assessedValue: priorValues.reduce((a, b) => a + b, 0),
      isOneHouseOwner: false,
      priorHouseValues: priorValues,
      priorHouseReductionRates: priorValues.map(() => 0),
      priorHouseOwnershipRatios: priorValues.map(() => 1),
      taxableHouseCount: priorValues.length,
    },
  } as unknown as ComprehensiveTaxInput;
}

function open(input: ComprehensiveTaxInput) {
  render(<HousingPayableTaxCalcCard result={calculateComprehensiveTax(input)} />);
  fireEvent.click(screen.getByRole("button", { name: /종합부동산세 납부할 세액 산출 근거/ }));
  return screen.getByTestId("payable-step2").parentElement!.textContent ?? "";
}

describe("혼재 ⓐ 산출근거 카드", () => {
  it("직접입력 합계는 직접입력 주택만(5,000,000) · 자동 산출분 별도 · 자동분 상한 행", () => {
    const text = open(mixed([1_100_000_000, 700_000_000]));
    expect(text).toContain("직접입력 합계 : 5,000,000원");
    expect(text).not.toContain("직접입력 합계 : 6,770,000원");
    expect(text).toContain("자동 산출 주택 재산세액 : 1,770,000원");
    expect(text).toContain("직전연도 재산세상당액 1,050,000원 × 130% = 1,365,000원");
    expect(text).toContain("세부담 상한후 자동 산출 주택 재산세액 : 1,365,000원");
    expect(text).toContain("Min(1,770,000원, 1,365,000원)");
  });

  it("직전 공시 배열이 주택 수와 대응되지 않으면 상한 행 없이 자동 산출분만 표시", () => {
    const text = open(mixed([1_800_000_000]));
    expect(text).toContain("직접입력 합계 : 5,000,000원");
    expect(text).toContain("자동 산출 주택 재산세액 : 1,770,000원");
    expect(text).not.toContain("세부담 상한후 자동 산출 주택");
  });
});
