/**
 * @vitest-environment jsdom
 *
 * 영농 요건 칸의 종사 기간 문구가 상속개시일을 따른다 (리뷰 N-27)
 * 근거: __tests__/tax-engine/inheritance/farming-decedent-years-era.anchor.test.ts
 */
import { afterEach, describe, expect, it, vi } from "vitest";
import { cleanup, fireEvent, render, screen } from "@testing-library/react";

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

describe("영농 요건 — 상속개시일을 고친 뒤 앞서 켠 2년 답", () => {
  const title = "상속개시일 8년 전부터 계속 직접 영농 종사 (§16②1호가)";
  const stale = "앞서 켠 답은 2년 기준입니다";
  const setup = (answered: 2 | 8) => {
    const onChange = vi.fn();
    render(
      <FarmingEligibilitySection
        farming={{ ...farming, decedentEightYearFarming: true, decedentFarmingAnsweredYears: answered }}
        estateItems={[]}
        heirs={[]}
        deathDate="2024-01-01"
        onChange={onChange}
      />,
    );
    const toggle = screen.getByText(title).closest("label")!.querySelector("input,[role=switch],[role=checkbox]") as HTMLElement;
    return { onChange, toggle };
  };
  const isOn = (el: HTMLElement) => (el as HTMLInputElement).checked === true || el.getAttribute("aria-checked") === "true";

  it("꺼진 것으로 보이고 다시 확인하라고 적는다 — 켜면 8년 답으로 남는다", () => {
    const { onChange, toggle } = setup(2);
    expect(isOn(toggle)).toBe(false);
    expect(document.body.textContent).toContain(stale);
    fireEvent.click(toggle);
    expect(onChange).toHaveBeenCalledWith(
      expect.objectContaining({ decedentEightYearFarming: true, decedentFarmingAnsweredYears: 8 }),
    );
  });

  it("8년 답은 그대로 켜져 있다", () => {
    const { toggle } = setup(8);
    expect(isOn(toggle)).toBe(true);
    expect(document.body.textContent).not.toContain(stale);
  });
});
