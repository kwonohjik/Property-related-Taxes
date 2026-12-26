/**
 * Q-16 (N-21 · N-22) — 비거주자 채무 입력·결과 화면
 */
import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { Step2 } from "@/components/calc/inheritance/steps";
import { DebtItemEditor } from "@/components/calc/inheritance/DebtItemEditor";
import { DebtAllocationResultCard } from "@/components/calc/results/DebtAllocationResultCard";
import { calcInheritanceTax } from "@/lib/tax-engine/inheritance-tax";
import { INITIAL_FORM, type FormState } from "@/components/calc/inheritance/shared";
import type { DebtItem, Heir, InheritanceTaxInput } from "@/lib/tax-engine/types/inheritance-gift.types";

afterEach(cleanup);

const formOf = (over: Partial<FormState> = {}): FormState => ({ ...INITIAL_FORM, deathDate: "2026-06-10", ...over });
const item = (category: DebtItem["category"], over: Partial<DebtItem> = {}): DebtItem => ({
  id: "d1",
  category,
  name: "대출",
  amount: 100_000_000,
  ...over,
});

describe("[Q-16] 비거주자 채무 입력", () => {
  it("2단계 — 합계 칸 대신 항목 입력을 안내한다. 거주자는 합계 칸", () => {
    const { rerender } = render(<Step2 form={formOf({ decedentType: "non_resident" })} set={vi.fn()} />);
    expect(screen.queryByText("공과금 + 채무 합계 (§14①1·3호)")).toBeNull();
    expect(screen.queryByText("장례비 (§14①2호)")).toBeNull();
    expect(screen.getByTestId("nonresident-debt-guide").textContent).toContain("항목으로 입력");
    rerender(<Step2 form={formOf()} set={vi.fn()} />);
    expect(screen.queryByTestId("nonresident-debt-guide")).toBeNull();
    expect(screen.getByText("공과금 + 채무 합계 (§14①1·3호)")).toBeTruthy();
  });

  it("2단계 — 앞서 적은 합계 금액은 빼지 않는다고 알린다", () => {
    render(<Step2 form={formOf({ decedentType: "non_resident", debts: "80000000" })} set={vi.fn()} />);
    expect(screen.getByTestId("nonresident-debt-guide").textContent).toContain("80,000,000원은 빼지 않습니다");
  });

  it("항목 편집 — 비거주자의 금융·사적 채무에만 장부채무 칸", () => {
    const onUpdate = vi.fn();
    const title = "국내사업장 장부의 사업상 채무 §14②3호";
    const { rerender } = render(<DebtItemEditor item={item("financial")} heirs={[]} onUpdate={onUpdate} nonResident />);
    fireEvent.click(screen.getByRole("switch", { name: new RegExp(title) }));
    expect(onUpdate).toHaveBeenCalledWith({ isDomesticBusinessDebt: true });
    rerender(<DebtItemEditor item={item("personal")} heirs={[]} onUpdate={onUpdate} nonResident />);
    expect(screen.getByText(title)).toBeTruthy();
    rerender(<DebtItemEditor item={item("tax")} heirs={[]} onUpdate={onUpdate} nonResident />);
    expect(screen.queryByText(title)).toBeNull();
    rerender(<DebtItemEditor item={item("financial")} heirs={[]} onUpdate={onUpdate} />);
    expect(screen.queryByText(title)).toBeNull();
  });

  it("결과 카드 — 장부채무가 공제 합계·상속인 분담에 들어가고 라벨에 3호가 있다", () => {
    const heirs: Heir[] = [{ id: "c", relation: "child", name: "자녀", birthDate: "1975-03-03", gender: "male" }];
    const items: DebtItem[] = [
      item("financial", { isDomesticBusinessDebt: true, heirAllocations: [{ heirId: "c", amount: 100_000_000 }] }),
      item("personal", { id: "d2", amount: 50_000_000, heirAllocations: [{ heirId: "c", amount: 50_000_000 }] }),
    ];
    const r = calcInheritanceTax({
      decedentType: "non_resident",
      deathDate: "2026-06-10",
      estateItems: [{ id: "e1", category: "cash", name: "예금", marketValue: 1_000_000_000 }],
      funeralExpense: 0,
      debts: 0,
      preGiftsWithin10Years: [],
      debtItems: items,
      heirs,
      deductionInput: { heirs },
      creditInput: { isFiledOnTime: true, priorGifts: [] },
    } as unknown as InheritanceTaxInput);
    const { container } = render(
      <DebtAllocationResultCard debtItems={items} heirAllocationResult={r.heirAllocationResult!} heirs={heirs} decedentType="non_resident" />,
    );
    expect(screen.getByTestId("debt-card-total-after-limit").textContent).toBe("100,000,000");
    expect(screen.getByTestId("debt-card-nonresident-excluded").textContent).toBe("50,000,000");
    expect(container.textContent).toContain("§14②1호 공과금 · 3호 국내사업장 장부채무");
    expect(container.textContent).not.toContain("공과금만");
  });
});
