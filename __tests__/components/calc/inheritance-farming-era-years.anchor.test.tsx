/**
 * @vitest-environment jsdom
 *
 * 영농 요건 칸의 종사 기간 문구가 상속개시일을 따른다 (리뷰 N-27)
 * 근거: __tests__/tax-engine/inheritance/farming-decedent-years-era.anchor.test.ts
 */
import { afterEach, describe, expect, it, vi } from "vitest";
import { cleanup, render, screen } from "@testing-library/react";

import { FarmingEligibilitySection } from "@/components/calc/inheritance/FarmingEligibilitySection";
import type { FarmingInheritanceInput } from "@/lib/tax-engine/types/inheritance-farming.types";

vi.mock("@/components/ui/law-article-modal", () => ({
  LawArticleModal: ({ label }: { label?: string }) => <span>{label}</span>,
}));

afterEach(() => cleanup());

const farming: FarmingInheritanceInput = {
  type: "personal",
  decedentEightYearFarming: false,
  decedentResidenceMet: true,
  heirIsAdult: true,
  heirTwoYearFarming: true,
  heirResidenceMet: true,
};

const show = (deathDate: string, type: FarmingInheritanceInput["type"] = "personal") =>
  render(
    <FarmingEligibilitySection
      farming={{ ...farming, type }}
      estateItems={[]}
      heirs={[]}
      deathDate={deathDate}
      onChange={vi.fn()}
    />,
  ).container.textContent ?? "";

describe("영농 요건 — 피상속인 종사 기간 문구", () => {
  it.each([
    ["2022-06-01", 2],
    ["2023-02-27", 2],
    ["2023-02-28", 8],
    ["2026-06-01", 8],
  ] as const)("개인 %s → %i년", (deathDate, years) => {
    const text = show(deathDate);
    expect(screen.getByText(`상속개시일 ${years}년 전부터 계속 직접 영농 종사 (§16②1호가)`)).toBeTruthy();
    expect(text).not.toContain(`${years === 2 ? 8 : 2}년 전부터 계속 직접 영농`);
  });

  it.each([
    ["2023-02-27", 2],
    ["2023-02-28", 8],
  ] as const)("법인 %s → %i년", (deathDate, years) => {
    show(deathDate, "corporate");
    expect(
      screen.getByText(`상속개시일 ${years}년 전부터 법인 경영 + 최대주주 50%+ 유지 (§16②2호)`),
    ).toBeTruthy();
  });

  it("2020.2.11. 전 상속에는 수용 1년 간주 문구를 적지 않는다", () => {
    expect(show("2020-02-10")).not.toContain("수용");
    cleanup();
    expect(show("2020-02-11")).toContain("수용 등으로 못 한 기간은 1년 이내만");
  });
});
