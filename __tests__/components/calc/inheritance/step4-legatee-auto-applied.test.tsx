/**
 * Step4 「상속외자 유증 §19·§24」 칩 — 꺼져 있어도 협의분할 도출액이 자동 반영됨을 표시한다.
 * (§24①1호 강행규정 — 엔진 section24-bequest. 칩은 직접 입력 덮어쓰기 전용)
 */
import { describe, it, expect, vi, afterEach } from "vitest";
import { render, screen, cleanup } from "@testing-library/react";
import { Step4DeductionChecklist } from "@/components/calc/inheritance/Step4DeductionChecklist";
import { INITIAL_FORM } from "@/components/calc/inheritance/shared";
import type { FormState } from "@/components/calc/inheritance/shared";
import type { Heir } from "@/lib/tax-engine/types/inheritance-gift.types";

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

describe("Step4 상속포기 후순위 상속 — 자동으로 알 수 없을 때의 안내", () => {
  const H = (id: string, relation: Heir["relation"], over: Partial<Heir> = {}): Heir => ({ id, relation, name: id, ...over });
  const child = H("자녀", "child");
  const mother = H("모", "lineal_ascendant");
  const sub = (forRelation: "child" | "sibling") =>
    H("대습", "other", { substituteGroupId: "g", substituteForRelation: forRelation, substituteRole: "descendant" });
  const shown = (heirs: Heir[], over: Partial<FormState> = {}, auto = 0) => {
    renderChecklist(0, { heirs, ...over }, auto);
    const note = screen.queryByTestId("heir-waiver-manual-note");
    cleanup();
    return note !== null;
  };

  it("뒤 순위가 상속인이고 금액이 없으면 직접 넣으라고 알린다", () => {
    expect(shown([H("사촌", "other", { isHeir: true })])).toBe(true);
    expect(shown([mother])).toBe(true);
    expect(shown([H("형", "sibling")])).toBe(true);
    expect(shown([sub("sibling")])).toBe(true);
    expect(shown([H("배우자", "spouse", { isHeir: false }), mother])).toBe(true);
    // 금액을 넣고 칩을 끄면 계산에 들어가지 않는다
    expect(shown([mother], { heirWaiverAmount: "2395000000", deductionChecklistOverrides: { heirWaiver: false } })).toBe(true);
  });

  it("앞 순위가 상속인이거나, 자동 계산·직접 입력 금액이 있으면 나오지 않는다", () => {
    expect(shown([child, mother])).toBe(false);
    expect(shown([sub("child"), mother])).toBe(false);
    expect(shown([H("배우자", "spouse"), child])).toBe(false);
    expect(shown([{ ...child, isHeir: false }, mother], {}, 2_395_000_000)).toBe(false);
    expect(shown([mother], { heirWaiverAmount: "2395000000" })).toBe(false);
    expect(shown([])).toBe(false);
  });
});
