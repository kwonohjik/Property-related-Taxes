/**
 * 토지수용 대체취득 감면(지특법 §73) Pre-Do anchor — 계획서 §8 #1·#3·#8·#12 (Q-1·Q-2 결정이 숫자에 걸리는 축)
 */
import { describe, it, expect } from "vitest";
import { replBuy } from "../_helpers/replacement";
import { calcLinearInterpolationTax } from "../../../lib/tax-engine/acquisition-tax-rate";
import { applyRate } from "../../../lib/tax-engine/tax-utils";

const D = "2025-06-10";

describe("Pre-Do anchor", () => {
  it("#1 주택 5억 · 보상금 3억 → 초과액 2억 × 1%", () => {
    const r = replBuy(500_000_000, 300_000_000, D);
    expect([r.acquisitionTax, r.ruralSpecialTax, r.localEducationTax]).toEqual([5_000_000, 1_000_000, 500_000]);
    expect(r.reductionType).toBe("replacement");
    expect(r.replacementDetail?.excess).toBe(200_000_000);
    expect(r.reductionAmount).toBe(3_000_000);
    expect(r.localEducationTaxReduction).toBe(300_000);
    expect(r.ruralSpecialTaxReduction).toBe(600_000);
    expect(r.ruralSpecialTaxOnReduction ?? 0).toBe(0);
    expect(r.totalTaxAfterReduction).toBe(2_600_000);
  });

  it("#3 주택 7억(선형 1.67%) · 보상금 4억 → 초과액 3억 — 전체가액 세율 (Q-1)", () => {
    const r = replBuy(700_000_000, 400_000_000, D);
    expect([r.acquisitionTax, r.ruralSpecialTax, r.localEducationTax]).toEqual([11_690_000, 1_400_000, 1_169_000]);
    expect(r.replacementDetail?.excess).toBe(300_000_000);
    expect(r.replacementDetail?.excessTax).toBe(5_010_000);
    expect(r.reductionAmount).toBe(6_680_000);
    expect(r.localEducationTaxReduction).toBe(668_000);
    expect(r.ruralSpecialTaxReduction).toBe(800_000);
    expect(r.totalTaxAfterReduction).toBe(6_111_000);
  });

  it("Q-1 고정 — calcLinearInterpolationTax(초과액, 전체가액)와 applyRate(초과액, finalRate)가 같다", () => {
    const r = replBuy(700_000_000, 400_000_000, D);
    expect(calcLinearInterpolationTax(300_000_000, 700_000_000)).toBe(5_010_000);
    expect(applyRate(300_000_000, r.appliedRate)).toBe(5_010_000);
  });

  it("#8 수령 2024-06-10 → 취득 2025-06-10 감면 / 2025-06-11 불성립(종기 경계)", () => {
    const ok = replBuy(500_000_000, 300_000_000, "2025-06-10");
    expect(ok.reductionAmount).toBe(3_000_000);
    expect(ok.totalTaxAfterReduction).toBe(2_600_000);
    const late = replBuy(500_000_000, 300_000_000, "2025-06-11");
    expect(late.reductionAmount).toBe(0);
    expect(late.reductionType).toBeUndefined();
    expect(late.totalTaxAfterReduction).toBe(6_500_000);
  });

  it("#12 3주택·조정 5억(12%) · 보상금 3억 → 초과액에도 중과 반영 세율 (Q-2)", () => {
    const r = replBuy(500_000_000, 300_000_000, D, { houseCountAfter: 3, isRegulatedArea: true });
    expect([r.acquisitionTax, r.ruralSpecialTax, r.localEducationTax]).toEqual([60_000_000, 5_000_000, 2_000_000]);
    expect(r.appliedRate).toBe(0.12);
    expect(r.replacementDetail?.excessTax).toBe(24_000_000);
    expect(r.reductionAmount).toBe(36_000_000);
    expect(r.localEducationTaxReduction).toBe(1_200_000);
    expect(r.ruralSpecialTaxReduction).toBe(3_000_000);
    // 67,000,000 − 36,000,000 − 1,200,000 − 3,000,000 = 26,800,000 (계획서 §8 #12 정정분)
    expect(r.totalTaxAfterReduction).toBe(26_800_000);
    expect(r.replacementDetail?.warnings.join(" ")).toContain("중과세율이 함께 걸려");
    // V-3 해소: 영 §28의2·§28의4에 수용 대체취득 주택 제외 규정 없음 — 중과가 걸린 주택에만 안내
    expect(r.replacementDetail?.warnings.join(" ")).toContain("§28의4(주택 수 산정)에는 수용 대체취득 주택을 빼는 규정이 없어");
    expect(replBuy(500_000_000, 300_000_000, D).replacementDetail?.warnings.join(" ")).not.toContain("§28의4");
  });
});
