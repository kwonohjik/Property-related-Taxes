/**
 * 결과 화면 — 수증자를 고르지 않은 비상속인 사전증여(상속인 열 없음)의 ⑥·⑩ 상세 카드 표시 (사용자 결정 2026-12-17)
 *
 * 엔진 echo `heirAllocationResult.manualNonHeirGifts`를 ⑩ 카드(상속인·수유자 외 증여세액공제)·⑥ 카드(과세표준 상당액)가 합계로 보인다.
 * ⑩ 카드는 종전 상속인 목록의 비납부 카드가 있을 때만 떴다 — 수동 행만 있으면 카드 자체가 숨었다.
 */
import { describe, it, expect, afterEach } from "vitest";
import { render, screen, cleanup, fireEvent } from "@testing-library/react";
import { AllocationBreakdownSection } from "@/components/calc/results/allocation-breakdown/AllocationBreakdownSection";
import { calcInheritanceTax } from "@/lib/tax-engine/inheritance-tax";
import type { Heir, InheritanceTaxInput, PriorGift } from "@/lib/tax-engine/types/inheritance-gift.types";

afterEach(cleanup);

const SPOUSE: Heir = { id: "s", name: "배우자", relation: "spouse", birthDate: "1950-01-01", gender: "female" };
const CHILD: Heir = { id: "c", name: "자녀", relation: "child", birthDate: "1975-01-01", gender: "male" };
const HEIRS = [SPOUSE, CHILD];

const input = (gifts: PriorGift[]): InheritanceTaxInput => ({
  decedentType: "resident",
  deathDate: "2026-05-21",
  estateItems: [{ id: "e1", category: "cash", name: "현금", marketValue: 3_000_000_000 }],
  funeralExpense: 0,
  funeralIncludesBongan: false,
  debts: 0,
  preGiftsWithin10Years: gifts,
  heirs: HEIRS,
  deductionInput: { heirs: HEIRS, deathDate: "2026-05-21" },
  creditInput: { isFiledOnTime: true, priorGifts: gifts },
});
const manual: PriorGift = {
  giftDate: "2024-03-01", giftAmount: 100_000_000, giftTaxPaid: 20_000_000,
  isHeir: false, beneficiaryType: "legatee", doneeRelation: "other_relative", manualDoneeName: "며느리",
};

describe("⑥·⑩ 상세 카드", () => {
  it("수동 비상속인 행만 있어도 ⑩ 카드가 뜨고 ⓐ 20,000,000 · ⓒ 20,000,000 · ⑥ 카드에 과세표준 90,000,000 행", () => {
    const r = calcInheritanceTax(input([manual]));
    expect(r.heirAllocationResult?.manualNonHeirGifts?.credit).toBe(20_000_000);
    render(<AllocationBreakdownSection result={r} heirs={HEIRS} />);
    fireEvent.click(screen.getByTestId("allocation-breakdown-toggle"));
    const card = screen.getByTestId("calc-basis-card-corporate-credit");
    expect(card.textContent).toContain("수증자를 고르지 않은 비상속인 증여 1건 ⓐ 증여세 산출세액");
    // 카드 머리 금액(⑩ 합계) — 수동 몫을 더하지 않으면 0원
    expect(card.querySelector(".font-mono")?.textContent).toContain("20,000,000");
    const manualBlock = screen.getByTestId("calc-basis-manual-non-heir").textContent ?? "";
    expect(manualBlock).toContain("20,000,000");
    expect(screen.getByTestId("calc-basis-card-taxbase-share").textContent).toContain("수증자를 고르지 않은 비상속인 증여 1건 ㉠ 직접배부");
    expect(screen.getByTestId("calc-basis-card-taxbase-share").textContent).toContain("90,000,000");
  });

  it("수동 행이 없으면 ⑩ 카드도 없다(비납부 카드도 없을 때)", () => {
    const r = calcInheritanceTax(input([]));
    render(<AllocationBreakdownSection result={r} heirs={HEIRS} />);
    expect(screen.queryByTestId("calc-basis-card-corporate-credit")).toBeNull();
  });

  // 2026-12-21: §28② 한도 분자는 「가산한 증여재산의 과세표준」 — 만료 증여도 남고 공제할 증여세만 0이다.
  it("§28① 단서(증여세 부과제척기간 만료) — ⓐ에는 남고 ⓒ 공제에서만 빠진다(한도 분자·분모 차감은 그대로)", () => {
    const r = calcInheritanceTax(input([{ ...manual, giftTaxTimeBarred: true }]));
    const m = r.heirAllocationResult!.manualNonHeirGifts!;
    expect(r.computedTax).toBe(178_500_000);
    expect(r.taxBase).toBe(795_000_000);
    // floor(178,500,000 × 90,000,000 / 795,000,000)
    expect(m).toMatchObject({ giftTax: 20_000_000, giftTaxBase: 90_000_000, credit: 0, creditLimit: 20_207_547 });
    expect(r.heirAllocationResult!.computedTaxShareDenominator).toBe(r.taxBase - 90_000_000);
    render(<AllocationBreakdownSection result={r} heirs={HEIRS} />);
    fireEvent.click(screen.getByTestId("allocation-breakdown-toggle"));
    const block = screen.getByTestId("calc-basis-manual-non-heir").textContent ?? "";
    expect(block).toContain("ⓐ 중 증여세 부과제척기간 만료분 — 공제 제외");
    expect(block).toContain("(증여재산 과세표준 합계 90,000,000)");
    expect(block).not.toContain("공제 대상 과세표준");
  });
});
