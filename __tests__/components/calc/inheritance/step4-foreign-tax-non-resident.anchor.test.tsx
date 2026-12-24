/**
 * 상속세 Step4 — 비거주자의 외국납부세액공제 칩·입력 블록 (세액공제 리뷰 2026-12-25 N-01)
 *
 * 상증법 §29는 거주자의 사망이 요건이다. 비거주자면 칩을 감추고, 값이 남아 있을 때만 보여 지우게 한다.
 */
import { describe, it, expect, vi, afterEach } from "vitest";
import { render, screen, cleanup } from "@testing-library/react";
import { Step4 } from "@/components/calc/inheritance/Step4Deductions";
import { INITIAL_FORM } from "@/components/calc/inheritance/shared";
import type { FormState } from "@/components/calc/inheritance/shared";
import type { Step4Autos } from "@/components/calc/inheritance/steps";

afterEach(cleanup);

const SUGGEST = { value: 0, reason: "", breakdown: [], isApplicable: false };
const AUTOS: Step4Autos = {
  spouse: SUGGEST,
  netFin: SUGGEST,
  cohabit: { ...SUGGEST, securedDebt: 0 },
  farming: SUGGEST,
  legatee: SUGGEST,
};

const show = (o: Partial<FormState>) =>
  render(<Step4 form={{ ...INITIAL_FORM, deathDate: "2025-07-01", ...o }} set={vi.fn()} autos={AUTOS} />);
const chip = () => screen.queryByRole("button", { name: /외국납부세액공제/ });
const block = () => screen.queryByText("외국에서 납부한 상속세액");
const notice = () => screen.queryByTestId("foreign-credit-non-resident-notice");

describe("외국납부세액공제 칩·입력 블록 — 거주 구분", () => {
  it("거주자: 칩이 있고, 값이 있으면 입력 블록이 열리며 비거주자 안내는 없다", () => {
    show({ decedentType: "resident", foreignTaxPaid: "100,000,000" });
    expect(chip()).toBeTruthy();
    expect(block()).toBeTruthy();
    expect(notice()).toBeNull();
  });

  it("비거주자·값 없음: 칩이 없다 — 거주자일 때 칩을 켜 둔 상태가 남아도 같다", () => {
    show({ decedentType: "non_resident", deductionChecklistOverrides: { foreignTax: true } });
    expect(chip()).toBeNull();
    expect(block()).toBeNull();
  });

  it("비거주자·값 있음: 칩과 입력 블록을 보여 지우게 하고, 적용하지 않는 이유를 적는다", () => {
    show({ decedentType: "non_resident", foreignTaxPaid: "100,000,000" });
    expect(chip()).toBeTruthy();
    expect(block()).toBeTruthy();
    expect(notice()?.textContent).toContain("거주자의 사망으로");
  });
});
