/**
 * @vitest-environment jsdom
 *
 * 가업·영농 사후관리 계산기 — 당초 신고 내용을 직접 입력해 §24 한도를 다시 계산한다 (사용자 결정 2026-12-26).
 * 숫자 근거: __tests__/tax-engine/inheritance/postmgmt-recapture-section24-limit.anchor.test.ts (A2·A4·A7)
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

  const S_LABEL = "§24 한도에서 빼는 금액";

  it("차감액 칸은 공제적용한도액이 0일 때만 뜬다", () => {
    open("1000000000");
    expect(screen.queryByLabelText(S_LABEL)).toBeNull();
    fillOriginalReturn("500000000", "1500000000", "500000000");
    expect(screen.queryByLabelText(S_LABEL)).toBeNull();
    type("공제적용한도액", "0");
    expect(screen.getByLabelText(S_LABEL)).toBeTruthy();
    const card = screen.getByTestId("postmgmt-original-return").textContent ?? "";
    for (const phrase of ["선순위인 상속인이 아닌 자", "상속 포기", "증여재산가액", "5억원을 초과"]) {
      expect(card).toContain(phrase);
    }
  });

  it("한도액 0 · 차감액 빈칸 → 사유를 보이고 계산 버튼 비활성", () => {
    open("1000000000");
    fillOriginalReturn("500000000", "1500000000", "0");
    expect(screen.getByTestId("postmgmt-original-error").textContent).toContain("빼는 금액을 입력하세요");
    expect(calcButton().disabled).toBe(true);
    expect(screen.queryByTestId("postmgmt-original-tax-base")).toBeNull();
  });

  it("차감액이 과세가액보다 작으면 모순 — 계산하지 않는다", () => {
    open("1000000000");
    fillOriginalReturn("500000000", "1500000000", "0");
    type(S_LABEL, "400000000");
    expect(screen.getByTestId("postmgmt-original-error").textContent).toContain("작으면");
    expect(calcButton().disabled).toBe(true);
  });

  it("차감액 10억 → 당초 과세표준 5억 · 추징 1.5억, 차감액을 고치면 결과가 사라진다", () => {
    open("1000000000");
    fillOriginalReturn("500000000", "1500000000", "0");
    type(S_LABEL, "1000000000");
    expect(screen.getByTestId("postmgmt-original-tax-base").textContent).toBe("500,000,000");
    fireEvent.click(calcButton());
    expect(screen.getByTestId("fb-postmgmt-net").textContent).toBe("150,000,000");
    type(S_LABEL, "1100000000");
    expect(screen.queryByTestId("fb-postmgmt-result")).toBeNull();
  });
});

describe("영농 사후관리 — 당초 신고 내용 직접 입력", () => {
  it("A4 → 추징세액 4,940만", () => {
    mockParams = new URLSearchParams(`originalDeduction=2000000000&${DATES}`);
    render(<FarmingPostMgmtPage />);
    fillDate(screen.getByText("위반 발생일").parentElement as HTMLElement, "2026-06-01");
    fillOriginalReturn("2000000000", "3703000000", "2000000000");
    fireEvent.click(calcButton());
    const section = screen.getByText("사후관리 추징 결과").closest("section") as HTMLElement;
    expect(within(section).getByText("추징세액 (재계산 증가분)").parentElement?.textContent).toContain("49,400,000");
    expect(within(section).getByTestId("postmgmt-limit-recalc-notice")).toBeTruthy();
  });
});
