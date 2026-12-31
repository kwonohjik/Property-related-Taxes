/**
 * @vitest-environment jsdom
 *
 * 가업 사후관리 화면 — N-105·109·110·111·114·142·144 배선 anchor.
 * 금액 anchor는 `__tests__/tax-engine/inheritance/family-business-postmgmt-n103-n145.anchor.test.ts`.
 */
import React from "react";
import { describe, it, expect, afterEach, vi } from "vitest";
import { render, cleanup, screen, fireEvent, within } from "@testing-library/react";

let mockParams = new URLSearchParams();
vi.mock("next/navigation", () => ({
  useRouter: () => ({ push: vi.fn() }),
  useSearchParams: () => mockParams,
}));

import FamilyBusinessPostMgmtPage from "@/app/calc/family-business-postmgmt/page";
import { checkedRadioValue, radioValues } from "./_helpers/radio-values";

afterEach(() => {
  cleanup();
  mockParams = new URLSearchParams();
});

function open(deathDate = "2025-01-01", filingDeadline = "2025-07-31", extra = "") {
  mockParams = new URLSearchParams(
    `originalDeduction=10000000000&estateValue=30000000000&rawDeduction=10000000000&deductionLimit=30000000000&deathDate=${deathDate}&filingDeadline=${filingDeadline}${extra}`,
  );
  return render(<FamilyBusinessPostMgmtPage />);
}
function fillDate(root: HTMLElement, ymd: string) {
  const [y, m, d] = ymd.split("-");
  fireEvent.change(within(root).getByLabelText("연도"), { target: { value: y } });
  fireEvent.change(within(root).getByLabelText("월"), { target: { value: m } });
  fireEvent.change(within(root).getByLabelText("일"), { target: { value: d } });
}
const row = () => screen.getByTestId("violation-0");
const violationDate = (ymd: string) => fillDate(within(row()).getByTestId("fb-violation-date-0"), ymd);
const button = () => screen.getByRole("button", { name: "추징세액 계산" }) as HTMLButtonElement;
const inputError = () => screen.queryByTestId("fb-postmgmt-input-error")?.textContent ?? "";
const typeAmount = (label: string, value: string) =>
  fireEvent.change(screen.getByRole("textbox", { name: label }), { target: { value } });
const TOTAL = "상속개시일 현재 가업용자산 가액";
const DISPOSED = "이번에 처분한 자산의 가액";

describe("N-109·N-114 — 처분 가액", () => {
  it("위반일만 넣으면 버튼 비활성 + 문구, 가액을 넣으면 활성", () => {
    const { container } = open();
    violationDate("2026-06-01");
    expect(button().disabled).toBe(true);
    expect(inputError()).toContain("상속개시일 현재 가업용자산 가액을 입력하세요.");
    expect(container.textContent).toContain("상속개시일 현재 가액(상증령 §15⑩)");
    expect(container.textContent).toContain("양도가액이 아닙니다");
    typeAmount(TOTAL, "10000000000");
    expect(inputError()).toContain("처분한 자산의 상속개시일 현재 가액을 입력하세요.");
    typeAmount(DISPOSED, "3000000000");
    expect(button().disabled).toBe(false);
  });
});

describe("N-105 — 40% 미만 결과", () => {
  it("추징 없음 문구 + 처분 누계 30.00%, 기한 배너 없음", () => {
    open();
    violationDate("2026-06-01");
    typeAmount(TOTAL, "10000000000");
    typeAmount(DISPOSED, "3000000000");
    fireEvent.click(button());
    const result = screen.getByTestId("fb-postmgmt-result");
    expect(result.textContent).toContain("추징 없음 (정당한 사유 없는 처분 누계가 40% 미만, §18의2⑤1호)");
    expect(result.textContent).not.toContain("면제 (추징 없음");
    expect(screen.getByTestId("fb-postmgmt-disposal-summary").textContent).toContain("30.00%");
    expect(screen.getByTestId("fb-postmgmt-disposal-summary").textContent).not.toContain("÷");
    expect(screen.queryByTestId("fb-postmgmt-deadline-banner")).toBeNull();
  });
});

describe("N-108 — 2023.1.1. 전 부과 이력", () => {
  it("2023 이후 상속에는 질문이 없고, 이전 상속은 기본값 없이 묻는다", () => {
    open();
    expect(screen.queryByTestId("fb-postmgmt-pre2023-status")).toBeNull();
    cleanup();
    const { container } = open("2021-03-10", "2021-09-30");
    expect(radioValues(container, "pre2023-status")).toEqual(["none", "asset_disposal_only", "other"]);
    expect(checkedRadioValue(container, "pre2023-status")).toBeUndefined();
    violationDate("2022-05-01");
    typeAmount(TOTAL, "10000000000");
    typeAmount(DISPOSED, "5000000000");
    expect(inputError()).toContain("2023.1.1. 전 부과 이력을 선택하세요.");
    fireEvent.click(within(screen.getByTestId("fb-postmgmt-pre2023-status")).getByText("없음"));
    fireEvent.click(button());
    expect(screen.getByTestId("fb-postmgmt-confirm-needed").textContent).toContain("법률 제19195호 부칙 제7조②");
  });

  it("「처분 사유로만」이면 종전 부과 토글이 켜지고 가액이 필수", () => {
    open("2021-03-10", "2021-09-30");
    violationDate("2024-05-01");
    fireEvent.click(within(screen.getByTestId("fb-postmgmt-pre2023-status")).getByText("가업용 자산 처분 사유로만"));
    expect(within(screen.getByTestId("fb-postmgmt-prior-assessed")).getByRole("switch").getAttribute("aria-checked")).toBe("true");
    typeAmount(TOTAL, "10000000000");
    typeAmount(DISPOSED, "1000000000");
    expect(inputError()).toContain("종전에 부과받은 처분 자산의 가액을 입력하세요.");
    typeAmount("종전에 부과받은 처분 자산의 가액 합계", "3000000000");
    expect(button().disabled).toBe(false);
  });
});

describe("N-110 — 기회발전특구 칸", () => {
  const ofzTitle = "기회발전특구 특례 (§15㉕)";

  it("2024-02-28 상속은 ?ofz=1이어도 칸이 없고, 2024-02-29부터 보인다", () => {
    open("2024-02-28", "2024-08-31", "&ofz=1");
    expect(screen.queryByText(ofzTitle)).toBeNull();
    cleanup();
    open("2024-02-29", "2024-08-31", "&ofz=1");
    expect(screen.getByText(ofzTitle)).toBeTruthy();
    fireEvent.click(within(row()).getByText("가업 미종사"));
    fireEvent.click(within(row()).getByText("주된 업종 변경"));
    expect(screen.getByTestId("ofz-listed-industry-0")).toBeTruthy();
  });
});

describe("N-111 — 단서 확인 토글", () => {
  it("단서가 있는 사유만 토글이 뜨고, 사유를 바꾸면 꺼진다", () => {
    open();
    const select = () => screen.getByTestId("justifiable-reason-0");
    fireEvent.change(select(), { target: { value: "heir_death" } });
    expect(screen.queryByTestId("proviso-met-0")).toBeNull();
    fireEvent.change(select(), { target: { value: "expropriation" } });
    const toggle = () => within(screen.getByTestId("proviso-met-0")).getByRole("switch");
    expect(screen.getByTestId("proviso-met-0").textContent).toContain("대체 취득하여 가업에 계속 사용");
    fireEvent.click(toggle());
    expect(toggle().getAttribute("aria-checked")).toBe("true");
    fireEvent.change(select(), { target: { value: "reorganization" } });
    expect(toggle().getAttribute("aria-checked")).toBe("false");
    fireEvent.click(toggle());
    fireEvent.click(within(row()).getByText("지분 감소"));
    fireEvent.change(select(), { target: { value: "uniform_capital_decrease" } });
    expect(toggle().getAttribute("aria-checked")).toBe("false");
  });
});

describe("N-142 — 조세포탈·회계부정 유형", () => {
  it("행위일 칸 · 정당사유 없음 · 공제액 전액 추징", () => {
    open();
    fireEvent.click(within(row()).getByText("조세포탈·회계부정 형 확정"));
    expect(row().textContent).toContain("상속인에 대한 형 확정일");
    expect(screen.queryByTestId("justifiable-reason-0")).toBeNull();
    expect(screen.getByTestId("justifiable-reason-none-0").textContent).toContain("이 유형에는 정당한 사유 규정이 없습니다.");
    violationDate("2027-06-01");
    expect(button().disabled).toBe(true);
    expect(inputError()).toContain("조세포탈·회계부정 행위일을 입력하세요.");
    fillDate(screen.getByTestId("fb-act-date-0"), "2025-05-01");
    fireEvent.click(button());
    const text = screen.getByTestId("fb-postmgmt-result").textContent ?? "";
    expect(text).toContain("과세가액 산입액 10,000,000,000");
    expect(screen.getByTestId("fb-postmgmt-deadline-0").textContent).toBe("2027-12-31");
  });
});

describe("N-144 — 사망일 변경·날짜 앞뒤", () => {
  it("사망일을 바꾸면 prefill 기한이 지워지고 자동 기한이 보인다", () => {
    const { container } = open("2025-01-01", "2025-07-31");
    const death = () => screen.getByTestId("fb-death-date");
    expect(container.textContent).not.toContain("자동: ");
    fillDate(death(), "2024-03-10");
    expect(container.textContent).toContain("자동: 2024-09-30");
  });

  it("위반일이 상속개시일보다 앞서면 비활성 + 문구", () => {
    open("2024-03-10", "2024-09-30");
    fireEvent.click(within(row()).getByText("가업 미종사"));
    violationDate("2024-03-09");
    expect(button().disabled).toBe(true);
    expect(inputError()).toContain("위반일은 상속개시일보다 앞설 수 없습니다.");
  });
});
