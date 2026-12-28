/**
 * @vitest-environment jsdom
 *
 * RO2612 보조 계산기 결과 표시 — r2-aux-results-02·03·06·07·08·10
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
import { CrossResult } from "@/app/calc/cross-104-5/Cross1045Client";
import GiftResaleClient from "@/app/calc/gift-resale-101-2/GiftResaleClient";
import { ComprehensiveRecaptureCalculator } from "@/components/calc/comprehensive-recapture/ComprehensiveRecaptureCalculator";
import type { CrossCalcResponse } from "@/lib/calc/cross-104-5-api";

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

/** 영농 「처분」의 처분·전체 가액 — 같은 값이면 전부 처분. 다른 위반 사유에는 칸이 없다 */
function fillFullDisposal() {
  for (const label of ["처분한 영농상속재산 가액", "영농상속받은 재산 전체 가액"]) {
    const input = screen.queryByLabelText(label);
    if (input) typeInto(input, "3000000000");
  }
}

function renderFarming(violationDate: string, violationLabel?: string) {
  // ⑥2호(violationLabel)는 2023.1.1. 이후 상속개시·행위일이 있어야 추징된다
  const [deathDate, deadline] = violationLabel ? ["2024-01-10", "2024-07-31"] : ["2020-01-10", "2020-07-31"];
  mockParams = new URLSearchParams(
    `originalDeduction=1000000000&estateValue=1800000000&rawDeduction=1000000000&deductionLimit=1800000000&deathDate=${deathDate}&filingDeadline=${deadline}`,
  );
  render(<FarmingPostMgmtPage />);
  if (violationLabel) {
    fireEvent.click(screen.getByText(violationLabel));
    fillDate(screen.getByText("조세포탈·회계부정 행위일").parentElement as HTMLElement, "2024-05-01");
  }
  fillDate(screen.getByText("위반 발생일").parentElement as HTMLElement, violationDate);
  fillFullDisposal();
  fireEvent.click(screen.getByRole("button", { name: "추징세액 계산" }));
  return screen.getByText("사후관리 추징 결과").closest("section") as HTMLElement;
}

describe("영농 사후관리 결과 — r2-aux-results-03 트랙별 이자상당액 근거", () => {
  it("⑥2호 조세포탈 → 요약 라벨이 상증령 §16⑩, 이자율 안내도 §16⑩3호", () => {
    const section = renderFarming("2026-03-15", "조세포탈 형 확정");
    expect(section.textContent).toContain("이자상당액 (상증령 §16⑩)");
    expect(section.textContent).not.toContain("§16⑧");
    expect(document.body.textContent).toContain("상증령 §16⑩3호는");
  });

  it("④ 처분(5년 내) → 요약 라벨이 상증령 §16⑧", () => {
    mockParams = new URLSearchParams(
      "originalDeduction=1000000000&estateValue=1800000000&rawDeduction=1000000000&deductionLimit=1800000000&deathDate=2024-01-10&filingDeadline=2024-07-31",
    );
    render(<FarmingPostMgmtPage />);
    fillDate(screen.getByText("위반 발생일").parentElement as HTMLElement, "2026-03-15");
    fillFullDisposal();
    fireEvent.click(screen.getByRole("button", { name: "추징세액 계산" }));
    const section = screen.getByText("사후관리 추징 결과").closest("section") as HTMLElement;
    expect(section.textContent).toContain("이자상당액 (상증령 §16⑧)");
    expect(section.textContent).not.toContain("§16⑩");
  });

  // 당초 신고 내용 아래 산입 근거 안내도 트랙별 — ⑥2호 트랙에 ④ 전단을 고정으로 보이지 않는다 (RO2612 E2 리뷰)
  const baseHint = () => screen.getByTestId("postmgmt-recapture-basis").textContent ?? "";

  it("⑥2호 조세포탈 → 산입 근거 안내가 상증법 §18의3⑥2호 전단", () => {
    renderFarming("2026-03-15", "조세포탈 형 확정");
    expect(baseHint()).toContain("상증법 §18의3⑥2호 전단·상증법 §26 누진");
    expect(baseHint()).not.toContain("§18의3④");
  });

  it("④ 처분 → 산입 근거 안내가 상증법 §18의3④ 전단", () => {
    render(<FarmingPostMgmtPage />);
    expect(baseHint()).toContain("상증법 §18의3④ 전단·상증법 §26 누진");
    expect(baseHint()).not.toContain("⑥2호");
  });
});

describe("영농 사후관리 결과 — r2-aux-results-06 무추징이면 신고기한·적용 일수 없음", () => {
  it("5년 경과 → 「추징 대상 아님」이고 신고기한(§18의3⑦)·적용 일수가 없다", () => {
    const section = renderFarming("2026-03-15");
    expect(section.textContent).toContain("추징 대상 아님");
    expect(section.textContent).not.toContain("신고기한 (§18의3⑦)");
    expect(section.textContent).not.toContain("적용 일수");
  });

  it("추징 대상이면 신고기한·적용 일수가 그대로 나온다", () => {
    const section = renderFarming("2026-03-15", "조세포탈 형 확정");
    expect(section.textContent).toContain("신고기한 (§18의3⑦)");
    expect(section.textContent).toContain("적용 일수");
  });
});

const FB_PREFILL =
  "originalDeduction=10000000000&estateValue=30000000000&rawDeduction=10000000000&deductionLimit=30000000000&deathDate=2025-01-01&filingDeadline=2025-07-31";

describe("가업 사후관리 결과 — r2-aux-results-07 면제 열은 한국어 사유", () => {
  it("5년 경과 · 정당사유(수용) · 기회발전특구 → 내부 코드 대신 라벨", () => {
    mockParams = new URLSearchParams(`${FB_PREFILL}&ofz=1`);
    render(<FamilyBusinessPostMgmtPage />);
    // 1: 5년 경과
    fillDate(screen.getByTestId("violation-0"), "2031-06-01");
    // 2: 자산처분 + 수용(§15⑧1호가)
    fireEvent.click(screen.getByRole("button", { name: "+ 사건 추가" }));
    fillDate(screen.getByTestId("violation-1"), "2026-06-01");
    fireEvent.change(screen.getByTestId("justifiable-reason-1"), { target: { value: "expropriation" } });
    // 단서(대체 취득) 요건 확인
    fireEvent.click(within(screen.getByTestId("proviso-met-1")).getByRole("switch"));
    // 3: 가업 미종사(대표이사 미종사) + OFZ
    fireEvent.click(screen.getByRole("button", { name: "+ 사건 추가" }));
    fillDate(screen.getByTestId("violation-2"), "2026-07-01");
    fireEvent.click(within(screen.getByTestId("violation-2")).getByText("가업 미종사"));
    fireEvent.click(screen.getByRole("button", { name: "추징세액 계산" }));

    const text = screen.getByTestId("fb-postmgmt-result").textContent ?? "";
    expect(text).not.toMatch(/outside_five_year_period|expropriation|ofz_exemption/);
    expect(text).toContain("면제 (5년 사후관리기간 경과 · 상증법 §18의2⑤)");
    expect(text).toContain("면제 (정당한 사유 상증령 §15⑧ 1호가. 수용·협의매수·양도·시설개체·사업장이전 (대체취득))");
    expect(text).toContain("면제 (기회발전특구 특례 · 상증령 §15㉕)");
  });
});

describe("가업 사후관리 결과 — r2-aux-results-02 별지 제9호서식 이자상당액 칸 번호", () => {
  it("수정신고 데이터의 이자상당액은 현행 서식(2026.3.20. 개정) ㉖", () => {
    mockParams = new URLSearchParams(FB_PREFILL);
    render(<FamilyBusinessPostMgmtPage />);
    fillDate(screen.getByTestId("violation-0"), "2026-06-01");
    // 가업 미종사(§18의2⑤2호) — 처분비율 없이 공제액 전액 산입이라 추징이 생긴다
    fireEvent.click(within(screen.getByTestId("violation-0")).getByText("가업 미종사"));
    fireEvent.click(screen.getByRole("button", { name: "추징세액 계산" }));
    const text = screen.getByTestId("fb-postmgmt-result").textContent ?? "";
    expect(text).toContain("이자상당액 (별지9호 ㉖)");
    expect(text).not.toContain("별지9호 ㉕");
  });
});

const CROSS: CrossCalcResponse = {
  input: {
    totalTaxBase: 300_000_000,
    realEstateClause1TaxBase: 100_000_000,
    otherAssetClause1TaxBase: 50_000_000,
    clause8TaxBase: 0,
    clause9TaxBase: 0,
    otherClausesTax: 0,
  },
  clause1Tax: 10_000_000,
  clause2Tax: 12_000_000,
  applied: "clause2",
  calculatedTax: 12_000_000,
  merged1Tax: 31_000_000,
  separate1Tax: 30_000_000,
  merge89Applied: true,
  merged89Tax: 0,
  separate89Tax: 0,
  currentSum: 11_000_000,
  difference: 1_000_000,
} as unknown as CrossCalcResponse;

describe("§104⑤ 합산 결과 — r2-aux-results-08 「2호 내역」은 인쇄에 나온다", () => {
  it("닫힌 <details> 대신 hidden print:block 본문 + print:hidden 토글", () => {
    const { container } = render(<CrossResult result={CROSS} />);
    expect(container.querySelector("details")).toBeNull();
    const toggle = screen.getByRole("button", { name: /2호 내역/ });
    expect(toggle.getAttribute("aria-expanded")).toBe("false");
    const body = container.querySelector("[data-testid='cross-clause2-detail']") as HTMLElement;
    expect(body.className).toContain("hidden");
    expect(body.className).toContain("print:block");
    expect(body.textContent).toContain("31,000,000");
    fireEvent.click(toggle);
    expect(toggle.getAttribute("aria-expanded")).toBe("true");
    expect(body.className).not.toContain("hidden");
  });
});

describe("보조 계산기 조작 요소 — r2-aux-results-10 인쇄 제외", () => {
  const isPrintHidden = (el: Element | null) => {
    for (let n: Element | null = el; n; n = n.parentElement) if (n.classList.contains("print:hidden")) return true;
    return false;
  };

  it("§101② 판정: 홈으로·계산기 링크·이력에서 불러오기·판정하기가 print:hidden", () => {
    render(<GiftResaleClient />);
    expect(isPrintHidden(screen.getByText("홈으로"))).toBe(true);
    for (const link of screen.getAllByText("양도세 계산기로")) expect(isPrintHidden(link)).toBe(true);
    for (const b of screen.getAllByText("이력에서 불러오기")) expect(isPrintHidden(b)).toBe(true);
    expect(isPrintHidden(screen.getByTestId("gr-judge"))).toBe(true);
  });

  it("합산배제 추징: 홈으로·종부세 계산기 링크·연도 추가·행 삭제·추징세액 계산이 print:hidden", () => {
    render(<ComprehensiveRecaptureCalculator />);
    expect(isPrintHidden(screen.getByText("홈으로"))).toBe(true);
    expect(isPrintHidden(screen.getByText("종합부동산세 계산기로"))).toBe(true);
    expect(isPrintHidden(screen.getByTestId("rc-add-row"))).toBe(true);
    expect(isPrintHidden(screen.getByTestId("rc-calc"))).toBe(true);
    const remove = screen.queryByTestId("rc-remove-0");
    if (remove) expect(isPrintHidden(remove)).toBe(true);
  });
});
