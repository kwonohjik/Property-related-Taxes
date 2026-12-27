/**
 * @vitest-environment jsdom
 *
 * 가업·영농 사후관리 계산기 — 당초 신고 내용을 직접 입력해 §24 한도를 다시 계산한다 (사용자 결정 2026-12-26).
 * 숫자 근거: __tests__/tax-engine/inheritance/postmgmt-recapture-section24-limit.anchor.test.ts (A2·A4·A7·한도액 0)
 */
import React from "react";
import { describe, it, expect, afterEach, vi } from "vitest";
import { render, cleanup, screen, fireEvent, within } from "@testing-library/react";

let mockParams = new URLSearchParams();
vi.mock("next/navigation", () => ({
  useRouter: () => ({ push: vi.fn() }),
  useSearchParams: () => mockParams,
}));

import FarmingPostMgmtPage from "@/app/calc/inheritance-postmgmt/page";
import FamilyBusinessPostMgmtPage from "@/app/calc/family-business-postmgmt/page";

const ZERO_NOTICE =
  "당초 신고의 공제적용한도액이 0원이어서 이 공제로 줄어든 세액이 없습니다. 공제받은 금액이 없는 것으로 보아 추징세액을 0원으로 했습니다. 이 경우를 직접 다룬 해석례는 확인하지 못했습니다(확인 필요).";

afterEach(() => {
  cleanup();
  mockParams = new URLSearchParams();
});

function fillDate(root: HTMLElement, ymd: string) {
  const [y, m, d] = ymd.split("-");
  fireEvent.change(within(root).getByLabelText("연도"), { target: { value: y } });
  fireEvent.change(within(root).getByLabelText("월"), { target: { value: m } });
  fireEvent.change(within(root).getByLabelText("일"), { target: { value: d } });
}

const type = (label: string, value: string) =>
  fireEvent.change(screen.getByLabelText(label), { target: { value } });

const calcButton = () => screen.getByRole("button", { name: "추징세액 계산" }) as HTMLButtonElement;

function fillOriginalReturn(estate: string, raw: string, limit: string) {
  type("상속세 과세가액", estate);
  type("상속공제 항목 금액 합계 (한도 적용 전)", raw);
  type("공제적용한도액", limit);
}

const DATES = "deathDate=2024-03-10&filingDeadline=2024-09-30";

describe("가업 사후관리 — 당초 신고 내용 직접 입력", () => {
  const open = (deduction: string) => {
    mockParams = new URLSearchParams(`originalDeduction=${deduction}&${DATES}`);
    render(<FamilyBusinessPostMgmtPage />);
    fillDate(screen.getByTestId("violation-0"), "2026-06-01");
    fireEvent.click(within(screen.getByTestId("violation-0")).getByText("가업 미종사"));
  };

  it("A2 → 당초 과세표준 0 · 추징 4.4억 · 다시 계산한 값 4줄", () => {
    open("5000000000");
    expect(calcButton().disabled).toBe(true);
    fillOriginalReturn("5000000000", "8500000000", "5000000000");
    expect(screen.getByTestId("postmgmt-original-tax-base").textContent).toBe("0");
    fireEvent.click(calcButton());
    expect(screen.getByTestId("fb-postmgmt-net").textContent).toBe("440,000,000");
    const rows = screen.getByTestId("postmgmt-recalc-rows").textContent ?? "";
    expect(rows).toContain("10,000,000,000");
    expect(rows).toContain("1,500,000,000");
    expect(screen.getByTestId("postmgmt-limit-recalc-notice").textContent).toContain("§24 공제 한도를 다시 계산");
    expect(screen.queryByTestId("postmgmt-section24-threshold-notice")).toBeNull();
  });

  it("계산 뒤 당초 신고 내용을 고치면 결과가 사라진다", () => {
    open("5000000000");
    fillOriginalReturn("5000000000", "8500000000", "5000000000");
    fireEvent.click(calcButton());
    type("상속공제 항목 금액 합계 (한도 적용 전)", "5500000000");
    expect(screen.queryByTestId("fb-postmgmt-result")).toBeNull();
  });

  it("A7 당초 5억 이하 → 산입 후 5억 초과: 추징 0 + 확인 필요", () => {
    open("200000000");
    fillOriginalReturn("500000000", "700000000", "500000000");
    fireEvent.click(calcButton());
    expect(screen.getByTestId("fb-postmgmt-net").textContent).toBe("0");
    expect(screen.getByTestId("postmgmt-section24-threshold-notice").textContent).toContain("확인 필요");
  });

  it("한도액이 과세가액보다 크면 오류를 보이고 계산하지 않는다", () => {
    open("200000000");
    fillOriginalReturn("500000000", "700000000", "600000000");
    expect(screen.getByTestId("postmgmt-original-error").textContent).toContain("과세가액을 넘을 수 없습니다");
    expect(calcButton().disabled).toBe(true);
  });

  it("공제적용한도액 0 — 입력·결과 양쪽 안내, 추징 0, 산입·재계산 행 없음", () => {
    open("1000000000");
    fillOriginalReturn("500000000", "1500000000", "500000000");
    expect(screen.queryByTestId("postmgmt-zero-limit-notice")).toBeNull();
    type("공제적용한도액", "0");
    expect(screen.queryByLabelText("§24 한도에서 빼는 금액")).toBeNull();
    const input = screen.getByTestId("postmgmt-original-return");
    expect(within(input).getByTestId("postmgmt-zero-limit-notice").textContent).toBe(ZERO_NOTICE);
    expect(screen.getByTestId("postmgmt-original-tax-base").textContent).toBe("500,000,000");
    expect(calcButton().disabled).toBe(false);
    fireEvent.click(calcButton());

    const result = screen.getByTestId("fb-postmgmt-result");
    expect(within(result).getByTestId("fb-postmgmt-net").textContent).toBe("0");
    expect(within(result).getByTestId("postmgmt-zero-limit-notice").textContent).toBe(ZERO_NOTICE);
    expect(within(result).queryByTestId("postmgmt-recalc-rows")).toBeNull();
    expect(within(result).queryByTestId("postmgmt-limit-recalc-notice")).toBeNull();
    expect(result.textContent).not.toMatch(/산입|재계산/);
    expect(within(result).getByTestId("fb-postmgmt-deadline-0").textContent).toBe("—");
    expect(result.textContent).toContain("추징 없음 (공제받은 금액 없음)");
  });
});

/** 영농 「처분」의 처분·전체 가액 — 같은 값이면 전부 처분(산입액 = 공제액). 가업 화면에는 칸이 없다 */
function fillFullDisposal() {
  for (const label of ["처분한 영농상속재산 가액", "영농상속받은 재산 전체 가액"]) {
    const input = screen.queryByLabelText(label);
    if (input) fireEvent.change(input, { target: { value: "3000000000" } });
  }
}

describe("영농 사후관리 — 당초 신고 내용 직접 입력", () => {
  it("A4 → 추징세액 4,940만", () => {
    mockParams = new URLSearchParams(`originalDeduction=2000000000&${DATES}`);
    render(<FarmingPostMgmtPage />);
    fillDate(screen.getByText("위반 발생일").parentElement as HTMLElement, "2026-06-01");
    fillOriginalReturn("2000000000", "3703000000", "2000000000");
    fillFullDisposal();
    fireEvent.click(calcButton());
    const section = screen.getByText("사후관리 추징 결과").closest("section") as HTMLElement;
    expect(within(section).getByText("추징세액 (재계산 증가분)").parentElement?.textContent).toContain("49,400,000");
    expect(within(section).getByTestId("postmgmt-limit-recalc-notice")).toBeTruthy();
  });

  it("공제적용한도액 0 — 입력·결과 양쪽 안내, 추징 0, 신고기한·산입 행 없음", () => {
    mockParams = new URLSearchParams(`originalDeduction=1000000000&${DATES}`);
    render(<FarmingPostMgmtPage />);
    fillDate(screen.getByText("위반 발생일").parentElement as HTMLElement, "2026-06-01");
    fillOriginalReturn("500000000", "1500000000", "500000000");
    expect(screen.getByTestId("postmgmt-recapture-basis")).toBeTruthy();
    type("공제적용한도액", "0");
    // 산입해 다시 계산한다는 일반 근거 줄은 0원 안내와 함께 보이지 않는다
    expect(screen.queryByTestId("postmgmt-recapture-basis")).toBeNull();
    expect(within(screen.getByTestId("postmgmt-original-return")).getByTestId("postmgmt-zero-limit-notice").textContent).toBe(ZERO_NOTICE);
    fireEvent.click(calcButton());
    const section = screen.getByText("사후관리 추징 결과").closest("section") as HTMLElement;
    expect(within(section).getByText("추징세액·이자상당액 0원 (공제받은 금액 없음)")).toBeTruthy();
    expect(within(section).getByTestId("postmgmt-zero-limit-notice").textContent).toBe(ZERO_NOTICE);
    expect(section.textContent).not.toMatch(/추징 면제|추징세액 \(재계산|산입|다시 계산|신고기한/);
  });
});
