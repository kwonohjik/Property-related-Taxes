/**
 * PR-0c anchor — 순자산 ③ 유보금액 행 단위 입력 위젯(ReserveRowsInput)·입력표 미리보기·별지 제2쪽.
 * 설계: docs/02-design/features/unlisted-stock-pdf-auto-valuation.ui.design.md §3
 *
 * - 행이 있으면 ③ 칸은 잠기고 「포함」 행 합(엔진 resolveCorpTaxReserved)을 보인다 · ⑧ 소계도 그 값으로
 * - 별지 제2쪽 ③ = 같은 값 + 부속 명세표 · 행이 없으면 명세표 없음(현행 표시)
 * - 토글 ON = 빈 행 1개(처리 미선택) · 실제 입력이 있는 OFF = 확인 뒤 ③ 산입액을 총액 칸으로 한 번에 이월
 */
import { describe, it, expect, afterEach, vi } from "vitest";
import { render, screen, cleanup, fireEvent, within } from "@testing-library/react";
import { NetAssetCalculationTable } from "@/components/calc/inheritance/unlisted-stock-v2/NetAssetCalculationTable";
import { Page2NetAssetTable } from "@/components/calc/inheritance/unlisted-stock-v2/besshi/Page2NetAssetTable";
import type { UnlistedNetAssetCalculation } from "@/lib/tax-engine/types/unlisted-stock-valuation.types";
import { caseK, caseKReservedRows } from "../tax-engine/_helpers/unlisted-case-k.fixture";
import { radioValues, checkedRadioValue } from "./_helpers/radio-values";

afterEach(cleanup);

/** 사례 K — ③ 총액 칸 0 + 제50호(을) 6행 */
const withRows = (): UnlistedNetAssetCalculation => ({
  ...caseK().netAssetValueRaw,
  corpTaxReservedAmount: 0,
  corpTaxReservedRows: caseKReservedRows(),
});

const reserveSwitch = () => within(screen.getByTestId("reserve-rows-toggle")).getByRole("switch");

function renderInput(raw: UnlistedNetAssetCalculation) {
  const onChange = vi.fn();
  const view = render(<NetAssetCalculationTable netAssetValueRaw={raw} onChange={onChange} evaluationDate="2025-03-20" />);
  return { onChange, container: view.container };
}

describe("③ 유보금액 행 단위 입력 (PR-0c)", () => {
  it("[UI-CR-1] 행 있음 → 토글 ON(데이터 파생) · ③ 칸 잠김 265,465,336 · ⑧ 소계 55,586,360,723(교재)", () => {
    renderInput(withRows());
    expect(reserveSwitch()).toHaveAttribute("aria-checked", "true");
    const cell = screen.getByTestId("net-asset-corpTaxReservedAmount") as HTMLInputElement;
    expect(cell.disabled).toBe(true);
    expect(cell.value).toBe("265,465,336");
    expect(screen.getByText("⑧ 자산총액 소계").parentElement?.textContent).toContain("55,586,360,723원");
    expect(screen.getByTestId("reserve-rows-total").textContent).toBe("1,501,396,038원");
    expect(screen.getByTestId("reserve-rows-excluded").textContent).toBe("1,235,930,702원");
    expect(screen.getByTestId("reserve-rows-amount").textContent).toBe("265,465,336원");
  });

  it("[UI-CR-2] 처리 라디오 값 = ㉠·㉡·㉢·포함 4값 · 행 값 반영", () => {
    const { container } = renderInput(withRows());
    expect(radioValues(container, "reserve-treatment-r-3")).toEqual([
      "excluded_insurance_reserve",
      "excluded_allowance",
      "excluded_valued_asset",
      "included",
    ]);
    expect(checkedRadioValue(container, "reserve-treatment-r-3")).toBe("included");
    expect(checkedRadioValue(container, "reserve-treatment-r-1")).toBe("excluded_valued_asset");
  });

  it("[UI-CR-3] 처리를 바꾸면 그 행의 treatment만 바뀐다", () => {
    const { onChange } = renderInput(withRows());
    fireEvent.click(screen.getByTestId("reserve-row-treatment-r-1-included"));
    const next = onChange.mock.calls[0][0] as UnlistedNetAssetCalculation;
    expect(next.corpTaxReservedRows?.[0]).toMatchObject({ rowId: "r-1", treatment: "included" });
    expect(next.corpTaxReservedRows?.[2].treatment).toBe("included");
  });

  it("[UI-CR-4] 행 없음 → 토글 OFF · ③ 칸 입력 가능 · ON 하면 빈 행 1개(처리 미선택) · 총액 칸 그대로", () => {
    const raw = { ...caseK().netAssetValueRaw };
    const { onChange } = renderInput(raw);
    const sw = reserveSwitch();
    expect(sw).toHaveAttribute("aria-checked", "false");
    expect((screen.getByTestId("net-asset-corpTaxReservedAmount") as HTMLInputElement).disabled).toBe(false);
    fireEvent.click(sw);
    const next = onChange.mock.calls[0][0] as UnlistedNetAssetCalculation;
    expect(next.corpTaxReservedRows).toHaveLength(1);
    expect(next.corpTaxReservedRows?.[0]).toMatchObject({ accountName: "", endingBalance: 0 });
    expect(next.corpTaxReservedRows?.[0].treatment).toBeUndefined();
    expect(next.corpTaxReservedAmount).toBe(265_465_336);
  });

  it("[UI-CR-5] 입력 있는 행을 OFF → 확인 뒤 한 번에: 행 비움 + ③ 산입액 265,465,336 이월", () => {
    const { onChange } = renderInput(withRows());
    fireEvent.click(reserveSwitch());
    expect(onChange).not.toHaveBeenCalled();
    fireEvent.click(screen.getByRole("button", { name: "삭제하고 총액 모드로" }));
    expect(onChange).toHaveBeenCalledTimes(1);
    const next = onChange.mock.calls[0][0] as UnlistedNetAssetCalculation;
    expect(next.corpTaxReservedRows).toBeUndefined();
    expect(next.corpTaxReservedAmount).toBe(265_465_336);
  });

  it("[UI-CR-6] 처리 미선택 행 → ⑧과 같은 문구로 오류 표시", () => {
    const raw = withRows();
    raw.corpTaxReservedRows = [{ rowId: "x", accountName: "미확정비용", endingBalance: 1 }];
    renderInput(raw);
    expect(screen.getByTestId("reserve-rows-error").textContent).toContain("③에서 빼는 유보인지");
  });
});

describe("별지 제2쪽 ③ — 행 단위 입력 (PR-0c)", () => {
  it("[UI-CR-7] ③ = 265,465,336 · 참조열 「행 명세 참조」 · ⑧ 55,586,360,723 · 부속 명세표", () => {
    render(<Page2NetAssetTable raw={withRows()} netAssetTotal={0} goodwillFinal={0} evaluationDate="2025-03-20" />);
    const row3 = screen.getByTestId("p2-③");
    expect(row3.textContent).toContain("265,465,336");
    expect(row3.textContent).toContain("아래 ③ 유보금액 행 명세 참조");
    expect(screen.getByTestId("p2-⑧").textContent).toContain("55,586,360,723");
    const spec = screen.getByTestId("p2-reserve-rows");
    expect(within(spec).getByTestId("p2-reserve-total").textContent).toBe("1,501,396,038");
    expect(within(spec).getByTestId("p2-reserve-amount").textContent).toBe("265,465,336");
    expect(within(spec).getByTestId("p2-reserve-row-r-6").textContent).toContain("△145,753,000");
  });

  it("[UI-CR-8] 행 없음 → 명세표 없음 · ③ = 총액 칸 · 참조열 빈칸(현행 표시)", () => {
    render(<Page2NetAssetTable raw={caseK().netAssetValueRaw} netAssetTotal={0} goodwillFinal={0} evaluationDate="2025-03-20" />);
    expect(screen.queryByTestId("p2-reserve-rows")).toBeNull();
    expect(screen.getByTestId("p2-③").textContent).toContain("265,465,336");
    expect(screen.getByTestId("p2-③").textContent).not.toContain("명세");
  });
});
