/**
 * anchor — 판정 메뉴는 막힌 단계의 오류를 전부 보이고 입력칸으로 이동한다 (리뷰 I-11)
 */
import { describe, it, expect, vi, beforeEach } from "vitest";
import { render, screen, fireEvent, within, cleanup } from "@testing-library/react";

vi.mock("next/navigation", () => ({
  useRouter: () => ({ push: vi.fn(), replace: vi.fn() }),
  useSearchParams: () => new URLSearchParams(),
  usePathname: () => "/calc/one-house-exemption",
}));

import OneHouseJudgmentCalculator from "@/app/calc/one-house-exemption/OneHouseJudgmentCalculator";
import { judgmentErrorAnchors } from "@/app/calc/one-house-exemption/jump-to-judgment-error";
import { useOneHouseJudgmentStore } from "@/lib/stores/one-house-judgment-store";
import { validateStepByIndex } from "@/lib/calc/one-house-exemption-validate";
import { makeDefaultAsset } from "@/lib/stores/calc-wizard-asset-factory";

beforeEach(() => {
  cleanup();
  useOneHouseJudgmentStore.getState().reset();
  window.scrollTo = vi.fn();
  Element.prototype.scrollIntoView = vi.fn();
  // jsdom에는 레이아웃이 없다 — 보임 판정을 참으로 둔다.
  HTMLElement.prototype.checkVisibility = () => true;
});

describe("I-11 판정 메뉴 오류 목록·이동", () => {
  it("② 초기 폼의 차단 오류를 전부 보이고, 모든 항목의 입력칸이 화면에 있다", () => {
    useOneHouseJudgmentStore.getState().setStep(1);
    const { container } = render(<OneHouseJudgmentCalculator />);
    fireEvent.click(screen.getByRole("button", { name: "다음" }));

    const errors = validateStepByIndex(useOneHouseJudgmentStore.getState().formData, 1).filter((e) => e.severity === "error");
    expect(errors.length).toBeGreaterThan(1);
    const panel = screen.getByTestId("validation-issues");
    for (const e of errors) {
      expect(within(panel).getByRole("button", { name: e.message })).toBeTruthy();
      expect(container.querySelector(`[data-field="${e.field}"]`), e.field).not.toBeNull();
    }
  });

  const asset = (over: Record<string, unknown> = {}) => ({
    ...makeDefaultAsset(1),
    assetKind: "housing",
    acquisitionCause: "purchase",
    acquisitionDate: "2019-01-01",
    ...over,
  });
  const house = (id: string, over: Record<string, unknown> = {}) => ({
    id,
    region: "capital",
    acquisitionDate: "2020-01-01",
    officialPrice: "300000000",
    isInherited: false,
    isLongTermRental: false,
    ...over,
  });
  const base = { transferDate: "2024-06-01", contractTotalPrice: "900000000", isOneHousehold: true, assets: [asset()] };
  const SCENARIOS: [string, number, Record<string, unknown>][] = [
    ["장기저당·상생임대 빈 칸", 1, { ...base, longTermMortgageSpecial: true, winWinRentalSpecial: true }],
    ["잔금 전 멸실·용도변경·주택 외 사용", 1, { ...base, demolishedBeforeBalance: true, usageChangedBeforeBalance: true, nonHousingUseDeclared: true }],
    ["동일세대 상속", 1, { ...base, assets: [asset({ acquisitionCause: "inheritance", decedentSameHouseholdBeforeInheritance: true })] }],
    ["증여 동일세대", 1, { ...base, assets: [asset({ acquisitionCause: "gift", giftSameHousehold: "same" })] }],
    ["공동명의·거주 직접 입력 초과", 1, { ...base, assets: [asset({ ownershipDenominator: "2", ownershipNumerator: "", residenceInputMode: "direct", residencePeriodMonthsAsset: "999" })] }],
    ["명부 행·권리 행", 2, { ...base, houses: [house("h1", { acquisitionDate: "" }), house("h2", { isInherited: true })], presaleRights: [{ id: "p1", type: "redevelopment_right", region: "capital", acquisitionDate: "" }] }],
  ];

  it.each(SCENARIOS)("%s — 모든 오류에 이동할 곳이 있다", (_name, step, patch) => {
    useOneHouseJudgmentStore.getState().updateFormData(patch as never);
    useOneHouseJudgmentStore.getState().setStep(step);
    useOneHouseJudgmentStore.getState().setError("막힘");
    const { container } = render(<OneHouseJudgmentCalculator />);
    const errors = validateStepByIndex(useOneHouseJudgmentStore.getState().formData, step).filter((e) => e.severity === "error");
    expect(errors.length).toBeGreaterThan(0);
    const missing = errors.filter((e) => !judgmentErrorAnchors(e.field).some((f) => container.querySelector(`[data-field="${f}"]`)));
    expect(missing.map((e) => e.field)).toEqual([]);
  });

  it("항목을 누르면 그 입력칸에 커서가 간다", () => {
    useOneHouseJudgmentStore.getState().setStep(1);
    const { container } = render(<OneHouseJudgmentCalculator />);
    fireEvent.click(screen.getByRole("button", { name: "다음" }));
    fireEvent.click(within(screen.getByTestId("validation-issues")).getByRole("button", { name: "예상 양도가액을 입력하세요." }));
    expect(container.querySelector('[data-field="contractTotalPrice"]')!.contains(document.activeElement)).toBe(true);
  });

  it("명부 행 안의 칸은 행 → 명부 순으로 찾는다", () => {
    expect(judgmentErrorAnchors("houses.1.inheritedDate")).toEqual(["houses.1.inheritedDate", "houses.1", "houses"]);
    expect(judgmentErrorAnchors("presaleRights.0.memberOrigin")).toEqual(["presaleRights.0.memberOrigin", "presaleRights.0", "presaleRights"]);
    expect(judgmentErrorAnchors("transferDate")).toEqual(["transferDate"]);
  });
});
