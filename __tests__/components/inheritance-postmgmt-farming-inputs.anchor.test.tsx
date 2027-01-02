/**
 * @vitest-environment jsdom
 *
 * 영농 사후관리 화면 — §16⑥6호 가·나목 선택 · 이자율 빈칸 · 상속개시일 변경 시 신고기한 · 날짜 앞뒤,
 * 그리고 결과 화면의 가업 사후관리 안내 문구.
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
import { InheritancePostMgmtNotices } from "@/components/calc/results/inheritance/InheritancePostMgmtNotices";
import type { InheritanceTaxResult } from "@/lib/tax-engine/types/inheritance-gift.types";

afterEach(() => {
  cleanup();
  mockParams = new URLSearchParams();
});

const fieldOf = (label: string) => screen.getByText(label).parentElement as HTMLElement;

function fillDate(label: string, ymd: string) {
  const [y, m, d] = ymd.split("-");
  const root = fieldOf(label);
  fireEvent.change(within(root).getByLabelText("연도"), { target: { value: y } });
  fireEvent.change(within(root).getByLabelText("월"), { target: { value: m } });
  fireEvent.change(within(root).getByLabelText("일"), { target: { value: d } });
}

function readDate(label: string) {
  const root = fieldOf(label);
  const v = (name: string) => (within(root).getByLabelText(name) as HTMLInputElement).value;
  return `${v("연도")}-${v("월").padStart(2, "0")}-${v("일").padStart(2, "0")}`;
}

const calcButton = () => screen.getByRole("button", { name: "추징세액 계산" }) as HTMLButtonElement;
const type = (label: string, value: string) =>
  fireEvent.change(screen.getByLabelText(label), { target: { value } });

const DEADLINE = "상속세 신고기한 (§67)";

/** 상속개시 2024-03-10 · 공제 15억 · 당초 과세표준 10억 · 위반 2026-06-01 · 전부 처분 */
function open() {
  mockParams = new URLSearchParams(
    "originalDeduction=1500000000&estateValue=2500000000&rawDeduction=1500000000&deductionLimit=2500000000&deathDate=2024-03-10&filingDeadline=2024-09-30",
  );
  render(<FarmingPostMgmtPage />);
  fillDate("위반 발생일", "2026-06-01");
  type("처분한 영농상속재산 가액", "3000000000");
  type("영농상속받은 재산 전체 가액", "3000000000");
}

const chooseStockReason = () => {
  fireEvent.click(screen.getByText("법인주식 처분"));
  fireEvent.click(screen.getByTestId("fp-maintains-major-shareholder").querySelector('[role="switch"]')!);
};

const provisoSwitch = () => screen.getByTestId("fp-stock-ground-proviso").querySelector('[role="switch"]') as HTMLElement;

describe("§16⑥6호 가·나목", () => {
  it("고르기 전에는 계산하지 않고, 「해당하지 않음」은 추징, 물납은 면제", () => {
    open();
    chooseStockReason();
    expect(calcButton().disabled).toBe(true);
    expect(screen.getByTestId("fp-stock-ground-required").textContent).toContain(
      "가목·나목 중 어느 경우인지 선택하세요.",
    );

    fireEvent.click(screen.getByText("가·나목에 해당하지 않음 (일반 매각 등)"));
    expect(calcButton().disabled).toBe(false);
    fireEvent.click(calcButton());
    expect(screen.getByText("§16⑥6호 가·나목에 해당하지 않아 추징")).toBeTruthy();

    fireEvent.click(screen.getByText("가목. 상속받은 주식의 물납"));
    fireEvent.click(calcButton());
    expect(screen.getByText("✓ 추징 면제 (정당사유 인정)")).toBeTruthy();
  });

  it("무상 균등 감자는 요건 확인을 켜야 면제 — 사유를 바꾸면 확인이 해제된다", () => {
    open();
    chooseStockReason();
    fireEvent.click(screen.getByText("나목. 무상 균등 감자"));
    fireEvent.click(calcButton());
    expect(screen.queryByText("✓ 추징 면제 (정당사유 인정)")).toBeNull();
    fireEvent.click(provisoSwitch());
    fireEvent.click(calcButton());
    expect(screen.getByText("✓ 추징 면제 (정당사유 인정)")).toBeTruthy();

    fireEvent.click(screen.getByText("나목. 상속인 사망 (지위 승계)"));
    expect(provisoSwitch().getAttribute("aria-checked")).toBe("false");
  });

  it("영농 종사 중단에는 「법인주식 처분」이 없고, 전환하면 선택값을 비운다", () => {
    open();
    chooseStockReason();
    fireEvent.click(screen.getByText("가목. 상속받은 주식의 물납"));
    fireEvent.click(screen.getByText("영농 종사 중단"));
    expect(screen.queryByText("법인주식 처분")).toBeNull();
    expect(screen.queryByText("가목. 상속받은 주식의 물납")).toBeNull();
    fireEvent.click(calcButton());
    expect(screen.queryByText("✓ 추징 면제 (정당사유 인정)")).toBeNull();

    fireEvent.click(screen.getByText("영농상속재산 처분"));
    fireEvent.click(screen.getByText("법인주식 처분"));
    expect(screen.getByTestId("fp-stock-ground-required")).toBeTruthy();
    expect(
      screen.getByTestId("fp-maintains-major-shareholder").querySelector('[role="switch"]')!.getAttribute("aria-checked"),
    ).toBe("false");
  });
});

describe("이자율 빈칸", () => {
  it("비우면 계산하지 않고 안내, 0.031이면 계산", () => {
    open();
    const rate = screen.getByTestId("fp-interest-rate") as HTMLInputElement;
    expect(calcButton().disabled).toBe(false);
    fireEvent.change(rate, { target: { value: "" } });
    expect(calcButton().disabled).toBe(true);
    expect(screen.getByText("이자율을 입력하세요.")).toBeTruthy();
    fireEvent.change(rate, { target: { value: "0.031" } });
    expect(calcButton().disabled).toBe(false);
    expect(screen.queryByText("이자율을 입력하세요.")).toBeNull();
  });
});

describe("상속개시일 변경·날짜 앞뒤", () => {
  it("상속개시일을 바꾸면 신고기한 칸도 다시 계산한다", () => {
    mockParams = new URLSearchParams("originalDeduction=1500000000&deathDate=2025-01-01&filingDeadline=2025-07-31");
    render(<FarmingPostMgmtPage />);
    expect(readDate(DEADLINE)).toBe("2025-07-31");
    fillDate("상속개시일", "2024-03-10");
    expect(readDate(DEADLINE)).toBe("2024-09-30");
  });

  it("처음 입력한 상속개시일은 채워져 온 신고기한을 바꾸지 않는다", () => {
    mockParams = new URLSearchParams("originalDeduction=1500000000&filingDeadline=2025-07-31");
    render(<FarmingPostMgmtPage />);
    fillDate("상속개시일", "2024-03-10");
    expect(readDate(DEADLINE)).toBe("2025-07-31");
  });

  it("위반일이 상속개시일보다 앞서면 계산하지 않는다", () => {
    open();
    fillDate("위반 발생일", "2024-03-09");
    expect(screen.getByTestId("fp-date-error").textContent).toContain("위반일은 상속개시일보다 앞설 수 없습니다.");
    expect(calcButton().disabled).toBe(true);
  });
});

describe("결과 화면 — 가업 사후관리 안내", () => {
  const notice = (deathDate: string) => {
    render(
      <InheritancePostMgmtNotices
        result={
          {
            deductionDetail: { spouseDeduction: 0, farmingDeduction: 0 },
            familyBusinessPostMgmtMeta: { appliedDeduction: 1, deathDate, filingDeadline: "2024-09-30" },
          } as unknown as InheritanceTaxResult
        }
      />,
    );
    return screen.getByText(/가업상속공제 사후관리 안내/).parentElement!.textContent ?? "";
  };

  it("과세가액에 산입해 다시 계산한다고 안내한다", () => {
    const text = notice("2024-03-10");
    expect(text).toContain("과세가액에 산입해 상속세를 다시 계산");
    expect(text).toContain("정당한 사유 없이");
    expect(text).toContain("조세포탈·회계부정 행위");
    expect(text).not.toContain("공제받은 금액이 추징");
  });

  it("2020.1.1. 전 상속에는 조세포탈·회계부정 문장을 넣지 않는다", () => {
    expect(notice("2019-12-31")).not.toContain("조세포탈");
  });
});

describe("영농 일부 임대·미사용 안내", () => {
  it("처분·종사 중단에서만 보이고, 조세포탈을 고르면 사라진다", () => {
    render(<FarmingPostMgmtPage />);
    expect(screen.getByTestId("fp-partial-use-notice").textContent).toContain("재삼46014-1766");
    fireEvent.click(screen.getByText("영농 종사 중단"));
    expect(screen.getByTestId("fp-partial-use-notice")).toBeTruthy();
    fireEvent.click(screen.getByText("조세포탈 형 확정"));
    expect(screen.queryByTestId("fp-partial-use-notice")).toBeNull();
  });

  it("2016.3.21. 전 상속에는 「다르게 읽을 여지」 문장이 없다", () => {
    mockParams = new URLSearchParams("deathDate=2016-02-01");
    render(<FarmingPostMgmtPage />);
    expect(screen.getByTestId("fp-partial-use-notice").textContent).not.toContain("읽을 여지");
  });
});

describe("§16⑥7호 — 재산 처분", () => {
  it.each(["2016-02-01", "2024-03-10"])("상속개시일 %s — 처분이면 미적용 문구와 처분 가액 칸, 종사 중단이면 없음", (deathDate) => {
    mockParams = new URLSearchParams(`deathDate=${deathDate}`);
    render(<FarmingPostMgmtPage />);
    fireEvent.click(screen.getByText("기타 유사 사유"));
    const barred = () => screen.queryByText(/재산 처분에는 적용되지 않습니다\(/) !== null;
    expect(barred()).toBe(true);
    expect(screen.queryByText("처분한 영농상속재산 가액")).not.toBeNull();
    fireEvent.click(screen.getByText("영농 종사 중단"));
    expect(barred()).toBe(false);
  });
});
