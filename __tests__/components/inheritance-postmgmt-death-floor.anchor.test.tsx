/**
 * @vitest-environment jsdom
 *
 * 상속 사후관리 계산기 2곳(가업·영농)도 상속개시일 2016.1.1. 전이면 계산하지 않는다 (사용자 결정 2026-12-26).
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
import { PRE_2016_POSTMGMT_MESSAGE } from "@/lib/calc/inheritance-required-inputs";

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

const calcButton = () => screen.getByRole("button", { name: "추징세액 계산" }) as HTMLButtonElement;

const PAGES: [string, React.ComponentType, () => HTMLElement, string][] = [
  [
    "가업 사후관리",
    FamilyBusinessPostMgmtPage,
    () => screen.getByTestId("violation-0"),
    "originalDeduction=10000000000&estateValue=30000000000&rawDeduction=10000000000&deductionLimit=30000000000",
  ],
  [
    "영농 사후관리",
    FarmingPostMgmtPage,
    () => screen.getByText("위반 발생일").parentElement as HTMLElement,
    "originalDeduction=1000000000&estateValue=1800000000&rawDeduction=1000000000&deductionLimit=1800000000",
  ],
];

/** 「처분」의 처분·전체 가액 — 같은 값이면 전부 처분(산입액 = 공제액). 가업은 2023.1.1. 전 상속이면 부과 이력도 고른다 */
function fillFullDisposal() {
  for (const label of [
    "처분한 영농상속재산 가액",
    "영농상속받은 재산 전체 가액",
    "이번에 처분한 자산의 가액",
    "상속개시일 현재 가업용자산 가액",
  ]) {
    const input = screen.queryByRole("textbox", { name: label });
    if (input) fireEvent.change(input, { target: { value: "3000000000" } });
  }
  const pre2023 = screen.queryByTestId("fb-postmgmt-pre2023-status");
  if (pre2023) fireEvent.click(within(pre2023).getByText("없음"));
}

describe.each(PAGES)("%s — 상속개시일 하한", (_name, Page, violationRoot, amounts) => {
  const open = (deathDate: string) => {
    mockParams = new URLSearchParams(`${amounts}&deathDate=${deathDate}&filingDeadline=2016-07-31`);
    render(<Page />);
    fillDate(violationRoot(), "2017-03-15");
    fillFullDisposal();
  };

  it("2015-12-31 — 계산 버튼 비활성 + 고지", () => {
    open("2015-12-31");
    expect(calcButton().disabled).toBe(true);
    expect(screen.getByTestId("postmgmt-death-date-block").textContent).toContain(PRE_2016_POSTMGMT_MESSAGE);
  });

  it("2016-01-01 — 계산 버튼 활성 · 고지 없음", () => {
    open("2016-01-01");
    expect(calcButton().disabled).toBe(false);
    expect(screen.queryByTestId("postmgmt-death-date-block")).toBeNull();
  });
});
