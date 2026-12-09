/**
 * reconcileSummaryWithAllocation — §69①1호 징수유예 몫(culturalDeferralShare)을 배부표 §69 기준에서 뺀다.
 *
 * 요약 §69 = round-half-up(기준 × 율)(calcFilingCredit roundHalfUp), 배부표 ⑭ = 같은 총액의 최대잔여법 배분
 * (inheritance-allocation-filing-credit.ts). 배부표 기준 Σ(⑬ − 몫)이 요약 기준과 같으면 Σ⑭ = 요약 §69이라 보정이 0이다.
 * 몫을 빼지 않으면 가드가 항상 어긋나 경고 경로로 빠진다 — 그 가드를 고정한다.
 *   A: ⑬ 1,000,050 · 몫 50 → 기준 1,000,000 → 30,000
 *   B: ⑬ 117 · 몫 0 → 3.51 → 내림 3 + 잔여 1원(나머지 51) = 4
 *   요약 기준 1,000,117 → round(30,003.51) = 30,004 = Σ⑭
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
  filingCredit: 30_004,
  totalCredit: 30_004,
} as unknown as TaxCreditResult;

describe("요약 ↔ 배부표 §69 정합 — 징수유예 몫 차감", () => {
  it("배부표 기준 Σ(⑬ − 몫) = 요약 기준 → Σ⑭ 30,004 = 요약 §69, 결정세액 보정 0", () => {
    const r = reconcileSummaryWithAllocation(allocation, credit, 970_163);
    expect(r.filingCreditBase).toBe(1_000_117);
    expect(r.filingCredit).toBe(30_004);
    expect(r.totalCredit).toBe(30_004);
    expect(r.finalTax).toBe(970_163);
    expect(r.warning).toBeUndefined();
  });

  it("몫이 요약 기준과 다르면(가드 불일치) 요약 값을 그대로 두고 Σ⑮ 차이를 경고한다", () => {
    const r = reconcileSummaryWithAllocation(
      allocation,
      { ...credit, filingCreditBase: 1_000_167, filingCredit: 30_005, totalCredit: 30_005 },
      970_162,
    );
    expect(r.filingCredit).toBe(30_005);
    expect(r.finalTax).toBe(970_162);
    expect(r.warning).toContain("1원 많습니다");
  });
});
