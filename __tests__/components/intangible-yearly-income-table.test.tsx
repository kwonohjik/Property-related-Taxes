/**
 * 무체재산권 연도별 확정 수입 입력표 — 행 수=잔존연수, 저장 배열은 UI가 자르거나 늘리지 않는다(useEffect 미러링 금지).
 */
import { describe, it, expect, afterEach, vi } from "vitest";
import { render, cleanup, screen, fireEvent } from "@testing-library/react";
import { IntangibleYearlyIncomeTable } from "@/components/calc/inheritance/estate-card/variants/IntangibleYearlyIncomeTable";

afterEach(cleanup);

const rows = (id = "i1") => document.querySelectorAll(`[data-testid^="intangible-ip-yearly-income-${id}-"]`);

describe("IntangibleYearlyIncomeTable", () => {
  it("행 수 = 잔존연수 N", () => {
    render(<IntangibleYearlyIncomeTable itemId="i1" years={5} value={undefined} onChange={() => {}} />);
    expect(rows()).toHaveLength(5);
  });

  it("잔존연수를 알 수 없으면 입력 칸 대신 안내", () => {
    render(<IntangibleYearlyIncomeTable itemId="i1" years={undefined} value={undefined} onChange={() => {}} />);
    expect(rows()).toHaveLength(0);
    expect(screen.getByText(/입력하면 연도별 수입금액 입력 칸이 나타납니다/)).toBeTruthy();
  });

  it("잔존연수 0년이면 입력 칸 없음", () => {
    render(<IntangibleYearlyIncomeTable itemId="i1" years={0} value={[]} onChange={() => {}} />);
    expect(rows()).toHaveLength(0);
  });

  it("저장값을 해당 연차 칸에 표시 — 빈 칸(null)은 비어 있고 0은 0으로 보인다", () => {
    render(<IntangibleYearlyIncomeTable itemId="i1" years={3} value={[1_000_000, null, 0]} onChange={() => {}} />);
    const inputs = Array.from(rows()) as HTMLInputElement[];
    expect(inputs[0].value).toBe("1,000,000");
    expect(inputs[1].value).toBe("");
    expect(inputs[2].value).toBe("0");
  });

  it("3년차를 먼저 입력하면 앞 칸은 null로 채운 배열 1회 전달 (0으로 채우지 않는다)", () => {
    const onChange = vi.fn();
    render(<IntangibleYearlyIncomeTable itemId="i1" years={3} value={undefined} onChange={onChange} />);
    fireEvent.change(document.querySelector('[data-testid="intangible-ip-yearly-income-i1-3"]')!, {
      target: { value: "7000000" },
    });
    expect(onChange).toHaveBeenCalledTimes(1);
    expect(onChange).toHaveBeenCalledWith([null, null, 7_000_000]);
  });

  it("0을 입력하면 null이 아니라 확정 0원(0)으로 저장", () => {
    const onChange = vi.fn();
    render(<IntangibleYearlyIncomeTable itemId="i1" years={2} value={[5, null]} onChange={onChange} />);
    fireEvent.change(document.querySelector('[data-testid="intangible-ip-yearly-income-i1-2"]')!, {
      target: { value: "0" },
    });
    expect(onChange).toHaveBeenCalledWith([5, 0]);
  });

  it("값을 지우면 null (미입력)", () => {
    const onChange = vi.fn();
    render(<IntangibleYearlyIncomeTable itemId="i1" years={2} value={[5, 6]} onChange={onChange} />);
    fireEvent.change(document.querySelector('[data-testid="intangible-ip-yearly-income-i1-2"]')!, {
      target: { value: "" },
    });
    expect(onChange).toHaveBeenCalledWith([5, null]);
  });

  it("N이 줄어도 저장 배열은 그대로 — 초과 입력을 알리고 지우기 버튼으로만 자른다", () => {
    const onChange = vi.fn();
    render(<IntangibleYearlyIncomeTable itemId="i1" years={2} value={[1, 2, 3, 4]} onChange={onChange} />);
    expect(rows()).toHaveLength(2);
    expect(onChange).not.toHaveBeenCalled(); // 렌더만으로 배열을 자르지 않는다
    fireEvent.click(screen.getByTestId("intangible-ip-yearly-excess-clear-i1"));
    expect(onChange).toHaveBeenCalledTimes(1);
    expect(onChange).toHaveBeenCalledWith([1, 2]);
  });

  it("초과 입력이 없으면 지우기 버튼 없음", () => {
    render(<IntangibleYearlyIncomeTable itemId="i1" years={2} value={[1, 2]} onChange={() => {}} />);
    expect(screen.queryByTestId("intangible-ip-yearly-excess-clear-i1")).toBeNull();
  });

  it("일괄 채우기 — 값이 비어 있으면 비활성, 클릭 1회에 N개 전부 채움", () => {
    const onChange = vi.fn();
    render(<IntangibleYearlyIncomeTable itemId="i1" years={4} value={undefined} onChange={onChange} />);
    const apply = screen.getByTestId("intangible-ip-yearly-fill-apply-i1") as HTMLButtonElement;
    expect(apply.disabled).toBe(true);
    fireEvent.change(screen.getByTestId("intangible-ip-yearly-fill-value-i1"), { target: { value: "2500000" } });
    expect(apply.disabled).toBe(false);
    fireEvent.click(apply);
    expect(onChange).toHaveBeenCalledTimes(1);
    expect(onChange).toHaveBeenCalledWith([2_500_000, 2_500_000, 2_500_000, 2_500_000]);
  });
});
