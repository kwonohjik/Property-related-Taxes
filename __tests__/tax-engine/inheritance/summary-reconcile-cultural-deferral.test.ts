/**
 * reconcileSummaryWithAllocation — §69①1호 징수유예 몫(culturalDeferralShare)을 배부표 §69 기준에서 뺀다.
 *
 * 요약 §69 기준은 징수유예 전액을 뺀 값이라, 배부표 기준 Σ(⑬ − 몫)이 그와 같아야 상속인별 round 합을 채택한다.
 * 몫을 빼지 않으면 가드가 항상 어긋나 요약 floor 값으로 조용히 남는다 — floor(기준 × 율) ≠ Σround인 사례로 고정한다.
 *   A: ⑬ 1,000,050 · 몫 50 → round(1,000,000 × 3%) = 30,000
 *   B: ⑬ 117 · 몫 0 → round(117 × 3%) = round(3.51) = 4
 *   요약 기준 1,000,117 → floor(30,003.51) = 30,003 ≠ Σround 30,004
 */
import { describe, it, expect } from "vitest";
import { reconcileSummaryWithAllocation } from "@/lib/tax-engine/inheritance-summary-reconcile";
import type { HeirAllocationResult } from "@/lib/tax-engine/types/inheritance-allocation-result.types";
import type { TaxCreditResult } from "@/lib/tax-engine/types/inheritance-tax-credit.types";

const allocation = {
  perHeir: {
    a: { heirId: "a", preFilingCreditTax: 1_000_050, culturalDeferralShare: 50, filingCredit: 30_000, finalTax: 970_050 },
    b: { heirId: "b", preFilingCreditTax: 117, filingCredit: 4, finalTax: 113 },
  },
} as unknown as HeirAllocationResult;

const credit = {
  giftTaxCredit: 0,
  specialTreatmentCredit: 0,
  foreignTaxCredit: 0,
  shortTermReinheritCredit: 0,
  filingCreditBase: 1_000_117,
  filingCredit: 30_003,
  totalCredit: 30_003,
} as unknown as TaxCreditResult;

describe("요약 ↔ 배부표 §69 정합 — 징수유예 몫 차감", () => {
  it("배부표 기준 Σ(⑬ − 몫) = 요약 기준 → 상속인별 round 합 30,004 채택, 결정세액 1원 보정", () => {
    const r = reconcileSummaryWithAllocation(allocation, credit, 970_164);
    expect(r.filingCreditBase).toBe(1_000_117);
    expect(r.filingCredit).toBe(30_004);
    expect(r.totalCredit).toBe(30_004);
    expect(r.finalTax).toBe(970_163);
  });

  it("몫이 요약 기준과 다르면(가드 불일치) 요약 floor 값을 그대로 둔다", () => {
    const r = reconcileSummaryWithAllocation(allocation, { ...credit, filingCreditBase: 1_000_167 }, 970_164);
    expect(r.filingCredit).toBe(30_003);
    expect(r.finalTax).toBe(970_164);
  });
});
