/**
 * PR-0b anchor — 평가차액 자산 행의 평가 방법(D-10) + §55① 후단 장부가액 하한 위젯.
 * 설계: docs/02-design/features/unlisted-stock-pdf-auto-valuation.ui.design.md §2
 *
 * - 새 자산 행 = 평가 방법 미선택(unset) · 부채 행에는 붙지 않는다
 * - 행 차액·① 합계·적용액은 엔진 resolveEvaluationDelta의 행 값(입력 평가액 칸은 그대로)
 * - 평가기준일 < 2004.1.1.이면 §55① 장부가액·정당한 사유 칸을 숨긴다
 * - 「재무상태표 금액과 같음」은 누를 때만 복사 · 보충적이 아닌 방법을 고르면 하한 입력을 지운다
 */
import { describe, it, expect, afterEach, vi } from "vitest";
import { render, screen, cleanup, fireEvent } from "@testing-library/react";
import { ValuationDeltaTable } from "@/components/calc/inheritance/unlisted-stock-v2/ValuationDeltaTable";
import type { EvaluationDeltaRow } from "@/lib/tax-engine/property-valuation/evaluation-delta";
import { radioValues, checkedRadioValue } from "./_helpers/radio-values";

afterEach(cleanup);

const supp: EvaluationDeltaRow = {
  rowId: "a1",
  category: "asset",
  accountName: "건물2",
  evaluationAmount: 1_424_332_768,
  bookAmount: 1_500_000_000,
  assetValuationBasis: "supplementary",
  bookFloor: { statutoryBookAmount: 1_595_857_607, justification: "not_justified" },
};

function renderTable(rows: EvaluationDeltaRow[], evaluationDate: string | undefined = "2025-03-20") {
  const onRowsChange = vi.fn();
  const view = render(
    <ValuationDeltaTable
      evaluationDeltaRows={rows}
      fallbackAssetValuationDelta={0}
      onRowsChange={onRowsChange}
      onDiscardToTotal={() => {}}
      evaluationDate={evaluationDate}
    />,
  );
  return { onRowsChange, container: view.container };
}

describe("평가차액 자산 행 — 평가 방법·§55① 장부가액 하한 (PR-0b)", () => {
  it("[UI-BF-1] 새 자산 행은 평가 방법 미선택(unset) · 새 부채 행에는 속성 없음", () => {
    const { onRowsChange } = renderTable([supp]);
    fireEvent.click(screen.getByRole("button", { name: "+ 자산 행 추가" }));
    const assetAdded = onRowsChange.mock.calls[0][0] as EvaluationDeltaRow[];
    expect(assetAdded[1]).toMatchObject({ category: "asset", assetValuationBasis: "unset" });
    fireEvent.click(screen.getByRole("button", { name: "+ 부채 행 추가" }));
    const liabilityAdded = onRowsChange.mock.calls[1][0] as EvaluationDeltaRow[];
    expect(liabilityAdded[1].category).toBe("liability");
    expect(liabilityAdded[1].assetValuationBasis).toBeUndefined();
  });

  it("[UI-BF-2] 평가 방법 라디오 값 = supplementary·market·other · 선택값 반영", () => {
    const { container } = renderTable([supp]);
    expect(radioValues(container, "delta-basis-a1")).toEqual(["supplementary", "market", "other"]);
    expect(checkedRadioValue(container, "delta-basis-a1")).toBe("supplementary");
    expect(radioValues(container, "delta-floor-reason-a1")).toEqual(["justified", "not_justified"]);
    expect(checkedRadioValue(container, "delta-floor-reason-a1")).toBe("not_justified");
  });

  it("[UI-BF-3] 사유 없음 → 적용액 1,595,857,607 · 행 차액·① 합계 = 장부가액 − 재무상태표 금액 95,857,607", () => {
    renderTable([supp]);
    expect(screen.getByTestId("delta-floor-applied-a1").textContent).toContain("1,595,857,607");
    expect(screen.getByTestId("delta-floor-applied-a1").textContent).toContain("1,424,332,768");
    expect(screen.getByTestId("valuation-delta-asset-total").textContent?.trim()).toBe("95,857,607");
    expect(screen.getByTestId("valuation-delta-row-delta-a1").textContent?.trim()).toBe("95,857,607");
  });

  it("[UI-BF-4] 사유 있음 → 적용액 줄 없음 · ① 합계 = 입력 평가액 기준 △75,667,232", () => {
    renderTable([{ ...supp, bookFloor: { ...supp.bookFloor, justification: "justified" } }]);
    expect(screen.queryByTestId("delta-floor-applied-a1")).toBeNull();
    expect(screen.getByTestId("valuation-delta-asset-total").textContent?.trim()).toBe("△75,667,232");
  });

  it("[UI-BF-5] 평가기준일 2003-12-31 → §55① 장부가액·사유 칸 숨김 · 하한 없음", () => {
    const { container } = renderTable([supp], "2003-12-31");
    expect(screen.queryByTestId("delta-floor-statutory-book-a1")).toBeNull();
    expect(radioValues(container, "delta-floor-reason-a1")).toEqual([]);
    expect(screen.getByTestId("valuation-delta-asset-total").textContent?.trim()).toBe("△75,667,232");
  });

  it("[UI-BF-6] 「재무상태표 금액과 같음」 → statutoryBookAmount = 재무상태표 금액(사유 보존)", () => {
    const { onRowsChange } = renderTable([{ ...supp, bookFloor: { justification: "not_justified" } }]);
    fireEvent.click(screen.getByTestId("delta-floor-copy-book-a1"));
    expect((onRowsChange.mock.calls[0][0] as EvaluationDeltaRow[])[0].bookFloor).toEqual({
      statutoryBookAmount: 1_500_000_000,
      justification: "not_justified",
    });
  });

  it("[UI-BF-7] 시가로 바꾸면 하한 입력을 지운다 · 미선택·장부가액 미입력은 ⑧ 문구를 행에 보인다", () => {
    const { onRowsChange } = renderTable([supp]);
    fireEvent.click(screen.getByTestId("delta-basis-a1-market"));
    expect((onRowsChange.mock.calls[0][0] as EvaluationDeltaRow[])[0]).toMatchObject({
      assetValuationBasis: "market",
      bookFloor: undefined,
    });
    cleanup();
    renderTable([{ ...supp, rowId: "u1", assetValuationBasis: "unset", bookFloor: undefined }]);
    expect(screen.getByTestId("delta-floor-error-u1").textContent).toContain("평가 방법");
    cleanup();
    renderTable([{ ...supp, rowId: "s1", bookFloor: {} }]);
    expect(screen.getByTestId("delta-floor-error-s1").textContent).toContain("§55① 장부가액");
  });

  it("[UI-BF-8] 이전 저장 행(평가 방법 속성 없음)은 하한 없이 계산 · 안내 caption", () => {
    renderTable([{ ...supp, assetValuationBasis: undefined }]);
    expect(screen.getByTestId("delta-basis-legacy-a1")).toBeTruthy();
    expect(screen.getByTestId("valuation-delta-asset-total").textContent?.trim()).toBe("△75,667,232");
  });
});

describe("별지 제4쪽 — 장부가액 하한 부기 (PR-0b ⑦)", () => {
  it("[UI-BF-9] 하한 적용 행만 「입력 평가액 → 장부가액」 한 줄 · 평가액 칸은 적용액", async () => {
    const { Page4ValuationDeltaTable } = await import(
      "@/components/calc/inheritance/unlisted-stock-v2/besshi/Page4ValuationDeltaTable"
    );
    const raw = (rows: EvaluationDeltaRow[]) => ({ assetValuationDelta: 0, evaluationDeltaRows: rows }) as never;
    render(<Page4ValuationDeltaTable raw={raw([supp])} evaluationDate="2025-03-20" />);
    expect(screen.getByTestId("p4-book-floor-note").textContent).toBe(
      "※ 장부가액 하한 적용(상증령 §55① 후단 — 정당한 사유 없음): 「건물2」 입력 평가액 1,424,332,768원 → 장부가액 1,595,857,607원",
    );
    expect(screen.getByTestId("p4-①").parentElement?.textContent).toContain("1,595,857,607");
    cleanup();
    render(
      <Page4ValuationDeltaTable
        raw={raw([{ ...supp, bookFloor: { ...supp.bookFloor, justification: "justified" } }])}
        evaluationDate="2025-03-20"
      />,
    );
    expect(screen.queryByTestId("p4-book-floor-note")).toBeNull();
  });
});
