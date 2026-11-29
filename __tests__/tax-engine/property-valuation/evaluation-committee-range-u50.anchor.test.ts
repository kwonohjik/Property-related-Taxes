/**
 * U-50 (비상장주식 리뷰 2026-11-28) — §54⑥ 70% 하한을 내림하면 70% 미만 신청가액도 「범위 내」가 된다.
 *
 * 법 근거(KoreanLaw MCP 본문 확인): 상증령 §54⑥ 단서 「납세자가 평가한 가액이 보충적 평가방법에 따른
 *   주식평가액의 100분의 70에서 100분의 130까지의 범위 안의 가액인 경우로 한정한다」.
 * ⇒ 판정은 정수 비교 taxpayer×10 ≥ supplementary×7 · taxpayer×10 ≤ supplementary×13.
 *
 * 종전: lower = floor(supp × 0.7) — 90 × 0.7 = 62.99… → 62, 10,001 × 0.7 = 7,000.7 → 7,000.
 */
import { describe, it, expect } from "vitest";
import {
  validatePerShareRange,
  applyEvaluationCommittee,
} from "@/lib/tax-engine/property-valuation/evaluation-committee-section-54-6";

describe("U-50 — §54⑥ 70~130% 범위 정수 판정", () => {
  it("보충적 90 · 신청 62 → 범위 밖 (정확한 70% = 63, 종전 하한 62·범위 내)", () => {
    const r = validatePerShareRange(90, 62);
    expect(r.isWithinRange).toBe(false);
    expect(r.lower).toBe(63);
    expect(validatePerShareRange(90, 63).isWithinRange).toBe(true);
  });

  it("보충적 10,001 · 신청 7,000 → 범위 밖 (70% = 7,000.7, 종전 하한 7,000·범위 내) · 하한 표시 7,001", () => {
    const r = validatePerShareRange(10_001, 7_000);
    expect(r.isWithinRange).toBe(false);
    expect(r.lower).toBe(7_001);
    expect(validatePerShareRange(10_001, 7_001).isWithinRange).toBe(true);
  });

  it("보충적 12,345 · 신청 8,641 → 범위 밖 (70% = 8,641.5) · 8,642는 범위 안", () => {
    expect(validatePerShareRange(12_345, 8_641).isWithinRange).toBe(false);
    expect(validatePerShareRange(12_345, 8_642).isWithinRange).toBe(true);
  });

  it("상한 130% 정확값 포함 · 초과 제외 — (100,130) 안 · (100,131) 밖 · upper 130", () => {
    expect(validatePerShareRange(100, 130).isWithinRange).toBe(true);
    expect(validatePerShareRange(100, 131).isWithinRange).toBe(false);
    expect(validatePerShareRange(100, 130).upper).toBe(130);
    expect(validatePerShareRange(1_000, 1_300).isWithinRange).toBe(true);
  });

  it("경고 분기도 같은 술어 — (90, 62)는 out_of_range_below, 메시지 하한 63", () => {
    const r = applyEvaluationCommittee({ method: "clm", taxpayerPerShareValuation: 62 }, 90);
    expect(r.isWithinRange).toBe(false);
    const below = r.warnings.find((w) => w.reason === "out_of_range_below");
    expect(below?.message).toContain("70% 하한(63)");
  });
});
