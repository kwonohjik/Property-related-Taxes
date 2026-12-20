/**
 * 결과 화면 — 상속세 과세표준 0원 × 사전증여: ⑥·⑩·⑫ 상세 카드 (사용자 결정 2026-12-20)
 *
 * 엔진은 과세표준 0원이면 상속인별 ⑥ 직접배부·과세표준상당액을 0으로 두고 증여 과세표준을 perHeir.priorGiftTaxBase로 남긴다.
 * 카드는 「증여재산 과세표준」 자리에 0이 아니라 그 보존 값을 보여야 한다.
 */
import { describe, it, expect, afterEach } from "vitest";
import { render, screen, cleanup, fireEvent } from "@testing-library/react";
import { AllocationBreakdownSection } from "@/components/calc/results/allocation-breakdown/AllocationBreakdownSection";
import { calcInheritanceTax } from "@/lib/tax-engine/inheritance-tax";
import type { Heir, InheritanceTaxInput, PriorGift } from "@/lib/tax-engine/types/inheritance-gift.types";

afterEach(cleanup);

const C1: Heir = { id: "c1", relation: "child", name: "자녀1", birthDate: "1970-01-01", isHeir: true };
const C2: Heir = { id: "c2", relation: "child", name: "자녀2", birthDate: "1972-01-01", isHeir: true };
const MSA: Heir = { id: "msa", relation: "corporate", name: "M사", isHeir: false, isForProfit: true, shareholders: [] };

function inp(cash: number, gifts: PriorGift[], heirs: Heir[]): InheritanceTaxInput {
  const death = "2026-05-21";
  return {
    decedentType: "resident",
    deathDate: death,
    estateItems: [{ id: "e1", category: "cash", name: "현금", marketValue: cash }],
    funeralExpense: 0,
    funeralIncludesBongan: false,
    debts: 0,
    preGiftsWithin10Years: gifts,
    heirs,
    deductionInput: { heirs, deathDate: death },
    creditInput: { isFiledOnTime: true, priorGifts: gifts },
  };
}

describe("과세표준 0원 — 상세 카드", () => {
  it("§25② 과세최저한 · 자녀1 증여 과세표준 300,000(증여세 30,000) — ⑥ ㉠ 0과 사유 · ⑫ⓑ 분자는 증여재산 과세표준 300,000", () => {
    const heirs = [C1, C2];
    const g: PriorGift = {
      giftDate: "2022-01-10", giftAmount: 50_300_000, giftTaxPaid: 30_000,
      isHeir: true, beneficiaryType: "heir", doneeRelation: "lineal_descendant", doneeId: "c1",
    };
    const r = calcInheritanceTax(inp(455_000_000, [g], heirs));
    expect(r.taxBase).toBe(0);
    render(<AllocationBreakdownSection result={r} heirs={heirs} />);
    fireEvent.click(screen.getByTestId("allocation-breakdown-toggle"));
    const share = screen.getByTestId("calc-basis-card-taxbase-share").textContent ?? "";
    expect(share).toContain("상속세 과세표준이 0원이라 배부할 과세표준이 없어 0 (증여재산 과세표준 300,000)");
    // ㉠ 라벨이 「사전증여 과세표준」이라고 정의하면서 0을 보이지 않는다
    expect(share).toContain("자녀1 ㉠ 직접배부 (배부할 과세표준 없음)");
    expect(share).not.toContain("자녀1 ㉠ 직접배부 (사전증여 과세표준)");
    const credit = screen.getByTestId("calc-basis-card-heir-credit").textContent ?? "";
    expect(credit).toContain("상속세 과세표준이 0원이라 과세표준상당액 0원 — 한도 0 (증여재산 과세표준 300,000)");
    expect(credit).not.toContain("직접배부 0");
  });

  it("§24 단서 · 영리법인 증여 3억 — ⑩ⓑ 분자 「영리법인 과세표준 300,000,000」(0 아님)", () => {
    const heirs = [C1, MSA];
    const g: PriorGift = {
      giftDate: "2024-05-21", giftAmount: 300_000_000, giftTaxPaid: 0, isHeir: false,
      beneficiaryType: "corporate", doneeId: "msa", corporateGiftComputedTax: 40_000_000,
    };
    const r = calcInheritanceTax(inp(100_000_000, [g], heirs));
    expect(r.taxBase).toBe(0);
    render(<AllocationBreakdownSection result={r} heirs={heirs} />);
    fireEvent.click(screen.getByTestId("allocation-breakdown-toggle"));
    const corp = screen.getByTestId("calc-basis-card-corporate-credit").textContent ?? "";
    expect(corp).toContain("= 상속세 과세표준이 0원이라 한도 0 (영리법인 과세표준 300,000,000)");
    // 분모 0인 분수를 보이지 않는다(⑫ 카드와 같은 처리)
    expect(corp).not.toContain("과세표준 0");
  });

  it("§24 단서 · 수증자 미선택 비상속인 증여 1억 — ⑥ ㉠ 0·라벨 · ⑩ⓑ 분모 0 분수 대신 사유 한 줄", () => {
    const heirs = [C1];
    const g: PriorGift = {
      giftDate: "2024-03-01", giftAmount: 100_000_000, giftTaxPaid: 0, isHeir: false,
      beneficiaryType: "legatee", doneeRelation: "other_relative", manualDoneeName: "며느리",
    };
    const r = calcInheritanceTax(inp(100_000_000, [g], heirs));
    expect(r.taxBase).toBe(0);
    render(<AllocationBreakdownSection result={r} heirs={heirs} />);
    fireEvent.click(screen.getByTestId("allocation-breakdown-toggle"));
    const share = screen.getByTestId("calc-basis-card-taxbase-share").textContent ?? "";
    expect(share).toContain("㉠ 직접배부 (배부할 과세표준 없음 — 상속인별로 나누지 않음)0");
    const manual = screen.getByTestId("calc-basis-manual-non-heir").textContent ?? "";
    expect(manual).toContain("= 상속세 과세표준이 0원이라 한도 0 (증여재산 과세표준 합계 90,000,000)");
    expect(manual).not.toContain("과세표준 0의 합");
  });
});

describe("회귀 — 과세표준 양수면 카드 산식 종전 그대로", () => {
  it("현금 400,000,000 + 영리법인 증여 300,000,000 — ⑩ⓑ 분수 · ⑥ ㉠ 라벨 「사전증여 과세표준」", () => {
    const heirs = [C1, MSA];
    const g: PriorGift = {
      giftDate: "2024-05-21", giftAmount: 300_000_000, giftTaxPaid: 0, isHeir: false,
      beneficiaryType: "corporate", doneeId: "msa", corporateGiftComputedTax: 40_000_000,
    };
    const r = calcInheritanceTax(inp(1_000_000_000, [g], heirs));
    expect(r.taxBase).toBeGreaterThan(0);
    render(<AllocationBreakdownSection result={r} heirs={heirs} />);
    fireEvent.click(screen.getByTestId("allocation-breakdown-toggle"));
    const corp = screen.getByTestId("calc-basis-card-corporate-credit").textContent ?? "";
    expect(corp).not.toContain("상속세 과세표준이 0원이라");
    expect(corp).toContain("영리법인 과세표준 300,000,000");
    const share = screen.getByTestId("calc-basis-card-taxbase-share").textContent ?? "";
    expect(share).toContain("㉠ 직접배부 (사전증여 과세표준)");
    expect(share).not.toContain("배부할 과세표준 없음");
  });
});
