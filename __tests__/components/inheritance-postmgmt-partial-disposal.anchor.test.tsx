/**
 * @vitest-environment jsdom
 *
 * 영농 사후관리 계산기 — 「영농상속재산 처분」은 처분·전체 가액을 받는다 (리뷰 N-30)
 * 숫자 근거: __tests__/tax-engine/inheritance/farming-postmgmt-partial-disposal.anchor.test.ts
 */
import React from "react";
import { describe, it, expect, afterEach, vi } from "vitest";
import { render, cleanup, screen, fireEvent, within } from "@testing-library/react";

let mockParams = new URLSearchParams();
vi.mock("next/navigation", () => ({
  useRouter: () => ({ push: vi.fn() }),
  useSearchParams: () => mockParams,
}));

vi.mock("@/components/calc/inheritance/besshi-buppyo-6/Buppyo6PdfDownloadButton", () => ({ Buppyo6PdfDownloadButton: () => null }));

import FarmingPostMgmtPage from "@/app/calc/inheritance-postmgmt/page";

const DISPOSED = "처분한 영농상속재산 가액";
const TOTAL = "영농상속받은 재산 전체 가액";

afterEach(() => {
  cleanup();
  mockParams = new URLSearchParams();
});

const type = (label: string, value: string) =>
  fireEvent.change(screen.getByLabelText(label), { target: { value } });

const calcButton = () => screen.getByRole("button", { name: "추징세액 계산" }) as HTMLButtonElement;

function fillViolationDate() {
  const field = screen.getByText("위반 발생일").parentElement as HTMLElement;
  fireEvent.change(within(field).getByLabelText("연도"), { target: { value: "2026" } });
  fireEvent.change(within(field).getByLabelText("월"), { target: { value: "06" } });
  fireEvent.change(within(field).getByLabelText("일"), { target: { value: "01" } });
}

/** 상속개시 2024-03-10 · 공제 15억 · 당초 과세표준 10억(과세가액 25억 − 공제 15억) · 위반 2026-06-01 */
function open() {
  mockParams = new URLSearchParams("originalDeduction=1500000000&deathDate=2024-03-10&filingDeadline=2024-09-30");
  render(<FarmingPostMgmtPage />);
  fillViolationDate();
  type("상속세 과세가액", "2500000000");
  type("상속공제 항목 금액 합계 (한도 적용 전)", "1500000000");
  type("공제적용한도액", "2500000000");
}

describe("영농 사후관리 — 일부 처분", () => {
  it("두 가액을 넣기 전에는 계산하지 않고, 넣으면 비율만 산입한다", () => {
    open();
    expect(calcButton().disabled).toBe(true);
    type(DISPOSED, "599616000");
    expect(calcButton().disabled).toBe(true);
    type(TOTAL, "3837230000");
    expect(calcButton().disabled).toBe(false);
    fireEvent.click(calcButton());
    // 같은 금액이 부표 6 서식에도 실린다 — 결과 영역 안에서 찾는다
    const summary = screen.getByText("사후관리 추징 결과").parentElement as HTMLElement;
    expect(within(summary).getByText("234,394,081")).toBeTruthy();
    expect(screen.getAllByText("93,757,632").length).toBeGreaterThan(0);
  });

  it("처분가액이 전체보다 크면 오류를 보이고 계산하지 않는다", () => {
    open();
    type(DISPOSED, "4000000000");
    type(TOTAL, "3837230000");
    expect(screen.getByTestId("postmgmt-disposal-error").textContent).toContain("넘을 수 없습니다");
    expect(calcButton().disabled).toBe(true);
  });

  it.each([
    [DISPOSED, "700000000"],
    [TOTAL, "3900000000"],
  ])("「%s」을 고치면 결과가 사라진다", (label, next) => {
    open();
    type(DISPOSED, "599616000");
    type(TOTAL, "3837230000");
    fireEvent.click(calcButton());
    expect(screen.getByText("사후관리 추징 결과")).toBeTruthy();
    type(label, next);
    expect(screen.queryByText("사후관리 추징 결과")).toBeNull();
  });

  it("한 칸만 채우면 남은 칸을 알려 준다", () => {
    open();
    type(DISPOSED, "599616000");
    expect(screen.getByTestId("postmgmt-disposal-error").textContent).toContain("전체 가액을 입력하세요");
  });

  it("전체 가액이 공제액보다 작으면 계산하지 않는다", () => {
    open();
    type(DISPOSED, "500000000");
    type(TOTAL, "1000000000");
    expect(screen.getByTestId("postmgmt-disposal-error").textContent).toContain("공제액보다 작을 수 없습니다");
    expect(calcButton().disabled).toBe(true);
  });

  it("5년 경과 · 정당한 사유는 가액을 묻지 않고 계산한다", () => {
    open();
    fireEvent.click(screen.getByText("수용·협의매수"));
    expect(screen.queryByLabelText(DISPOSED)).toBeNull();
    expect(calcButton().disabled).toBe(false);
    fireEvent.click(screen.getByText("해당 없음"));
    expect(screen.getByLabelText(DISPOSED)).toBeTruthy();
    const field = screen.getByText("위반 발생일").parentElement as HTMLElement;
    fireEvent.change(within(field).getByLabelText("연도"), { target: { value: "2030" } });
    expect(screen.queryByLabelText(DISPOSED)).toBeNull();
    fireEvent.click(calcButton());
    expect(screen.getByText("✓ 추징 대상 아님 (5년 사후관리기간 경과)")).toBeTruthy();
  });

  it("당초 공제적용한도액 0원이면 추징이 0이라 가액을 묻지 않는다", () => {
    open();
    type("공제적용한도액", "0");
    expect(screen.queryByLabelText(DISPOSED)).toBeNull();
    expect(calcButton().disabled).toBe(false);
    fireEvent.click(calcButton());
    expect(screen.getByText("추징세액·이자상당액 0원 (공제받은 금액 없음)")).toBeTruthy();
  });

  it("영농 종사 중단은 가액 칸 없이 계산한다", () => {
    open();
    fireEvent.click(screen.getByText("영농 종사 중단"));
    expect(screen.queryByLabelText(DISPOSED)).toBeNull();
    expect(screen.queryByLabelText(TOTAL)).toBeNull();
    expect(calcButton().disabled).toBe(false);
  });
});
