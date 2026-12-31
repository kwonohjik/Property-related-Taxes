/**
 * @vitest-environment jsdom
 *
 * 2027.7.1. 이후 상속의 가업상속공제·가업 사후관리 차단 — 화면 (사용자 결정 2026-12-26)
 */
import React from "react";
import { act, cleanup, fireEvent, render, screen, within } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";

let mockParams = new URLSearchParams();
vi.mock("next/dynamic", () => ({ default: () => () => null }));
vi.mock("next/navigation", () => ({
  useRouter: () => ({ push: () => {}, replace: () => {}, back: () => {} }),
  usePathname: () => "/",
  useSearchParams: () => mockParams,
}));
vi.mock("@/lib/storage/use-auto-save-calculation", async (original) => ({
  ...(await original<object>()),
  useAutoSaveCalculation: () => ({ savedId: null, status: "idle" }),
}));
vi.mock("@/components/calc/inheritance-tax-save-handler", async (original) => ({
  ...(await original<object>()),
  useRecordCount: () => 0,
}));
vi.mock("@/lib/api/rate-limit", () => ({
  checkRateLimit: () => ({ allowed: true }),
  getClientIp: () => "127.0.0.1",
  shouldBypassRateLimit: () => true,
}));
vi.mock("@/components/calc/results/InheritanceTaxResultView", () => ({ InheritanceTaxResultView: () => null }));

import FamilyBusinessPostMgmtPage from "@/app/calc/family-business-postmgmt/page";
import { InheritanceTaxForm } from "@/components/calc/InheritanceTaxForm";
import { INITIAL_FORM, type FormState } from "@/components/calc/inheritance/shared";
import { FAMILY_BUSINESS_AMENDED_MESSAGE } from "@/lib/calc/inheritance-required-inputs";
import { FAMILY_BUSINESS_AMENDED_POSTMGMT_MESSAGE } from "@/lib/calc/inheritance-required-inputs";
import { FAMILY_BUSINESS_AMENDED_UNFILLED_MESSAGE } from "@/lib/calc/inheritance-required-inputs";
import { INH } from "@/lib/tax-engine/legal-codes/inheritance-gift";
import { STOCK_FAMILY_BUSINESS } from "@/lib/tax-engine/legal-codes/stock-family-business";
import type { EstateItem, Heir } from "@/lib/tax-engine/types/inheritance-gift.types";
import { runInheritanceForm } from "./calc/_inheritance-form-harness";

afterEach(() => {
  cleanup();
  sessionStorage.clear();
  vi.unstubAllGlobals();
  mockParams = new URLSearchParams();
});

const child: Heir = { id: "갑", relation: "child", name: "갑", birthDate: "1980-01-01", gender: "male" };
const cash = { id: "현금", category: "cash", name: "현금", marketValue: 4_000_000_000 } as EstateItem;
const filled = (deathDate: string, active: boolean): Partial<FormState> => ({
  deathDate,
  heirs: [child],
  estateItems: [cash],
  familyBusinessValue: "1000000000",
  familyBusinessYears: "25",
  familyBusinessDirectAmount: "1000000000",
  deductionChecklistOverrides: { familyBusiness: active },
});

async function openStep4(over: Partial<FormState>) {
  Element.prototype.scrollIntoView ??= () => {};
  sessionStorage.setItem("inheritanceTaxResumeInput", JSON.stringify({ ...INITIAL_FORM, ...over }));
  const { container } = render(<InheritanceTaxForm />);
  await act(async () => {});
  await act(async () => {
    fireEvent.click(container.querySelector('[data-testid="step-circle-4"]')!.closest("button")!);
  });
  return container;
}

describe("상속세 4단계", () => {
  it("2027-07-01 · 칩 켜짐 — 고지만 보이고 금액 칸은 없다. 「계산하기」도 같은 문구로 막힌다", async () => {
    const container = await openStep4(filled("2027-07-01", true));
    expect(screen.getByTestId("family-business-amended-block").textContent).toContain(FAMILY_BUSINESS_AMENDED_MESSAGE);
    expect(container.textContent).not.toContain("가업상속재산가액 (직접 입력)");
    expect(container.textContent).not.toContain("가업상속공제 직접 입력액 (원)");
    const button = [...container.querySelectorAll("button")].find((b) => b.textContent?.trim() === "계산하기")!;
    await act(async () => {
      fireEvent.click(button);
    });
    expect(screen.getByTestId("inheritance-step-error").textContent).toContain(FAMILY_BUSINESS_AMENDED_MESSAGE);
  });

  it("2027-06-30 · 칩 켜짐 — 고지 없이 금액 칸이 보인다", async () => {
    const container = await openStep4(filled("2027-06-30", true));
    expect(screen.queryByTestId("family-business-amended-block")).toBeNull();
    expect(container.textContent).toContain("가업상속재산가액 (직접 입력)");
    expect(container.textContent).toContain("가업상속공제 직접 입력액 (원)");
  });

  it("2027-07-01 · 칩 켜짐 · 금액·요건 입력 없음(연수만) — 막는다고 하지 않고, 실제로 계산된다", async () => {
    const r = await runInheritanceForm({
      deathDate: "2027-07-01",
      heirs: [child],
      estateItems: [cash],
      familyBusinessYears: "25",
      deductionChecklistOverrides: { familyBusiness: true },
    });
    expect(r.step4).toContain(FAMILY_BUSINESS_AMENDED_UNFILLED_MESSAGE);
    expect(r.step4).not.toContain(FAMILY_BUSINESS_AMENDED_MESSAGE);
    expect(r.step4).not.toContain("선택을 끄면");
    expect(r.result.deductionDetail.familyBusinessDeduction).toBe(0);
  });

  it("2027-07-01 · 칩 꺼짐 — 요청 본문에 가업 입력이 없고 계산된다", async () => {
    const r = await runInheritanceForm(filled("2027-07-01", false));
    const sent = r.sent.deductionInput;
    expect(sent.familyBusinessValue).toBeUndefined();
    expect(sent.familyBusinessYears).toBeUndefined();
    expect(sent.familyBusinessDirectAmount).toBeUndefined();
    expect(sent.familyBusiness).toBeUndefined();
    expect(r.result.deductionDetail.familyBusinessDeduction).toBe(0);
  });
});

describe("가업 사후관리 계산기", () => {
  function open(deathDate: string) {
    mockParams = new URLSearchParams(
      `originalDeduction=10000000000&estateValue=30000000000&rawDeduction=10000000000&deductionLimit=30000000000&deathDate=${deathDate}&filingDeadline=2027-12-31`,
    );
    render(<FamilyBusinessPostMgmtPage />);
    const row = screen.getByTestId("violation-0");
    fireEvent.change(within(row).getByLabelText("연도"), { target: { value: "2028" } });
    fireEvent.change(within(row).getByLabelText("월"), { target: { value: "03" } });
    fireEvent.change(within(row).getByLabelText("일"), { target: { value: "15" } });
    // 자산 처분은 가액을 넣어야 계산된다 — 이 테스트는 시기 차단만 보므로 가액이 필요 없는 유형을 고른다
    fireEvent.click(within(row).getByText("가업 미종사"));
    return screen.getByRole("button", { name: "추징세액 계산" }) as HTMLButtonElement;
  }

  it("2027-06-30 — 계산 버튼 활성 · 차단 고지 없음", () => {
    expect(open("2027-06-30").disabled).toBe(false);
    expect(screen.queryByTestId("postmgmt-family-business-amended-block")).toBeNull();
  });

  it("2027-07-01 — 계산 버튼 비활성 + 고지", () => {
    expect(open("2027-07-01").disabled).toBe(true);
    expect(screen.getByTestId("postmgmt-family-business-amended-block").textContent).toContain(
      FAMILY_BUSINESS_AMENDED_POSTMGMT_MESSAGE,
    );
  });

  it("§18의2⑩ 2027.1.1. 개정은 막지 않고 「확인 필요」 한계만 적는다", () => {
    expect(open("2026-06-01").disabled).toBe(false);
    const note = screen.getByTestId("postmgmt-cgt-credit-2027-notice").textContent ?? "";
    expect(note).toContain("확인 필요");
    expect(note).toContain("2027.1.1.");
    // 조문 표기는 legal-codes 상수(검증 매니페스트 대조 대상)
    expect(note).toContain(INH.FAMILY_BUSINESS_CGT_INCOME_TAX_17_5_2);
    expect(note).toContain(STOCK_FAMILY_BUSINESS.IMPUTED_ACQUISITION_PRICE);
  });
});
