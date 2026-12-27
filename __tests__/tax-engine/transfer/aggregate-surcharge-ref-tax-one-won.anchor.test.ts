/**
 * anchor — 합산 자산 행의 참고 산출세액은 세율이 단건과 같은 중과 자산에서도 재계산 세액 그대로다.
 *
 * [결함] 세율 칸이 단건과 같으면 「과세표준 × 합친 세율 − 누진공제」로 다시 냈다. 중과 세액은 기본세율분과 가산분을 따로 절사하므로
 *   합친 세율 한 번의 곱은 1원 클 수 있다(197,500,013 × 68% − 19,940,000 = 114,360,008 ↔ 세율군 114,360,007).
 */
import { describe, it, expect } from "vitest";
import { calculateTransferTaxAggregate } from "@/lib/tax-engine/transfer-tax-aggregate";
import type { AggregateTransferInput } from "@/lib/tax-engine/types/transfer-aggregate.types";
import type { TransferTaxInput } from "@/lib/tax-engine/types/transfer.types";
import { loadFallbackTransferRates } from "@/lib/db/tax-rates";
import { buildCalculatedTaxFormula } from "@/components/calc/results/transfer/DetailedStatementFormulaBuilders";
import { baseTransferInput } from "../_helpers/mock-rates";

const TD = new Date("2026-09-18");
const asset = (gain: number, acquiredOn: string, o: Partial<TransferTaxInput> = {}) =>
  baseTransferInput({
    transferPrice: 2_000_000_000, acquisitionPrice: 2_000_000_000 - gain, transferDate: TD, acquisitionDate: new Date(acquiredOn),
    residencePeriodMonths: 0, ...o,
  });
const house3 = { householdHousingCount: 3, isRegulatedArea: true, wasRegulatedAtAcquisition: true } as const;
const run = (...props: TransferTaxInput[]) =>
  calculateTransferTaxAggregate(
    { taxYear: 2026, annualBasicDeductionUsed: 0, properties: props.map((p, i) => ({ ...p, propertyId: `p${i + 1}`, propertyLabel: `자산 ${i + 1}` })) } as unknown as AggregateTransferInput,
    loadFallbackTransferRates(TD),
  );

describe("중과 자산의 참고 산출세액 — 세율군 산출세액과 1원까지 같다", () => {
  it("3주택 2년 이상 1자산 — 차익 200,000,013", () => {
    const agg = run(asset(200_000_013, "2014-01-01", house3));
    const p = agg.properties[0];
    expect(agg.calculatedTax).toBe(114_360_007);
    expect([p.refCalculatedTax, p.refDeterminedTax]).toEqual([114_360_007, 114_360_007]);
    expect(buildCalculatedTaxFormula(p)).toBe("(197,500,013 × 38% - 19,940,000) + 197,500,013 × 30% (중과 가산) = 114,360,007");
  });
  it("대조 — 중과가 없는 자산(2주택 비조정)은 「과세표준 × 세율 − 누진공제」 그대로", () => {
    const p = run(asset(200_000_013, "2014-01-01", { householdHousingCount: 2 })).properties[0];
    expect(p.refCalculatedTax).toBe(36_885_003);
    expect(buildCalculatedTaxFormula(p)).toBe("149,500,010 × 35% - 15,440,000 = 36,885,003");
  });
});
