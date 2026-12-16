// @vitest-environment jsdom
/**
 * 집행기준 2-1의2-4 — 혼인·동거봉양 합가 시 각각 1세대로 보는 기간 안내 (시행령 §1의2④⑤).
 * 혼인 기간은 과세연도로 갈린다: 2023년분까지 5년, 2024년분부터 10년(대통령령 제34994호 부칙 제2조).
 * 「배우자의」 직계존속 문언은 대통령령 제35352호(2025.2.28.) 이후 2025년분부터.
 */
import { describe, it, expect, afterEach } from "vitest";
import { render, screen, cleanup } from "@testing-library/react";

import {
  HouseholdScopeHint,
  marriageSeparateYears,
} from "@/components/calc/comprehensive/HouseholdScopeHint";

afterEach(cleanup);

const hintText = (year: number) => {
  render(<HouseholdScopeHint assessmentYear={year} />);
  return screen.getByTestId("comprehensive-household-scope-hint").textContent ?? "";
};

describe("혼인 기간 — 과세연도 경계", () => {
  it.each([
    [2021, 5],
    [2023, 5],
    [2024, 10],
    [2026, 10],
  ] as const)("%i년분 → %i년", (year, years) => {
    expect(marriageSeparateYears(year)).toBe(years);
    expect(hintText(year)).toContain(`혼인한 날부터 ${years}년 동안`);
  });
});

describe("동거봉양 합가", () => {
  it("지원 연도 전부 10년", () => {
    expect(hintText(2021)).toContain("합가한 날부터 10년 동안");
  });

  it("2024년분까지는 「배우자의」 문언 없음, 2025년분부터 표시", () => {
    expect(hintText(2024)).not.toContain("배우자의");
    cleanup();
    expect(hintText(2025)).toContain("본인 또는 배우자의 60세 이상 직계존속");
  });
});
