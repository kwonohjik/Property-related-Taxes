/**
 * @vitest-environment jsdom
 *
 * RO2612 r2-aux-results-04 — 보조 계산기는 계산 뒤 입력을 고치면 이전 결과를 보여주지 않는다.
 * (공익법인 가산세 · 영농 사후관리 · 가업 사후관리 · 공익법인 출연재산 사후관리 각 호)
 *
 * 종전: 결과를 계산 버튼에서만 채우고 지우지 않아, 입력을 고쳐도 고치기 전 금액이
 * 화면·인쇄물에 남았다.
 */
import React from "react";
import { describe, it, expect, afterEach, vi } from "vitest";
import { render, cleanup, screen, fireEvent, within } from "@testing-library/react";

let mockParams = new URLSearchParams();
vi.mock("next/navigation", () => ({
  useRouter: () => ({ push: vi.fn() }),
  useSearchParams: () => mockParams,
}));

import PublicInterestPenaltyPage from "@/app/calc/public-interest-penalty/page";
import FarmingPostMgmtPage from "@/app/calc/inheritance-postmgmt/page";
import FamilyBusinessPostMgmtPage from "@/app/calc/family-business-postmgmt/page";
import { Clause3Form } from "@/app/calc/public-interest-postmgmt/Clause3Form";

afterEach(() => {
  cleanup();
  mockParams = new URLSearchParams();
});

function typeInto(el: HTMLElement, value: string) {
  fireEvent.change(el, { target: { value } });
}

function fillDate(root: HTMLElement, ymd: string) {
  const [y, m, d] = ymd.split("-");
  typeInto(within(root).getByLabelText("연도"), y);
  typeInto(within(root).getByLabelText("월"), m);
  typeInto(within(root).getByLabelText("일"), d);
}

describe("공익법인 가산세 — 입력 변경 시 이전 결과 무효화", () => {
  it("② 매각대금으로 계산 → 1년 사용실적을 고치면 결과가 사라지고, 다시 계산하면 새 결과", () => {
    render(<PublicInterestPenaltyPage />);
    // 토글 순서: ① 운용소득 · ② 매각대금 · ③ 의무지출
    fireEvent.click(screen.getAllByRole("switch")[1]);
    typeInto(screen.getByTestId("pn-sale-proceeds"), "1000000000");
    typeInto(screen.getByTestId("pn-sale-used-1y"), "0");
    typeInto(screen.getByTestId("pn-sale-used-2y"), "0");
    fireEvent.click(screen.getByRole("button", { name: "가산세 계산" }));
    expect(screen.getByTestId("pn-total-penalty").textContent).not.toBe("0원");
    const before = screen.getByTestId("pn-total-penalty").textContent;

    typeInto(screen.getByTestId("pn-sale-used-1y"), "300000000");
    expect(screen.queryByTestId("pn-result")).toBeNull();

    fireEvent.click(screen.getByRole("button", { name: "가산세 계산" }));
    expect(screen.getByTestId("pn-total-penalty").textContent).not.toBe(before);
  });
});

describe("영농 사후관리 — 입력 변경 시 이전 결과 무효화", () => {
  it("계산 뒤 공제액을 고치면 결과 섹션이 사라진다", () => {
    mockParams = new URLSearchParams(
      "originalDeduction=1000000000&estateValue=1800000000&rawDeduction=1000000000&deductionLimit=1800000000&deathDate=2024-01-10&filingDeadline=2024-07-31",
    );
    const { container } = render(<FarmingPostMgmtPage />);
    const violationDateLabel = screen.getByText("위반 발생일");
    fillDate(violationDateLabel.parentElement as HTMLElement, "2026-03-15");
    typeInto(within(container).getByLabelText("처분한 영농상속재산 가액"), "3000000000");
    typeInto(within(container).getByLabelText("영농상속받은 재산 전체 가액"), "3000000000");
    fireEvent.click(screen.getByRole("button", { name: "추징세액 계산" }));
    expect(screen.getByText("사후관리 추징 결과")).toBeTruthy();

    typeInto(within(container).getByLabelText("공제받은 영농상속공제액"), "500000000");
    expect(screen.queryByText("사후관리 추징 결과")).toBeNull();
  });
});

describe("가업 사후관리 — 입력 변경 시 이전 결과 무효화", () => {
  it("계산 뒤 위반일을 고치면 결과 섹션이 사라진다", () => {
    mockParams = new URLSearchParams(
      "originalDeduction=10000000000&estateValue=30000000000&rawDeduction=10000000000&deductionLimit=30000000000&deathDate=2025-01-01&filingDeadline=2025-07-31",
    );
    render(<FamilyBusinessPostMgmtPage />);
    fillDate(screen.getByTestId("violation-0"), "2026-06-01");
    fireEvent.click(within(screen.getByTestId("violation-0")).getByText("가업 미종사"));
    fireEvent.click(screen.getByRole("button", { name: "추징세액 계산" }));
    expect(screen.getByTestId("fb-postmgmt-result")).toBeTruthy();

    fillDate(screen.getByTestId("violation-0"), "2027-06-01");
    expect(screen.queryByTestId("fb-postmgmt-result")).toBeNull();
  });
});

describe("공익법인 출연재산 사후관리 3호 — 입력 변경 시 이전 결과 무효화", () => {
  it("계산 뒤 운용소득을 고치면 결과가 사라진다", () => {
    render(<Clause3Form />);
    const inputs = screen.getAllByRole("textbox");
    typeInto(inputs[0], "100000000");
    typeInto(inputs[1], "0");
    typeInto(inputs[2], "1000000000");
    const calc = screen.getAllByRole("button").find((b) => /계산/.test(b.textContent ?? "")) as HTMLElement;
    const before = document.body.textContent ?? "";
    fireEvent.click(calc);
    const after = document.body.textContent ?? "";
    expect(after.length).toBeGreaterThan(before.length);

    typeInto(inputs[0], "200000000");
    // 입력값은 textContent에 나오지 않는다 — 결과 블록만 사라졌으면 계산 전 화면과 같다
    expect(document.body.textContent).toBe(before);
  });
});
