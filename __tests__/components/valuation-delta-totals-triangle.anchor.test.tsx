/**
 * 평가차액 표 ① 자산 합계·② 부채 합계 — 음수는 행 차액·평가차액 박스와 같이 「△절댓값」으로 표시한다.
 * (종전: 합계만 toLocaleString이라 「-2,000,000」으로 찍혔다)
 */
import { describe, it, expect, afterEach } from "vitest";
import { render, screen, cleanup } from "@testing-library/react";
import { ValuationDeltaTable } from "@/components/calc/inheritance/unlisted-stock-v2/ValuationDeltaTable";
import type { EvaluationDeltaRow } from "@/lib/tax-engine/property-valuation/evaluation-delta";

afterEach(cleanup);

const rows: EvaluationDeltaRow[] = [
  { rowId: "a1", category: "asset", accountName: "단기대여금", evaluationAmount: 493_000_000, bookAmount: 495_000_000 },
  { rowId: "l1", category: "liability", accountName: "외화채무", evaluationAmount: 185_335_800, bookAmount: 200_560_000 },
];

function renderTable(r: EvaluationDeltaRow[]) {
  render(
    <ValuationDeltaTable
      evaluationDeltaRows={r}
      fallbackAssetValuationDelta={0}
      onRowsChange={() => {}}
      onDiscardToTotal={() => {}}
    />,
  );
}

describe("평가차액 합계 △ 표기", () => {
  it("음수 합계 — ① △2,000,000 · ② △15,224,200", () => {
    renderTable(rows);
    expect(screen.getByTestId("valuation-delta-asset-total").textContent?.trim()).toBe("△2,000,000");
    expect(screen.getByTestId("valuation-delta-liability-total").textContent?.trim()).toBe("△15,224,200");
  });

  it("양수 합계는 그대로", () => {
    renderTable([
      { ...rows[0], evaluationAmount: 500_000_000 },
      { ...rows[1], evaluationAmount: 210_000_000 },
    ]);
    expect(screen.getByTestId("valuation-delta-asset-total").textContent?.trim()).toBe("5,000,000");
    expect(screen.getByTestId("valuation-delta-liability-total").textContent?.trim()).toBe("9,440,000");
  });
});
