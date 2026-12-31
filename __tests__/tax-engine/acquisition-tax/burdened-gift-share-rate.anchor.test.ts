/**
 * 지분 부담부증여 — 채무액 부분(유상분)의 세율 구간은 전체 주택 가액
 *
 * 조심 2022지1413(2023.3.27., 1/3씩 부담부증여) · 조심 2023지4991(2024.1.30., 1/2씩) — 구간은 주택 전체 가액.
 * 과세표준은 지분 가액 그대로다(§11②).
 */
import { describe, it, expect } from "vitest";
import { calcAcquisitionTax } from "@/lib/tax-engine/acquisition-tax";
import type { AcquisitionTaxInput } from "@/lib/tax-engine/types/acquisition.types";

const input = (over: Partial<AcquisitionTaxInput> = {}): AcquisitionTaxInput => ({
  propertyType: "housing",
  acquisitionCause: "burdened_gift",
  acquiredBy: "individual",
  reportedPrice: 0,
  marketValue: 500_000_000,
  standardValue: 500_000_000,
  encumbrance: 100_000_000,
  acquisitionOwnershipShare: 0.5,
  areaSqm: 84,
  houseCountAfter: 1,
  contractDate: "2026-07-01",
  giftorRelation: "other",
  ...over,
});

describe("지분 부담부증여 — 세율 구간은 전체 주택 가액", () => {
  it("지분 50% 5억 · 채무 1억 → 전체 10억이라 채무액 부분 3%", () => {
    const r = calcAcquisitionTax(input());
    expect(r.housingShareRateBasis).toBe(1_000_000_000);
    expect(r.burdenedGiftBreakdown?.onerousRate).toBe(0.03);
    expect(r.burdenedGiftBreakdown?.onerousTax).toBe(3_000_000);
    expect(r.burdenedGiftBreakdown?.gratuitousTax).toBe(14_000_000); // 4억 × 3.5% — 그대로
    expect(r.totalTax).toBe(18_500_000);
    expect(r.warnings.join()).toContain("조심 2022지1413");
  });

  it("지분 50% 3.5억 → 전체 7억, 6~9억 산식 1.67%를 채무액에 곱한다", () => {
    const r = calcAcquisitionTax(input({ marketValue: 350_000_000, standardValue: 350_000_000 }));
    expect(r.burdenedGiftBreakdown?.onerousTax).toBe(1_670_000);
  });

  it("단독 취득은 바뀌지 않는다 — 전체 5억이면 1%", () => {
    const r = calcAcquisitionTax(input({ acquisitionOwnershipShare: undefined }));
    expect(r.housingShareRateBasis).toBeUndefined();
    expect(r.burdenedGiftBreakdown?.onerousRate).toBe(0.01);
  });

  it("2015.7.24. 전 취득은 지분 가액으로 판정한다", () => {
    const r = calcAcquisitionTax(input({ contractDate: "2015-07-23", balancePaymentDate: "2015-07-23" }));
    expect(r.housingShareRateBasis).toBeUndefined();
  });
});
