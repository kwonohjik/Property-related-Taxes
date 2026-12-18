/**
 * @vitest-environment jsdom
 *
 * 상속 2단계 — 채무 합계 칸(협의분할 OFF, 기본 경로)에도 §14 자동 공제 담보채무 안내가 보인다.
 *
 * 결함(2026-12-18 실측): 재산평가에서 담보채무 §14 자동 공제를 켜면 엔진이 그 담보채무를 이미 뺀다.
 * 협의분할 모드에는 「중복 입력하지 마세요」 카드가 있었지만 기본 경로인 합계 칸에는 없어서,
 * 같은 저당 1.5억을 합계 칸에 다시 넣으면 차감이 3.05억이 됐다.
 */

import { describe, it, expect, afterEach } from "vitest";
import { render, screen, cleanup, fireEvent } from "@testing-library/react";

import { Step2 } from "@/components/calc/inheritance/steps";
import { INITIAL_FORM } from "@/components/calc/inheritance/shared";
import type { EstateItem } from "@/lib/tax-engine/types/inheritance-gift.types";

afterEach(cleanup);
const noop = () => {};

const NOTICE = "자산 평가에서 반영된 담보채무 (§14 자동 공제)";

function landWithMortgage(optIn: boolean): EstateItem {
  return {
    id: "land-1",
    category: "real_estate_land",
    name: "토지",
    marketValue: 300_000_000,
    mortgageAmount: 150_000_000,
    deductSecuredClaimAsDebt: optIn,
  } as EstateItem;
}

describe("CDN — 채무 합계 칸의 담보채무 안내", () => {
  it("CDN-1 협의분할 OFF + §14 자동 공제 ON → 합계 칸 위에 안내 카드와 금액", () => {
    render(<Step2 form={{ ...INITIAL_FORM, estateItems: [landWithMortgage(true)] }} set={noop} />);
    expect(screen.getByText(NOTICE)).toBeTruthy();
    expect(screen.getByTestId("collateral-debt-notice").textContent).toContain("150,000,000");
    expect(screen.getByLabelText("공과금 + 채무 합계 (§14①1·3호)")).toBeTruthy();
  });

  it("CDN-2 §14 자동 공제 OFF → 안내 카드 없음", () => {
    render(<Step2 form={{ ...INITIAL_FORM, estateItems: [landWithMortgage(false)] }} set={noop} />);
    expect(screen.queryByText(NOTICE)).toBeNull();
  });

  it("CDN-3 협의분할 ON에서도 카드는 한 번만 보인다", () => {
    render(
      <Step2
        form={{ ...INITIAL_FORM, estateItems: [landWithMortgage(true)], debtItems: [] }}
        set={noop}
      />,
    );
    expect(screen.getAllByText(NOTICE)).toHaveLength(1);
    // 협의분할 ON이면 합계 칸은 없다
    expect(screen.queryByLabelText("공과금 + 채무 합계 (§14①1·3호)")).toBeNull();
  });

  it("CDN-4 협의분할 토글을 켜도 store에 담보채무를 쓰지 않는다(derive only)", () => {
    const calls: Record<string, unknown>[] = [];
    render(
      <Step2
        form={{ ...INITIAL_FORM, estateItems: [landWithMortgage(true)] }}
        set={(p: Record<string, unknown>) => calls.push(p)}
      />,
    );
    fireEvent.click(screen.getByRole("switch", { name: /채무·공과·장례비 협의분할 입력/ }));
    expect(calls.at(-1)?.debtItems).toEqual([]);
  });
});
