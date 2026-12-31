/**
 * @vitest-environment jsdom
 *
 * 가업상속공제 직접 입력 — 경영 연수 칸·결과 카드 한도 표시·연부연납 한도 (사용자 결정 2026-12-26)
 */
import React from "react";
import { act, cleanup, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";

vi.mock("next/dynamic", () => ({ default: () => () => null }));
vi.mock("next/navigation", () => ({
  useRouter: () => ({ push: () => {}, replace: () => {}, back: () => {} }),
  usePathname: () => "/",
  useSearchParams: () => new URLSearchParams(),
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

import { InheritanceTaxForm } from "@/components/calc/InheritanceTaxForm";
import { INITIAL_FORM, type FormState } from "@/components/calc/inheritance/shared";
import { FamilyBusinessDetailCard } from "@/components/calc/results/deduction-breakdown/FamilyBusinessDetailCard";
import { calcFamilyBusinessDeductionDirect } from "@/lib/tax-engine/deductions/family-business";
import { installmentFbNeedsValue } from "@/lib/calc/inheritance-installment-family-business";
import type {
  EstateItem,
  FamilyBusinessInheritanceInput,
  Heir,
} from "@/lib/tax-engine/types/inheritance-gift.types";
import { runInheritanceForm } from "./calc/_inheritance-form-harness";
import { FB_ADDITIONAL_MET } from "@/__tests__/_helpers/fb-additional-met";

afterEach(() => {
  cleanup();
  sessionStorage.clear();
  vi.unstubAllGlobals();
});

const child: Heir = { id: "갑", relation: "child", name: "갑", birthDate: "1990-01-01", gender: "male" };
const cash = { id: "현금", category: "cash", name: "현금", marketValue: 100_000_000_000 } as EstateItem;
const FB: FamilyBusinessInheritanceInput = {
  businessType: "individual", operatingYears: 12, enterpriseSize: "sme", totalAssets: 100_000_000_000,
  isEligibleIndustry: true, decedentCEORequirementMet: true, heirIsAdult: true, heirTwoYearEngagement: true,
  heirOfficerByFilingDeadline: true, heirCEOWithinTwoYears: true, unrelatedAssetsAcknowledged: true,
  postManagementAcknowledged: true,
};
const base = (over: Partial<FormState>): Partial<FormState> => ({
  deathDate: "2026-06-01",
  heirs: [child],
  estateItems: [cash],
  deductionChecklistOverrides: { familyBusiness: true },
  ...over,
});

async function openStep4(over: Partial<FormState>) {
  Element.prototype.scrollIntoView ??= () => {};
  sessionStorage.setItem("inheritanceTaxResumeInput", JSON.stringify({ ...INITIAL_FORM, ...base(over) }));
  const { container } = render(<InheritanceTaxForm />);
  await act(async () => {});
  await act(async () => {
    fireEvent.click(container.querySelector('[data-testid="step-circle-4"]')!.closest("button")!);
  });
  return container;
}

const yearsInput = () => screen.queryByTestId("fb-direct-years") as HTMLInputElement | null;
const legacyInput = (c: HTMLElement) => c.querySelector('input[placeholder="영위 기간 입력 (년)"]');

describe("4단계 연수 칸", () => {
  it("직접 입력액이 없으면 칸이 없고, 가액 방식의 종전 칸은 그대로", async () => {
    const c = await openStep4({ familyBusinessValue: "55000000000" });
    expect(yearsInput()).toBeNull();
    expect(legacyInput(c)).not.toBeNull();
  });

  it("직접 입력액이 있으면 칸이 나오고 가액 방식의 종전 칸은 숨긴다", async () => {
    const c = await openStep4({ familyBusinessValue: "55000000000", familyBusinessDirectAmount: "55000000000" });
    expect(yearsInput()).not.toBeNull();
    expect(yearsInput()!.value).toBe("");
    expect(legacyInput(c)).toBeNull();
    await act(async () => {
      fireEvent.change(yearsInput()!, { target: { value: "25" } });
    });
    expect(yearsInput()!.value).toBe("25");
  });

  it("요건 객체가 있으면 위 영위 연수와 같은 값 — 한쪽을 고치면 다른 쪽도 바뀐다", async () => {
    const c = await openStep4({ familyBusiness: FB, familyBusinessDirectAmount: "55000000000" });
    const main = () => c.querySelector('input[placeholder="영위 연수 입력 (년)"]') as HTMLInputElement;
    expect(yearsInput()!.value).toBe("12");
    await act(async () => {
      fireEvent.change(yearsInput()!, { target: { value: "25" } });
    });
    expect(main().value).toBe("25");
  });

  it("추가 가업이 더 길면 그 연수를 적용한다고 적는다", async () => {
    const c = await openStep4({
      familyBusiness: { ...FB, additionalFamilyBusinesses: [{ ...FB_ADDITIONAL_MET, operatingYears: 30, businessValue: 0 }] },
      familyBusinessDirectAmount: "55000000000",
    });
    expect(c.textContent).toContain("가장 오래 경영한 가업 30년 적용");
    expect(yearsInput()!.value).toBe("12");
  });

  it("문구 — 600억 고정 표현이 없다", async () => {
    const c = await openStep4({ familyBusinessDirectAmount: "55000000000" });
    expect(c.textContent).toContain("경영 연수별 한도 적용");
    expect(c.textContent).not.toContain("한도 600억 유지");
    expect(c.textContent).not.toContain("최대 600억");
  });

  it("폼 → 요청 본문 → 엔진: 2020 · 25년 → 공제 300억", async () => {
    const r = await runInheritanceForm(
      base({ deathDate: "2020-06-01", familyBusinessDirectAmount: "55000000000", familyBusinessYears: "25" }),
    );
    expect(r.sent.deductionInput.familyBusinessYears).toBe(25);
    expect(r.finalTax).toBe(33_258_875_000);
  });
});

describe("결과 카드 직접 입력 안내", () => {
  it("적용 한도를 표시한다 (600억 고정이 아니다)", () => {
    const r = calcFamilyBusinessDeductionDirect(55_000_000_000, "§18의2", 25, "2020-06-01");
    const { container } = render(
      <FamilyBusinessDetailCard detail={r.detail} triggerLabel="가업상속공제" triggerValue="300" deathDate="2020-06-01" />,
    );
    expect(container.textContent).toContain("(한도 300억)");
    expect(container.textContent).not.toContain("(한도 600억)");
  });
});

describe("연부연납 — 직접 입력액도 경영 연수별 한도", () => {
  const slice = (over: Partial<FormState>) => ({ ...INITIAL_FORM, ...base(over), installmentFbBasis: "deduction" }) as FormState;

  it("9년이면 직접 입력 공제 0 — 기업상속재산가액을 따로 묻지 않는다", () => {
    expect(installmentFbNeedsValue(slice({ familyBusinessDirectAmount: "55000000000", familyBusinessYears: "9" }))).toBe(false);
    expect(installmentFbNeedsValue(slice({ familyBusinessDirectAmount: "55000000000", familyBusinessYears: "12" }))).toBe(true);
  });
});
