import { describe, it, expect } from "vitest";
import {
  resolveEvaluationDelta,
  type EvaluationDeltaRow,
  type BookFloorSpec,
  type AssetValuationBasis,
} from "@/lib/tax-engine/property-valuation/evaluation-delta";
import { TaxCalculationError } from "@/lib/tax-engine/tax-errors";

/**
 * PR-0b — §55① 후단 장부가액 하한 적용 규칙(엔진 설계 §4.2 표 전 행).
 * 평가액 700 · 재무상태표 금액 900 · §55① 장부가액 1,000(재무상태표 금액과 다르게 — 하한 기준은 §55① 장부가액)
 */
const DATE = "2025-03-20";
const row = (basis: AssetValuationBasis | undefined, bookFloor?: BookFloorSpec, evaluationAmount = 700): EvaluationDeltaRow => ({
  rowId: "a1",
  category: "asset",
  accountName: "건물",
  evaluationAmount,
  bookAmount: 900,
  assetValuationBasis: basis,
  bookFloor,
});
const resolve = (r: EvaluationDeltaRow, valuationDate: string | Date | undefined = DATE, strict = false) =>
  resolveEvaluationDelta({ assetDeltaRows: [r], valuationDate, strict });

describe("§55① 후단 장부가액 하한 — 행 단위 적용 (PR-0b)", () => {
  it("[BF-1] 평가 방법 미입력(이전 저장 행) = 현행 — 하한 없음", () => {
    const res = resolve(row(undefined, { statutoryBookAmount: 1_000, justification: "not_justified" }));
    expect(res.assetDelta).toBe(-200);
    expect(res.assetRows[0].bookFloorApplied).toBeUndefined();
  });

  it("[BF-2] 시가·기타·미선택 = 하한 없음", () => {
    for (const basis of ["market", "other", "unset"] as const) {
      expect(resolve(row(basis, { statutoryBookAmount: 1_000, justification: "not_justified" })).assetDelta).toBe(-200);
    }
  });

  it("[BF-3] 보충적 · 평가액 < §55① 장부가액 · 사유 없음 → 장부가액 1,000(재무상태표 900 아님)", () => {
    const res = resolve(row("supplementary", { statutoryBookAmount: 1_000, justification: "not_justified" }));
    expect(res.assetDelta).toBe(100);
    expect(res.assetRows[0]).toMatchObject({
      evaluationAmount: 1_000,
      delta: 100,
      bookFloorApplied: true,
      enteredEvaluationAmount: 700,
    });
  });

  it("[BF-4] 보충적 · 사유 있음 → 평가액 그대로", () => {
    const res = resolve(row("supplementary", { statutoryBookAmount: 1_000, justification: "justified" }));
    expect(res.assetDelta).toBe(-200);
    expect(res.assetRows[0].bookFloorApplied).toBeUndefined();
  });

  it("[BF-5] 보충적 · 사유 미선택(⑧·⑫가 막는 입력) → 「없음」과 같게 장부가액", () => {
    expect(resolve(row("supplementary", { statutoryBookAmount: 1_000 })).assetDelta).toBe(100);
  });

  it("[BF-6] 보충적 · 평가액 ≥ §55① 장부가액 → 평가액 그대로(사유 무관)", () => {
    const res = resolve(row("supplementary", { statutoryBookAmount: 1_000, justification: "not_justified" }, 1_000));
    expect(res.assetDelta).toBe(100);
    expect(res.assetRows[0].bookFloorApplied).toBeUndefined();
  });

  it("[BF-7] 보충적 · §55① 장부가액 미입력 — 표시는 입력 그대로(재무상태표 금액으로 대신하지 않음) · 엔진 strict는 throw", () => {
    expect(resolve(row("supplementary", { justification: "not_justified" })).assetDelta).toBe(-200);
    expect(() => resolve(row("supplementary", { justification: "not_justified" }), DATE, true)).toThrow(TaxCalculationError);
  });

  it("[BF-8] 평가기준일 2003.12.31.(후단 시행 전) → 하한 없음 · strict도 throw 안 함 / 2004.1.1. → 하한", () => {
    const r = row("supplementary", { statutoryBookAmount: 1_000, justification: "not_justified" });
    expect(resolve(r, "2003-12-31").assetDelta).toBe(-200);
    expect(() => resolve(row("supplementary", {}), "2003-12-31", true)).not.toThrow();
    expect(resolve(r, "2004-01-01").assetDelta).toBe(100);
    expect(resolve(r, new Date("2004-01-01")).assetDelta).toBe(100);
  });

  it("[BF-9] 평가기준일 모름 → 현행 규정(하한)", () => {
    expect(resolve(row("supplementary", { statutoryBookAmount: 1_000, justification: "not_justified" }), undefined).assetDelta).toBe(100);
  });

  it("[BF-10] 부채 행에는 걸지 않는다", () => {
    const liability: EvaluationDeltaRow = {
      ...row("supplementary", { statutoryBookAmount: 1_000, justification: "not_justified" }),
      category: "liability",
    };
    const res = resolveEvaluationDelta({ liabilityDeltaRows: [liability], valuationDate: DATE });
    expect(res.liabilityDelta).toBe(-200);
  });

  it("[BF-11] 행 단위 — 같은 자산을 합계 한 줄로 합치면 하한이 사라진다(필지별로 나눠야 한다)", () => {
    const parcels = [
      { ...row("supplementary", { statutoryBookAmount: 1_000, justification: "not_justified" }, 700), rowId: "p1" },
      { ...row("supplementary", { statutoryBookAmount: 1_000, justification: "not_justified" }, 1_500), rowId: "p2" },
    ];
    expect(resolveEvaluationDelta({ assetDeltaRows: parcels, valuationDate: DATE }).assetDelta).toBe(1_000 + 1_500 - 1_800);
    const merged = row("supplementary", { statutoryBookAmount: 2_000, justification: "not_justified" }, 2_200);
    expect(resolveEvaluationDelta({ assetDeltaRows: [{ ...merged, bookAmount: 1_800 }], valuationDate: DATE }).assetDelta).toBe(400);
  });
});
