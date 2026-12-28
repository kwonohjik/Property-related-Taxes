/**
 * anchor — 다건 자산 카드 「산출세액 (참고)」 산식의 곱셈·뺄셈이 표시 금액과 맞는다.
 *
 * 중과는 기본세율분과 가산분을 따로 절사한다(`transfer-tax-rate-calc.ts`). 합친 세율 한 번으로 적으면 1원 큰 등식이 된다
 * (86,500,013 × 54% − 5,760,000 = 40,950,007 ↔ 산출세액 40,950,006).
 */
import { describe, it, expect, afterEach } from "vitest";
import { render, cleanup } from "@testing-library/react";
import { PropertyBreakdownAccordion } from "@/components/calc/results/MultiTransferPropertyBreakdown";
import { calculateTransferTaxAggregate } from "@/lib/tax-engine/transfer-tax-aggregate";
import type { AggregateTransferInput } from "@/lib/tax-engine/types/transfer-aggregate.types";
import { loadFallbackTransferRates } from "@/lib/db/tax-rates";
import { baseTransferInput } from "../tax-engine/_helpers/mock-rates";

const TD = new Date("2026-09-18");

afterEach(() => cleanup());

describe("자산 카드 산출세액 산식", () => {
  it("3주택 중과 — 기본세율분과 가산분을 두 항으로 적는다", () => {
    const agg = calculateTransferTaxAggregate(
      {
        taxYear: 2026,
        annualBasicDeductionUsed: 0,
        properties: [{
          ...baseTransferInput({
            transferPrice: 2_000_000_000, acquisitionPrice: 2_000_000_000 - 89_000_013, transferDate: TD,
            acquisitionDate: new Date("2014-01-01"), residencePeriodMonths: 0,
            householdHousingCount: 3, isRegulatedArea: true, wasRegulatedAtAcquisition: true,
          }),
          propertyId: "p1",
          propertyLabel: "자산 1",
        }],
      } as unknown as AggregateTransferInput,
      loadFallbackTransferRates(TD),
    );
    // 접힌 카드도 본문을 DOM에 둔다(인쇄용 `hidden print:block`).
    const { container } = render(<PropertyBreakdownAccordion breakdown={agg.properties[0]} />);
    expect(container.textContent).toContain(
      "(과세표준 기여분 86,500,013 × 기본세율 24% − 누진공제 5,760,000) + 과세표준 기여분 86,500,013 × 중과 가산 30%",
    );
  });
});
