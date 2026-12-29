/**
 * Step4 「상속외자 유증 §19·§24」 칩 — 꺼져 있어도 협의분할 도출액이 자동 반영됨을 표시한다.
 * (§24①1호 강행규정 — 엔진 section24-bequest. 칩은 직접 입력 덮어쓰기 전용)
 */
import { describe, it, expect, vi, afterEach } from "vitest";
import { render, screen, cleanup } from "@testing-library/react";
import { Step4DeductionChecklist } from "@/components/calc/inheritance/Step4DeductionChecklist";
import { INITIAL_FORM } from "@/components/calc/inheritance/shared";
import type { FormState } from "@/components/calc/inheritance/shared";

afterEach(() => cleanup());

function renderChecklist(legateeAutoAmount: number, overrides: Partial<FormState> = {}, heirWaiverAutoAmount = 0) {
  render(
    <Step4DeductionChecklist
      form={{ ...INITIAL_FORM, ...overrides } as FormState}
      set={vi.fn()}
      autoDetected={{ spouse: false, financial: false, cohabit: false, farming: false }}
      legateeAutoAmount={legateeAutoAmount}
      heirWaiverAutoAmount={heirWaiverAutoAmount}
    />,
  );
}

describe("Step4 상속외자 유증 칩 — 자동 반영 표시", () => {
  it("칩 OFF + 도출액 5억 → 「자동 반영 500,000,000원」", () => {
    renderChecklist(500_000_000);
    expect(screen.getByTestId("manual-chip-auto-legatee").textContent).toBe(
      "자동 반영 500,000,000원",
    );
  });

  it("도출액 0 → 표시 없음", () => {
    renderChecklist(0);
    expect(screen.queryByTestId("manual-chip-auto-legatee")).toBeNull();
  });

  it("칩 ON(직접 입력 덮어쓰기) → 자동 반영 표시 없음", () => {
    renderChecklist(500_000_000, { deductionChecklistOverrides: { legatee: true } });
    expect(screen.queryByTestId("manual-chip-auto-legatee")).toBeNull();
  });
});
