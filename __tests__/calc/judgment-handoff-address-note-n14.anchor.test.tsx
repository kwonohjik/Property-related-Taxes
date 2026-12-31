/**
 * N-14 (결정 Q-5) — 주택을 소재지 없이 넘길 때 「주소 기준으로 다시 판정」 안내를 덧붙인다. D-6 동작(주소 없으면 토글 유지)은 바꾸지 않는다.
 */
import { describe, it, expect, afterEach } from "vitest";
import { render, screen, cleanup } from "@testing-library/react";
import { JudgmentHandoffNotes } from "@/components/calc/results/JudgmentHandoffNotes";

afterEach(cleanup);
const text = (remaining: string[]) => {
  render(<JudgmentHandoffNotes testIdPrefix="one-house-to-calculator" remainingInputs={remaining} />);
  const t = screen.getByTestId("one-house-to-calculator-remaining").textContent;
  cleanup();
  return t;
};

describe("넘기기 안내 — 소재지 재판정 문구", () => {
  it("주택 · 소재지 비어 있음 → 문구가 있다", () => {
    expect(text(["소재지", "취득가액"])).toContain("조정대상지역이 주소 기준으로 다시 판정됩니다");
  });
  it("주택 · 소재지 있음 → 없다", () => {
    expect(text(["취득가액"])).not.toContain("주소 기준으로");
  });
  it("조합원입주권 → 없다", () => {
    expect(text(["소재지", "권리가액", "관리처분계획 인가 전 부분의 종전 주택 취득가액"])).not.toContain("주소 기준으로");
  });
});
