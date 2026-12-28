/**
 * @vitest-environment jsdom
 *
 * 다주택 중과 리뷰 후속 ⑤ — 축 B 둘째 지분 카드의 §77 보상액 칸은 첫 카드 값을 읽기 전용으로 보이고, 지분 모드 카드는 물건 전체(100%) 기준을 적는다.
 * ④ · ⑧ 짝은 `__tests__/calc/followup-axis-b-shared-compensation.anchor.test.ts`.
 */
import { describe, it, expect, afterEach, vi } from "vitest";
import { render, screen, cleanup } from "@testing-library/react";
import { Step5 } from "@/app/calc/transfer-tax/steps/Step5";
import { makeDefaultAsset } from "@/lib/stores/calc-wizard-asset-factory";
import { createDefaultTransferFormData } from "@/lib/stores/calc-wizard-store";

vi.mock("@/components/ui/address-search", () => ({ AddressSearch: () => null }));
afterEach(cleanup);

const red77 = (cash: string) => ({
  type: "public_expropriation", expropriationCash: cash, expropriationBond: "0", expropriationBondHoldingYears: "none", expropriationApprovalDate: "2025-01-02",
});
function form(ratios: string[], cash: string[], over: Record<string, unknown> = {}) {
  const f: any = createDefaultTransferFormData(); // eslint-disable-line @typescript-eslint/no-explicit-any
  Object.assign(f, { transferDate: "2026-06-10", assetSplitMode: ratios.length > 1 ? "fractional" : "none" });
  f.assets = ratios.map((n, i) => ({
    ...makeDefaultAsset(i + 1), assetKind: "housing", acquisitionDate: "2014-05-10", transferCause: "public_expropriation",
    ownershipNumerator: n, ownershipDenominator: "100", reductions: [red77(cash[i])], ...over,
  }));
  return f;
}
const cashInputs = () => screen.getAllByTestId("expr-77-cash") as HTMLInputElement[];

describe("Step5 §77 보상액 칸", () => {
  it("축 B — 둘째 카드는 첫 카드 값을 읽기 전용으로 보인다", () => {
    render(<Step5 form={form(["60", "40"], ["900000000", "360000000"])} onChange={() => {}} />);
    expect(cashInputs().map((i) => [i.value, i.disabled])).toEqual([["900,000,000", false], ["900,000,000", true]]);
    expect(screen.getAllByTestId("expr-77-shared-compensation")).toHaveLength(1);
    expect(screen.getAllByTestId("expr-77-full-basis")).toHaveLength(1); // 첫 카드
  });
  it("타인 공유 단건 — 물건 전체(100%) 기준을 적고 입력할 수 있다", () => {
    render(<Step5 form={form(["50"], ["900000000"], { ownershipRemainderThirdParty: "yes" })} onChange={() => {}} />);
    expect(screen.getByTestId("expr-77-full-basis").textContent).toContain("물건 전체(100%)");
    expect(cashInputs()[0].disabled).toBe(false);
  });
  it("대조 — 단독 소유에는 지분 안내가 없다", () => {
    render(<Step5 form={form(["100"], ["900000000"])} onChange={() => {}} />);
    expect(screen.queryByTestId("expr-77-full-basis")).toBeNull();
    expect(screen.queryByTestId("expr-77-shared-compensation")).toBeNull();
  });
});
