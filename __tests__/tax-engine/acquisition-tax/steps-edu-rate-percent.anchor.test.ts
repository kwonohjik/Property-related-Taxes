/**
 * 계산 과정 「지방교육세 감면」 감면율 표시 — 취득세 감면 후속 리뷰 2026-12-22 AF-21(R-04·X-03)
 * `Math.floor(rate * 100)`가 부동소수 오차로 1%p 낮게 나왔다(0.29 × 100 = 28.999… → 「28%」인데 금액은 29%로 계산).
 * 표시만 고친다 — 금액(applyRate)은 그대로.
 */
import { describe, it, expect } from "vitest";
import { reductionRatePercentText } from "../../../lib/tax-engine/acquisition-tax-steps";
import { house, pop } from "./regional-housing-fixtures";

describe("AF-21 감면율 백분율 표시", () => {
  it("0%~100% 1% 단위 전수 — k/100 → 「k%」", () => {
    const wrong = Array.from({ length: 101 }, (_, k) => k).filter((k) => reductionRatePercentText(k / 100) !== `${k}%`);
    expect(wrong).toEqual([]);
  });
  it("두 감면율의 합(법률 25% + 조례 1~25%)도 정확 — 0.25 + 0.04 = 0.29 → 29%", () => {
    const wrong = Array.from({ length: 25 }, (_, i) => i + 1).filter((k) => reductionRatePercentText(0.25 + k / 100) !== `${25 + k}%`);
    expect(wrong).toEqual([]);
  });
  it("소수 감면율은 버리지 않는다 — 85% × 50% = 42.5%", () => {
    expect(reductionRatePercentText(0.85 * 0.5)).toBe("42.5%");
  });
  it("엔진 — 인구감소지역 3억 · 조례 4% → 「지방교육세 300,000 × 취득세 감면율 29% = 87,000」", () => {
    const r = house(300_000_000, "2026-06-01", pop({ popDeclineOrdinanceRate: 0.04 }));
    expect(r.reductionType).toBe("population_decline");
    const s = r.steps.find((x) => x.label === "지방교육세 감면");
    expect(s?.formula).toBe("지방교육세 300,000 × 취득세 감면율 29% = 87,000");
    expect(s?.amount).toBe(-87_000);
  });
});
