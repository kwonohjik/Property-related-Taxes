/**
 * @vitest-environment jsdom
 *
 * DecimalInput — allowNegative·aria-label 추가분 (기본값은 기존 동작 그대로여야 한다)
 */
import { describe, it, expect, afterEach, vi } from "vitest";
import { render, screen, fireEvent, cleanup } from "@testing-library/react";
import { DecimalInput } from "@/components/calc/inputs/DecimalInput";

afterEach(cleanup);

function typed(raw: string, props: { allowNegative?: boolean } = {}) {
  cleanup(); // 한 테스트에서 여러 번 부른다
  const onChange = vi.fn();
  render(<DecimalInput value="" onChange={onChange} aria-label="테스트 칸" {...props} />);
  fireEvent.change(screen.getByLabelText("테스트 칸"), { target: { value: raw } });
  return onChange.mock.calls[0][0] as string;
}

describe("DecimalInput", () => {
  it("기본(allowNegative 없음)은 기존 그대로 — -·문자 제거, 둘째 소수점 제거, 선행 점 제거, 콤마 제거", () => {
    expect(typed("-0.5")).toBe("0.5");
    expect(typed("-")).toBe("");
    expect(typed("1,234.5.6")).toBe("1234.56"); // 둘째 점만 제거(기존 동작)
    expect(typed(".5")).toBe("5");
    expect(typed("12abc")).toBe("12");
  });

  it("allowNegative면 선행 - 1개만 보존 (전이 상태 포함)", () => {
    expect(typed("-", { allowNegative: true })).toBe("-");
    expect(typed("-0.", { allowNegative: true })).toBe("-0.");
    expect(typed("-0.01", { allowNegative: true })).toBe("-0.01");
    expect(typed("--5", { allowNegative: true })).toBe("-5");
    expect(typed("5-3", { allowNegative: true })).toBe("53"); // 중간 - 는 제거
    expect(typed("0.06", { allowNegative: true })).toBe("0.06");
  });

  it("aria-label을 내부 input에 전달하고, 없으면 속성을 달지 않는다", () => {
    render(<DecimalInput value="" onChange={() => {}} aria-label="이름 있음" />);
    expect(screen.getByLabelText("이름 있음").getAttribute("aria-label")).toBe("이름 있음");
    cleanup();
    const { container } = render(<DecimalInput value="" onChange={() => {}} />);
    expect(container.querySelector("input")!.hasAttribute("aria-label")).toBe(false);
  });
});
