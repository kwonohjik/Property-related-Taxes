/**
 * @vitest-environment jsdom
 *
 * 13번(사용자 결정 2026-12-26) 화면 — 영농 사후관리 계산기의 행위일 칸과 본 계산 조세포탈 토글 문구.
 */
import React from "react";
import { describe, it, expect, afterEach, vi } from "vitest";
import { render, cleanup, screen, fireEvent, within } from "@testing-library/react";

let mockParams = new URLSearchParams();
vi.mock("next/navigation", () => ({
  useRouter: () => ({ push: vi.fn() }),
  useSearchParams: () => mockParams,
}));
vi.mock("@/components/ui/law-article-modal", () => ({
  LawArticleModal: ({ legalBasis, label }: { legalBasis: string; label?: string }) => (
    <span data-law={legalBasis}>{label ?? legalBasis}</span>
  ),
}));

import FarmingPostMgmtPage from "@/app/calc/inheritance-postmgmt/page";
import { FarmingEligibilitySection } from "@/components/calc/inheritance/FarmingEligibilitySection";
import { FamilyBusinessEligibilitySection } from "@/components/calc/inheritance/FamilyBusinessEligibilitySection";
import { InheritancePostMgmtNotices } from "@/components/calc/results/inheritance/InheritancePostMgmtNotices";
import type { InheritanceTaxResult } from "@/lib/tax-engine/types/inheritance-gift.types";

afterEach(() => {
  cleanup();
  mockParams = new URLSearchParams();
});

const ACT_LABEL = "조세포탈·회계부정 행위일";

function fillDate(labelText: string, ymd: string) {
  const root = screen.getByText(labelText, { selector: "label" }).parentElement as HTMLElement; // 산식 상세에도 같은 말이 있다
  const [y, m, d] = ymd.split("-");
  fireEvent.change(within(root).getByLabelText("연도"), { target: { value: y } });
  fireEvent.change(within(root).getByLabelText("월"), { target: { value: m } });
  fireEvent.change(within(root).getByLabelText("일"), { target: { value: d } });
}

const calcButton = () => screen.getByRole("button", { name: "추징세액 계산" }) as HTMLButtonElement;

function renderPage(deathDate = "2024-01-10") {
  mockParams = new URLSearchParams(
    `originalDeduction=1000000000&estateValue=1800000000&rawDeduction=1000000000&deductionLimit=1800000000&deathDate=${deathDate}&filingDeadline=2024-07-31`,
  );
  render(<FarmingPostMgmtPage />);
}

const resultText = () => (screen.getByText("사후관리 추징 결과").closest("section") as HTMLElement).textContent ?? "";

/** 영농 「처분」의 처분·전체 가액 — 같은 값이면 전부 처분(산입액 = 공제액). 가업 화면에는 칸이 없다 */
function fillFullDisposal() {
  for (const label of ["처분한 영농상속재산 가액", "영농상속받은 재산 전체 가액"]) {
    const input = screen.queryByLabelText(label);
    if (input) fireEvent.change(input, { target: { value: "3000000000" } });
  }
}

describe("[FA13] 영농 사후관리 계산기 — 행위일 칸", () => {
  it.each(["조세포탈 형 확정", "회계부정 형 확정"])("%s → 칸이 나오고 비우면 계산 버튼 비활성", (label) => {
    renderPage();
    fireEvent.click(screen.getByText(label));
    fillDate("위반 발생일", "2026-03-15");
    expect(screen.getByText(ACT_LABEL)).toBeTruthy();
    expect(calcButton().disabled).toBe(true);
    fillDate(ACT_LABEL, "2024-05-01");
    expect(calcButton().disabled).toBe(false);
    fireEvent.click(calcButton());
    expect(resultText()).toContain("399,106,191");
  });

  it("처분을 고르면 칸이 없고 행위일 없이 계산된다", () => {
    renderPage();
    fillDate("위반 발생일", "2026-03-15");
    expect(screen.queryByText(ACT_LABEL)).toBeNull();
    fillFullDisposal();
    expect(calcButton().disabled).toBe(false);
  });

  it.each([
    ["2024-01-10", "2029-01-11", "행위일이 대상 기간 밖"],
    ["2024-01-10", "2022-12-31", "2023.1.1. 전 행위"],
    ["2021-03-01", "2024-05-01", "2023.1.1. 전 상속개시분"],
  ])("상속개시 %s · 행위 %s → %s (5년 경과·정당사유 문구 아님)", (deathDate, actDate, reason) => {
    renderPage(deathDate);
    fireEvent.click(screen.getByText("조세포탈 형 확정"));
    fillDate("위반 발생일", "2030-03-15");
    fillDate(ACT_LABEL, actDate);
    fireEvent.click(calcButton());
    expect(resultText()).toContain(`추징 대상 아님 (${reason})`);
    expect(resultText()).not.toContain("5년 사후관리기간 경과");
    expect(resultText()).not.toContain("정당사유");
  });

  it("대상 기간 밖 문구는 법문 표현(제18조의3에서도 같다)을 쓴다", () => {
    renderPage();
    fireEvent.click(screen.getByText("조세포탈 형 확정"));
    fillDate("위반 발생일", "2030-03-15");
    fillDate(ACT_LABEL, "2029-01-11");
    fireEvent.click(calcButton());
    expect(resultText()).toContain("괄호 — 제18조의3에서도 같다");
    expect(resultText()).not.toContain("준용");
  });

  it("행위일을 바꾸면 이전 결과를 지운다", () => {
    renderPage();
    fireEvent.click(screen.getByText("조세포탈 형 확정"));
    fillDate("위반 발생일", "2026-03-15");
    fillDate(ACT_LABEL, "2024-05-01");
    fireEvent.click(calcButton());
    fillDate(ACT_LABEL, "2024-06-01");
    expect(screen.queryByText("사후관리 추징 결과")).toBeNull();
  });

  it("「5년 무관」 표현이 없다", () => {
    renderPage();
    expect(document.body.textContent).not.toContain("5년 무관");
  });
});

/** 제목이 있는 토글 카드 */
const card = (title: string) => screen.getByText(title).closest('[data-slot="toggle-card"]') as HTMLElement;

describe("[FA13] 본 계산 토글 문구 — 행위 기간과 부칙 시작일", () => {
  it("영농", () => {
    render(
      <FarmingEligibilitySection
        farming={{ type: "personal" } as never}
        estateItems={[]}
        heirs={[]}
        deathDate="2026-06-01"
        onChange={vi.fn()}
      />,
    );
    const el = card("조세포탈·회계부정 형 확정 (§18의3⑥)");
    expect(el.textContent).toContain("상속개시일 전 10년 이내 또는 상속개시일부터 5년 이내");
    expect(el.textContent).toContain("2023.1.1. 이후 상속개시분의 2023.1.1. 이후 행위");
    const laws = Array.from(el.querySelectorAll("[data-law]"), (n) => n.getAttribute("data-law")!);
    expect(laws.filter((l) => l.includes("§8②"))).toEqual([]);
  });

  it("가업", () => {
    render(
      <FamilyBusinessEligibilitySection
        familyBusiness={{ enterpriseType: "individual" } as never}
        onChange={vi.fn()}
        deathDate="2026-06-01"
        heirs={[]}
      />,
    );
    const el = card("조세포탈·회계부정 형 확정 (§18의2⑧1호) — 공제 배제");
    expect(el.textContent).toContain("상속개시일 전 10년 이내 또는 상속개시일부터 5년 이내");
    expect(el.textContent).toContain("2020.1.1. 이후 상속개시분의 2020.1.1. 이후 행위");
  });
});

describe("[FA13] 결과 화면 영농 사후관리 안내", () => {
  it("행위 요건을 적고 「5년 무관」을 쓰지 않는다", () => {
    const result = {
      deductionDetail: { farmingDeduction: 1_000_000_000, spouseDeduction: 0 },
    } as unknown as InheritanceTaxResult;
    render(<InheritancePostMgmtNotices result={result} />);
    expect(document.body.textContent).toContain("상속개시일 전 10년 이내 또는 상속개시일부터 5년 이내");
    expect(document.body.textContent).toContain("2023.1.1. 이후");
    expect(document.body.textContent).not.toContain("5년 무관");
  });
});
