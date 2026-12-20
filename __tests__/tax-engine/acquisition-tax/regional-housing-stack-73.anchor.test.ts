/**
 * §73 토지수용 대체취득 면제 × 인구감소지역 주택(§75의5) — 지특법 §180 단서 순차 적용 (계획 §3 D-2)
 * §73 면제를 먼저 적용하고 남은 초과액 세액에 25% 경감 1건을 건다.
 */
import { describe, it, expect } from "vitest";
import { replBuy } from "../_helpers/replacement";
import { pop } from "./regional-housing-fixtures";

describe("5억(1%) · 보상금 3억 · 인구감소지역 주택", () => {
  // 본세 5,000,000 · §73: 초과액 2억 × 1% = 2,000,000 부과 → 면제 3,000,000
  // 인구감소: 남은 2,000,000 × 25% = 500,000(한도 750,000 미만) → 합계 면제 3,500,000
  const r = replBuy(500_000_000, 300_000_000, "2026-06-10", { ...pop(), replacementContractDate: "2026-05-01", replacementBasisDate: "2025-06-10" });
  it("§73 3,000,000 + 남은 2,000,000 × 25% = 500,000", () => {
    expect(r.replacementDetail?.amount).toBe(3_000_000);
    expect(r.stackedReduction).toMatchObject({ type: "population_decline", amount: 500_000, remainingTax: 2_000_000 });
    expect(r.reductionAmount).toBe(3_500_000);
    expect(r.stackedReduction).toMatchObject({ localEducationTaxReduction: 50_000, ruralSpecialTaxReduction: 75_000, ruralSpecialTaxOnReduction: 100_000 });
    expect(r.legalBasis).toContain("지방세특례제한법 §180");
  });
});
