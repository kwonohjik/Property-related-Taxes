/**
 * @vitest-environment jsdom
 *
 * 가업 사후관리 — 지분 감소의 물납 제외 (법 §18의2⑤3호 단서).
 * 「상속받은 주식등을 §73에 따라 물납하여 지분이 감소한 경우는 제외하되, 이 경우에도 상속인은
 * §22②의 최대주주·최대출자자에 해당하여야 한다」 — 요건을 확인하지 않으면 추징한다.
 * 같은 단서: 2016.1.1. 시행 구 §18⑤1호다목부터 현행까지.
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

afterEach(() => {
  cleanup();
  mockParams = new URLSearchParams();
});

function open(deathDate = "2024-03-10", filingDeadline = "2024-09-30") {
  mockParams = new URLSearchParams(
    `originalDeduction=10000000000&estateValue=15500000000&rawDeduction=10500000000&deductionLimit=15500000000&deathDate=${deathDate}&filingDeadline=${filingDeadline}`,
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
const pickType = (label: string) => fireEvent.click(within(row()).getByText(label));
const select = () => screen.getByTestId("justifiable-reason-0") as HTMLSelectElement;
const optionValues = () => [...select().options].map((o) => o.value);
const pick = (value: string) => fireEvent.change(select(), { target: { value } });
const toggle = () => within(screen.getByTestId("proviso-met-0")).getByRole("switch");
const calc = () => fireEvent.click(screen.getByRole("button", { name: "추징세액 계산" }));
const net = () => screen.getByTestId("fb-postmgmt-net").textContent;
const resultText = () => screen.getByTestId("fb-postmgmt-result").textContent ?? "";

describe("물납 선택 칸 — 지분 감소에서만", () => {
  it("지분 감소에만 있고 자산 처분·가업 미종사에는 없다", () => {
    open();
    expect(optionValues()).not.toContain("payment_in_kind");
    pickType("가업 미종사");
    expect(optionValues()).not.toContain("payment_in_kind");
    pickType("지분 감소");
    expect(optionValues()).toContain("payment_in_kind");
    expect(screen.getByTestId("violation-0").textContent).toContain("§18의2⑤3호 단서");
  });

  it("다른 유형으로 바꾸면 비워지고, 돌아와도 되살아나지 않는다", () => {
    open();
    pickType("지분 감소");
    pick("payment_in_kind");
    fireEvent.click(toggle());
    pickType("가업 미종사");
    expect(select().value).toBe("");
    pickType("지분 감소");
    expect(select().value).toBe("");
    expect(screen.queryByTestId("proviso-met-0")).toBeNull();
  });
});

describe("물납 — 최대주주 요건 확인", () => {
  it("확인하지 않으면 추징 유지, 확인하면 0원이고 법 조문으로 표기한다", () => {
    open();
    violationDate("2026-06-01");
    pickType("지분 감소");
    pick("payment_in_kind");
    const proviso = screen.getByTestId("proviso-met-0").textContent ?? "";
    expect(proviso).toContain("§73");
    expect(proviso).toContain("최대주주 또는 최대출자자");

    calc();
    expect(net()).toBe("5,000,000,000");
    expect(resultText()).toContain("258,616,438");
    expect(resultText()).toContain("상증법 §18의2⑤3호 단서 요건 미확인 — 추징");
    expect(resultText()).not.toContain("면제 (");

    fireEvent.click(toggle());
    calc();
    expect(net()).toBe("0");
    expect(resultText()).toContain("면제 (상증법 §18의2⑤3호 단서 · 상속받은 주식등 물납)");
    expect(resultText()).not.toContain("§15⑧");
    expect(resultText()).not.toContain("payment_in_kind");
  });

  it("2016~2022 상속에도 같은 단서가 적용된다", () => {
    open("2018-03-10", "2018-09-30");
    violationDate("2022-06-01");
    pickType("지분 감소");
    pick("payment_in_kind");
    fireEvent.click(toggle());
    fireEvent.click(within(screen.getByTestId("fb-postmgmt-pre2023-status")).getByText("없음"));
    calc();
    expect(net()).toBe("0");
    expect(resultText()).toContain("면제 (상증법 §18의2⑤3호 단서");
  });
});
