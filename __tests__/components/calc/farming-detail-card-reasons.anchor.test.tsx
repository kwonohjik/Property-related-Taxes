/** 영농상속공제 결과 카드 — 자격 미충족 사유는 카드를 펼치지 않아도 보이고, 그때는 빈 펼침 버튼을 두지 않는다 */
import { cleanup, render, screen } from "@testing-library/react";
import { afterEach, describe, expect, it } from "vitest";

import { FarmingDeductionDetailCard } from "@/components/calc/results/deduction-breakdown/FarmingDeductionDetailCard";
import type { FarmingDeductionDetail } from "@/lib/tax-engine/types/inheritance-farming.types";

afterEach(cleanup);

const base: FarmingDeductionDetail = {
  eligible: true,
  evaluated: true,
  ineligibleReasons: [],
  appliedAssetValue: 1_000_000_000,
  cappedDeduction: 1_000_000_000,
  appliedLimit: 3_000_000_000,
};

const card = (detail: FarmingDeductionDetail) =>
  render(<FarmingDeductionDetailCard detail={detail} triggerLabel="영농상속 공제" triggerValue="0" />);

/** 접힌 카드 안(PrintExpandable)에 있으면 true */
const insideCollapsed = (el: HTMLElement) => el.closest(".hidden") !== null;

const expandButton = () => screen.queryByRole("button", { name: "펼치기" });

describe("영농상속공제 결과 카드", () => {
  it("자격 미충족 사유는 접힘 없이 보이고 펼침 버튼이 없다", () => {
    card({
      ...base,
      eligible: false,
      cappedDeduction: 0,
      ineligibleReasons: ["§16③ — 상속인 18세 이상 미충족"],
    });
    expect(insideCollapsed(screen.getByText("§16③ — 상속인 18세 이상 미충족"))).toBe(false);
    expect(expandButton()).toBeNull();
  });

  it("자격 충족은 종전대로 접혀 있고 펼침 버튼이 있다", () => {
    card(base);
    expect(insideCollapsed(screen.getByText(/영농자산/))).toBe(true);
    expect(expandButton()).not.toBeNull();
  });

  it("요건 미평가 안내는 종전대로 접혀 있고 펼침 버튼이 있다", () => {
    card({ ...base, evaluated: false });
    expect(insideCollapsed(screen.getByText(/요건 미평가/))).toBe(true);
    expect(expandButton()).not.toBeNull();
  });
});
