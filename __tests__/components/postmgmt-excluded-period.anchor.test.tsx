/**
 * @vitest-environment jsdom
 *
 * 영농·가업 사후관리 화면 — 「5년에서 뺄 기간」을 넣으면 만료일이 늘고 결과가 바뀐다(사용자 결정 2027-01-02).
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

function fill(root: HTMLElement, ymd: string) {
  const [y, m, d] = ymd.split("-");
  fireEvent.change(within(root).getByLabelText("연도"), { target: { value: y } });
  fireEvent.change(within(root).getByLabelText("월"), { target: { value: m } });
  fireEvent.change(within(root).getByLabelText("일"), { target: { value: d } });
}
const fieldOf = (label: string) => screen.getByText(label).parentElement as HTMLElement;
const calcButton = () => screen.getByRole("button", { name: "추징세액 계산" }) as HTMLButtonElement;
const addPeriod = (i: number, from: string, to: string) => {
  fireEvent.click(screen.getByRole("button", { name: "+ 기간 추가" }));
  fill(screen.getByTestId(`excluded-period-from-${i}`), from);
  fill(screen.getByTestId(`excluded-period-to-${i}`), to);
};

const QUERY = "originalDeduction=1500000000&estateValue=2500000000&rawDeduction=1500000000&deductionLimit=2500000000";

describe("영농 사후관리 화면", () => {
  function open() {
    mockParams = new URLSearchParams(`${QUERY}&deathDate=2020-03-10&filingDeadline=2020-09-30`);
    render(<FarmingPostMgmtPage />);
    fireEvent.click(screen.getByRole("radio", { name: /영농 종사 중단/ }));
    fill(fieldOf("위반 발생일"), "2025-09-01");
  }

  it("기간이 없으면 5년 경과 — 입력 안내를 함께 보인다", () => {
    open();
    fireEvent.click(calcButton());
    expect(screen.getByText("✓ 추징 대상 아님 (5년 사후관리기간 경과)")).toBeTruthy();
    expect(screen.getByText(/「5년에서 뺄 기간」에 넣어 다시 계산하세요/)).toBeTruthy();
  });

  it("1년(364일)을 넣으면 만료일이 보이고 추징으로 바뀐다", () => {
    open();
    fireEvent.click(calcButton());
    addPeriod(0, "2021-01-01", "2021-12-31");
    expect(screen.queryByText("사후관리 추징 결과")).toBeNull();
    expect(screen.getByTestId("excluded-period-end").textContent).toContain("2026-03-09");
    fireEvent.click(calcButton());
    expect(screen.queryByText(/추징 대상 아님/)).toBeNull();
    expect(screen.getByText(/만료일을 2026-03-09로 계산했습니다/)).toBeTruthy();
  });

  it("끝날을 비우면 계산하지 못하고, 줄을 지우면 다시 된다", () => {
    open();
    fireEvent.click(screen.getByRole("button", { name: "+ 기간 추가" }));
    fill(screen.getByTestId("excluded-period-from-0"), "2021-01-01");
    expect(screen.getByTestId("fp-date-error").textContent).toContain("모두 입력하세요");
    expect(calcButton().disabled).toBe(true);
    fireEvent.click(screen.getByRole("button", { name: "삭제" }));
    expect(calcButton().disabled).toBe(false);
  });

  it("조세포탈·회계부정 사유에는 칸이 없고 안내도 가리키지 않는다", () => {
    open();
    fireEvent.click(screen.getByRole("radio", { name: /조세포탈/ }));
    expect(screen.queryByTestId("excluded-period-fields")).toBeNull();
    expect(screen.queryByText(/5년에서 뺄 기간/)).toBeNull();
  });

  it("시작일과 끝날이 같으면 0일이라고 알리고, 만료일 뒤라고 안내하지 않는다", () => {
    open();
    addPeriod(0, "2021-01-01", "2021-01-01");
    fireEvent.click(calcButton());
    expect(screen.getByTestId("excluded-period-zero").textContent).toContain("0일");
    expect(screen.queryByTestId("excluded-period-uncounted")).toBeNull();
    expect(screen.queryByText(/만료일 뒤에 시작한 기간은/)).toBeNull();
    expect(screen.getByText(/5년 사후관리기간 경과/)).toBeTruthy();
  });

  it("하루짜리 줄과 만료일 뒤 줄이 함께 있으면 두 이유를 각각 알린다", () => {
    open();
    addPeriod(0, "2021-01-01", "2021-01-01");
    addPeriod(1, "2025-04-01", "2025-04-30");
    expect(screen.getByTestId("excluded-period-zero").textContent).toContain("0일");
    expect(screen.getByTestId("excluded-period-uncounted").textContent).toContain("2025-03-10");
    fireEvent.click(calcButton());
    expect(screen.getByText(/5년 만료일 뒤에 시작한 기간은 더하지 않았습니다/)).toBeTruthy();
    expect(screen.queryByText(/입력한 기간은 5년 만료일 뒤에/)).toBeNull();
  });

  it("만료일 뒤에 시작한 기간은 세지 않은 이유를 알리고 다시 넣으라고 하지 않는다", () => {
    open();
    addPeriod(0, "2025-04-01", "2025-04-30");
    expect(screen.getByTestId("excluded-period-uncounted").textContent).toContain("2025-03-10");
    fireEvent.click(calcButton());
    expect(screen.getByText(/5년 만료일 뒤에 시작한 기간은 더하지 않았습니다/)).toBeTruthy();
    expect(screen.queryByText(/넣어 다시 계산하세요/)).toBeNull();
  });
});

describe("가업 사후관리 화면", () => {
  function open() {
    mockParams = new URLSearchParams(`${QUERY}&deathDate=2024-03-10&filingDeadline=2024-09-30`);
    render(<FamilyBusinessPostMgmtPage />);
    fireEvent.click(screen.getByRole("radio", { name: /가업 미종사/ }));
    fill(screen.getByTestId("fb-violation-date-0"), "2029-09-01");
  }

  it("기간이 없으면 5년 경과 면제와 입력 안내", () => {
    open();
    fireEvent.click(calcButton());
    expect(screen.getByText("면제 (5년 사후관리기간 경과 · 상증법 §18의2⑤)")).toBeTruthy();
    expect(screen.getByTestId("fb-postmgmt-excluded-period-hint")).toBeTruthy();
  });

  it("1년(364일)을 넣으면 추징되고 확인 필요가 보인다", () => {
    open();
    addPeriod(0, "2025-01-01", "2025-12-31");
    fireEvent.click(calcButton());
    expect(screen.queryByText(/사후관리기간 경과/)).toBeNull();
    expect(screen.getByTestId("fb-postmgmt-confirm-needed").textContent).toContain("만료일을 2030-03-09로 계산");
  });
});
