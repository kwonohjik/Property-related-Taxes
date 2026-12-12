/**
 * 합병 후 분할 양도 토지의 취득시 기준시가 안내 — 집행기준 99-164-4(취득일 같음)·99-164-5(취득일 다름).
 * 안내 전용(세액 불변). 접힘 상태여도 DOM에 남아야 인쇄(`hidden print:block`)에 나온다.
 */
import { describe, it, expect, afterEach } from "vitest";
import { render, screen, cleanup, fireEvent } from "@testing-library/react";
import { ParcelMergeStdPriceHint } from "@/components/calc/transfer/ParcelMergeStdPriceHint";

afterEach(cleanup);

describe("ParcelMergeStdPriceHint — 합병 토지 취득시 기준시가 안내", () => {
  it("요약 줄이 보이고, 접힌 상태에서도 본문에 두 집행기준 번호가 DOM에 있다", () => {
    render(<ParcelMergeStdPriceHint />);
    expect(screen.getByText(/합병했다가 분할해 양도한 토지/)).toBeTruthy();
    expect(screen.getByText(/99-164-4/)).toBeTruthy();
    expect(screen.getByText(/99-164-5/)).toBeTruthy();
  });

  it("토글로 펼침 상태만 바뀐다", () => {
    render(<ParcelMergeStdPriceHint />);
    const toggle = screen.getByRole("button", { name: /합병했다가 분할해 양도한 토지/ });
    expect(toggle.getAttribute("aria-expanded")).toBe("false");
    fireEvent.click(toggle);
    expect(toggle.getAttribute("aria-expanded")).toBe("true");
    expect(screen.getByText(/먼저 취득한 자산부터 양도한 것으로/)).toBeTruthy();
  });

  it("리터럴 ÷ 를 화면에 쓰지 않는다", () => {
    const { container } = render(<ParcelMergeStdPriceHint />);
    expect(container.textContent).not.toContain("÷");
  });
});
