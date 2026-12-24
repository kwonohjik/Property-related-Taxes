/** 평가차액 행 「평가액 계산」 모달 — 계정 목록·읽기 전용 평가액·버튼 상호 배타·하한 칸·폐기 확인 */
import { useEffect, useState } from "react";
import { afterEach, describe, expect, it } from "vitest";
import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import { ValuationDeltaTable } from "@/components/calc/inheritance/unlisted-stock-v2/ValuationDeltaTable";
import type { EvaluationDeltaRow } from "@/lib/tax-engine/property-valuation/evaluation-delta";

afterEach(cleanup);

let latest: EvaluationDeltaRow[] = [];
let carried: number | undefined;
function Harness({ initial }: { initial: EvaluationDeltaRow[] }) {
  const [rows, setRows] = useState(initial);
  useEffect(() => {
    latest = rows;
  }, [rows]);
  return (
    <ValuationDeltaTable
      evaluationDeltaRows={rows}
      fallbackAssetValuationDelta={0}
      onRowsChange={setRows}
      onDiscardToTotal={(total) => {
        carried = total;
        setRows([]);
      }}
      evaluationDate="2026-06-30"
    />
  );
}
const asset = (over: Partial<EvaluationDeltaRow> = {}): EvaluationDeltaRow => ({
  rowId: "a", category: "asset", accountName: "매출채권", evaluationAmount: 0, bookAmount: 9_900_000, assetValuationBasis: "unset", ...over,
});
const liability = (over: Partial<EvaluationDeltaRow> = {}): EvaluationDeltaRow => ({
  rowId: "l", category: "liability", accountName: "사채", evaluationAmount: 0, bookAmount: 4_650_000, ...over,
});
const kinds = (rowId: string) =>
  [...(screen.getByTestId(`delta-calc-kind-${rowId}`) as HTMLSelectElement).options].map((o) => o.value);
const pick = (rowId: string, kind: string) => fireEvent.change(screen.getByTestId(`delta-calc-kind-${rowId}`), { target: { value: kind } });

describe("평가액 계산", () => {
  it("매출채권: 원본 1,000만 → 평가액 읽기 전용 · 차액 100,000 · 평가 방법 라디오 대신 이유 한 줄", () => {
    render(<Harness initial={[asset()]} />);
    fireEvent.click(screen.getByTestId("delta-calc-open-a"));
    expect(kinds("a")).toEqual([
      "", "deposit", "receivable", "receivable_pv", "land", "building", "structure", "presale_building", "presale_land", "intangible", "fx_asset",
    ]);
    pick("a", "receivable");
    expect(screen.getByTestId("delta-calc-error-a").textContent).toContain("채권 원본");
    fireEvent.change(screen.getByTestId("delta-calc-principal"), { target: { value: "10,000,000" } });
    expect(screen.getByTestId("delta-calc-value-a").textContent).toBe("10,000,000원");
    expect(screen.getByTestId("delta-calc-derived-a").textContent).toBe("10,000,000");
    expect(screen.getByTestId("valuation-delta-row-delta-a").textContent).toBe("100,000");
    expect(screen.getByTestId("delta-calc-nofloor-a").textContent).toContain("§58②");
    expect(screen.queryByTestId("delta-basis-a-market")).toBeNull();
    expect(screen.queryByTestId("delta-floor-error-a")).toBeNull();
  });

  it("사채: 부채 계정 목록 · 계산을 고르면 「현재가치 할인」이 잠기고, 할인을 쓰면 「평가액 계산」이 잠긴다", () => {
    const { unmount } = render(<Harness initial={[liability()]} />);
    fireEvent.click(screen.getByTestId("delta-calc-open-l"));
    expect(kinds("l")).toEqual(["", "bond", "loan", "presale_income", "fx_liability"]);
    pick("l", "bond");
    fireEvent.change(screen.getByTestId("delta-calc-principal"), { target: { value: "5000000" } });
    expect(screen.getByTestId("valuation-delta-liability-total").textContent).toBe("350,000");
    expect(screen.getByTestId("payable-pv-open-l")).toHaveProperty("disabled", true);
    unmount();
    render(<Harness initial={[liability({ valuationMethod: "deemed_5y", payablePrincipal: 1 })]} />);
    expect(screen.getByTestId("delta-calc-open-l")).toHaveProperty("disabled", true);
    expect(screen.getByTestId("payable-pv-open-l")).toHaveProperty("disabled", false);
  });

  it("외화: 소수점을 한 글자씩 입력해도 지워지지 않는다", () => {
    render(<Harness initial={[asset({ calc: { kind: "fx_asset", foreignAmount: 100 } })]} />);
    fireEvent.click(screen.getByTestId("delta-calc-open-a"));
    const rate = screen.getByTestId("delta-calc-exchangeRate") as HTMLInputElement;
    for (const v of ["1300", "1300.", "1300.5"]) {
      fireEvent.change(rate, { target: { value: v } });
      expect(rate.value.replace(",", "")).toBe(v);
    }
    expect(latest[0].calc?.exchangeRate).toBe(1300.5);
  });

  it("토지: 장부가액 하한 칸이 보이고 적용액은 장부가액 · 계산 평가액을 함께 밝힌다", () => {
    render(<Harness initial={[asset({ calc: { kind: "land", unitPrice: 1_000, area: 100 }, bookFloor: { statutoryBookAmount: 500_000, justification: "not_justified" } })]} />);
    expect(screen.getByTestId("delta-calc-derived-a").textContent).toBe("100,000");
    expect(screen.getByTestId("delta-floor-applied-a").textContent).toContain("계산 평가액 100,000원");
  });

  it("「직접 입력」으로 되돌리면 계산 입력을 지우기 전에 확인한다", () => {
    render(<Harness initial={[asset({ calc: { kind: "deposit", principal: 1 } })]} />);
    fireEvent.click(screen.getByTestId("delta-calc-open-a"));
    pick("a", "");
    expect(latest[0].calc).toBeDefined();
    fireEvent.click(screen.getByRole("button", { name: "지우고 직접 입력" }));
    expect(latest[0].calc).toBeUndefined();
  });

  it("계산이 끝나지 않은 행의 차액(−장부)은 총액 칸으로 옮기지 않고 확인창이 알린다", () => {
    render(
      <Harness
        initial={[
          asset({ calc: { kind: "receivable", principal: 10_000_000 } }),
          asset({ rowId: "b", bookAmount: 100_000_000, calc: { kind: "land" } }),
          liability({ calc: { kind: "bond" } }),
        ]}
      />,
    );
    fireEvent.click(screen.getAllByRole("switch")[0]);
    expect(screen.getByText(/총액 칸이 100,000원으로.*끝나지 않은 2행의 차액은/)).toBeTruthy();
    fireEvent.click(screen.getByRole("button", { name: "삭제하고 총액 모드로" }));
    expect(carried).toBe(100_000);
  });

  it("계산 입력만 있는 행도 행 모드를 끌 때 폐기 확인을 거친다", () => {
    render(<Harness initial={[asset({ accountName: "", bookAmount: 0, calc: { kind: "deposit", principal: 1 } })]} />);
    fireEvent.click(screen.getAllByRole("switch")[0]);
    expect(screen.getByText("행 단위 입력을 폐기할까요?")).toBeTruthy();
    expect(latest).toHaveLength(1);
  });
});
