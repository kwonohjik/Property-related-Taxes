/** anchor: 지방소득세가 소득세의 10%와 다른 결과의 표시 — 「10%」라고 적지 않고 산출 − 감면 = 결정이 맞는다. 갈리지 않으면 종전 그대로 (PR-3) */
import { describe, expect, it, vi } from "vitest";

const relief = vi.hoisted(() => ({ on: false }));
vi.mock("@/lib/tax-engine/data/multi-house-surcharge-rate-history", async (orig) => {
  const m = await orig<typeof import("@/lib/tax-engine/data/multi-house-surcharge-rate-history")>();
  return { ...m, resolveSurchargeAddonRate: (d: Date, t: "multi_house_2" | "multi_house_3plus") => (relief.on ? 0.05 : m.resolveSurchargeAddonRate(d, t, undefined)) };
});

import { calculateTransferTax } from "@/lib/tax-engine/transfer-tax";
import { calculateTransferTaxAggregate, type TransferTaxItemInput } from "@/lib/tax-engine/transfer-tax-aggregate";
import { localCalculatedTaxFormula, localTaxRowsOf } from "@/components/calc/results/transfer/local-income-tax-display";
import { breakdownToFilingResult } from "@/components/calc/results/MultiTransferPropertyBreakdown";
import { aggregateToFilingResult } from "@/components/calc/results/BundledAllocationCard";
import { baseTransferInput, makeMockRates } from "../tax-engine/_helpers/mock-rates";

const rates = makeMockRates();
const house = (reduced: boolean) =>
  baseTransferInput({
    transferDate: new Date("2027-06-01"), acquisitionDate: new Date("2015-01-01"), transferPrice: 700_000_000, acquisitionPrice: 200_000_000,
    householdHousingCount: 2, isRegulatedArea: true, isOneHousehold: false, residencePeriodMonths: 0,
    // SR1225-60 — 전액 §77이면 5호로 중과가 빠진다. 중과가 남는 대토보상 혼합으로 잰다.
    reductions: reduced ? ([{ type: "public_expropriation", cashCompensation: 400_000_000, bondCompensation: 0, businessApprovalDate: new Date("2020-01-01") }, { type: "replacement_land_comp", transferCause: "public_expropriation", cashCompensation: 0, replacementLandComp: 300_000_000, businessApprovalDate: new Date("2020-01-01") }] as never) : [],
  });
const run = <T,>(on: boolean, f: () => T): T => {
  relief.on = on;
  try {
    return f();
  } finally {
    relief.on = false;
  }
};

describe("표시", () => {
  it("2027년 수용 · 대토 감면은 지방 감면 0 (§167의2 적용기한) · 산식에 직접 적용과 10% 참고값", () => {
    const r = run(true, () => calculateTransferTax(house(true), rates));
    const rows = localTaxRowsOf(r);
    expect(rows.reduction).toBe(0);
    expect(rows.calculated - rows.reduction).toBe(rows.determined);
    expect(rows.calculated).toBe(27_256_000);
    const f = localCalculatedTaxFormula(r.determinedTax, 0, r.localIncomeTaxDetail);
    expect(f).toContain("27,256,000");
    expect(f).toContain("신고 금액 아님");
    expect(f).not.toContain("결정세액");
  });
  it("갈리지 않으면 종전 문구 · 감면 0", () => {
    const r = calculateTransferTax(house(false), rates);
    expect(localTaxRowsOf(r)).toEqual({ calculated: r.localIncomeTax, reduction: 0, determined: r.localIncomeTax });
    expect(localCalculatedTaxFormula(r.determinedTax, 0, r.localIncomeTaxDetail)).toContain("× 10%");
  });
  it("다건 — 어댑터가 내역을 잃지 않고, 자산별 지방소득세도 10%로 다시 계산하지 않는다", () => {
    const items = [{ ...house(false), propertyId: "a", propertyLabel: "a" }] as unknown as TransferTaxItemInput[];
    const a = run(true, () => calculateTransferTaxAggregate({ taxYear: 2027, properties: items, annualBasicDeductionUsed: 0 }, rates));
    expect(a.localIncomeTax).toBe(27_256_000);
    expect(aggregateToFilingResult(a).localIncomeTaxDetail).toEqual(a.localIncomeTaxDetail);
    const row = breakdownToFilingResult(a.properties[0]);
    expect(row.localIncomeTax).toBe(27_256_000);
    expect(row.localIncomeTaxDetail?.tenPercentReference).toBe(19_793_500);
  });
});
