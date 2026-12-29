/** 「(3) 채무 등의 협의분할 내역」 — 담보채무의 「채권자등」은 채권자, 없으면 채무종류(자산명) */
import { describe, it, expect } from "vitest";
import { render, screen } from "@testing-library/react";
import { DebtAllocationTable } from "@/components/calc/results/source-summary/DebtAllocationTable";
import { collateralDebtDisplayRows } from "@/lib/calc/collateral-debt-display";

const base = { estateItemId: "x", financialDebtAmount: 0, amount: 0, creditorName: "자동 문구" };

describe("담보채무 채권자 표시", () => {
  it("저당은 채권자명 · 임대보증금은 「임대보증금 (자산명)」", () => {
    const rows = collateralDebtDisplayRows([
      { ...base, estateItemId: "a", amount: 130_000_000, financialDebtAmount: 130_000_000, mortgageAmount: 130_000_000, leaseAmount: 0, assetName: "서초동 아파트", enteredCreditorName: "우리은행" },
      { ...base, estateItemId: "b", amount: 300_000_000, mortgageAmount: 0, leaseAmount: 300_000_000, assetName: "송파동 상가건물" },
    ]);
    render(<DebtAllocationTable debtItems={rows} heirs={[{ id: "sp", name: "김배우", relation: "spouse" }]} />);
    expect(screen.getByText("우리은행")).toBeTruthy();
    expect(screen.getByText("임대보증금 (송파동 상가건물)")).toBeTruthy();
    expect(screen.queryByText("금융채무 (서초동 아파트)")).toBeNull();
    expect(screen.getByText("금융채무 소계")).toBeTruthy();
  });
});
