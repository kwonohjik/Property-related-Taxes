/**
 * anchor — 2028 장기거주·장기보유 소득공제 PR-11a 「양도일 필수화와 전달만」(세액 불변)
 * 설계 `docs/02-design/features/transfer-2028-lthd.engine.design.md` §2.2.
 *
 * 1) 타입 계약: 공제율 leaf는 양도일 없이 부를 수 없다 — `@ts-expect-error`가 남으면 `tsc`가 실패한다.
 * 2) 경계: PR-11이 2028 표를 넣어 2028.1.1. 이후 기대값이 바뀌었다(PR-11a 시점에는 모두 165,060,000).
 */
import { describe, it, expect } from "vitest";
import { calculateTransferTax } from "@/lib/tax-engine/transfer-tax";
import { calcLongTermRate } from "@/lib/tax-engine/transfer-tax-mixed-use-inheritance";
import { computeLthdRateSplit, usesTable2 } from "@/lib/tax-engine/redevelopment-lthd-table2";
import { calcTable1Rate } from "@/lib/tax-engine/transfer-tax/rental-housing-exception/ltc-table-split";
import { table1RateAt } from "@/lib/tax-engine/data/lthd-table1-era";
import { table2ResidencePct } from "@/lib/tax-engine/data/lthd-table2-era";
import { calcConversionHoldingPct } from "@/lib/tax-engine/conversion-holding-pct";
import { buildCommercialPart } from "@/lib/tax-engine/transfer-tax-mixed-use-helpers";
import { makeMockRates, baseTransferInput } from "../_helpers/mock-rates";

/** 실행하지 않는다 — `tsc`만 본다. */
export function lthdLeavesRequireTransferDate() {
  // @ts-expect-error 양도일 필수
  calcLongTermRate(10, 0, false, false);
  // @ts-expect-error 배제 여부·양도일 필수
  calcLongTermRate(10, 0, false);
  // @ts-expect-error 양도일 필수
  computeLthdRateSplit(10, false, 0, 0);
  // @ts-expect-error 양도일 필수
  usesTable2(true, 2);
  // @ts-expect-error 양도일 필수
  calcTable1Rate(10);
  // @ts-expect-error 양도일 필수
  table1RateAt(10);
  // @ts-expect-error 양도일 필수
  table2ResidencePct(10);
  // @ts-expect-error 양도일 필수
  calcConversionHoldingPct(3, 4);
  // @ts-expect-error 양도일 필수
  buildCommercialPart({} as Parameters<typeof buildCommercialPart>[0]);
}

describe("시행일 경계 — 1주택 20억/5억 · 보유 10년 · 거주 0", () => {
  const rates = makeMockRates();
  // 차익 15억 × (20억−12억)/20억 = 6억. 표1: 2027 20% · 2028 max(10%, 0) · 2029 0%(거주 없음)
  it.each([
    ["2027-12-31", 120_000_000, 165_060_000],
    ["2028-01-01", 60_000_000, 189_810_000],
    ["2028-06-01", 60_000_000, 189_810_000],
    ["2029-01-01", 0, 215_010_000],
  ])("%s 양도", (date, lthd, tax) => {
    const transferDate = new Date(date);
    const acquisitionDate = new Date(date);
    acquisitionDate.setUTCFullYear(acquisitionDate.getUTCFullYear() - 10);
    acquisitionDate.setUTCDate(acquisitionDate.getUTCDate() - 2);
    const r = calculateTransferTax(
      baseTransferInput({
        propertyType: "housing", transferDate, acquisitionDate, transferPrice: 2_000_000_000, acquisitionPrice: 500_000_000,
        expenses: 0, householdHousingCount: 1, isOneHousehold: true, residencePeriodMonths: 0, isRegulatedArea: false,
        wasRegulatedAtAcquisition: false, annualBasicDeductionUsed: 0,
      }),
      rates,
    );
    expect(r.longTermHoldingDeduction).toBe(lthd);
    expect(r.calculatedTax).toBe(tax);
  });
});
