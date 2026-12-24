/**
 * 평가차액 자산 행의 평가 방법(D-10)·§55① 후단 장부가액 하한 입력 검증 — ⑧·⑫ 공용 leaf.
 * ⑧ `validateUnlistedStockV2`·도구 빌더 `buildStockValuationResult`와 ⑫ `unlistedStockValuationInputSchema`
 * superRefine이 같은 함수·같은 문구로 막는다(`payable-pv-validate.ts`와 같은 모양).
 * 평가기준일은 호출자가 정한다. 모르면 현행 규정(하한 있음)으로 본다 — 엔진 `withBookFloor`와 같다.
 */
import {
  BOOK_FLOOR_AMOUNT_MISSING_MESSAGE,
  effectiveAssetBasis,
  isBookFloorRow,
  type EvaluationDeltaRow,
} from "@/lib/tax-engine/property-valuation/evaluation-delta";
import { evaluateAccountCalc } from "@/lib/tax-engine/property-valuation/account-valuation";
import { hasSection55BookFloorRule } from "@/lib/tax-engine/property-valuation/section-55-book-floor-era";
import { parseISO } from "@/lib/tax-engine/utc-date";

export interface BookFloorIssue {
  field: "assetValuationBasis" | "bookFloor";
  message: string;
}

export const ASSET_VALUATION_BASIS_UNSET_MESSAGE =
  "평가 방법(보충적 §60③·§66 / 시가 / 기타)을 고르세요. 보충적이면 장부가액 하한(상증령 §55① 후단)을 따집니다.";
export const BOOK_FLOOR_JUSTIFICATION_MISSING_MESSAGE =
  "평가액이 §55① 장부가액보다 적습니다 — 장부가액보다 적은 정당한 사유가 있는지 고르세요.";
const LIABILITY_BASIS_MESSAGE = "평가 방법·장부가액 하한은 자산 행에서만 씁니다.";

/** 행 하나의 문제 — 없으면 null. `valuationDateISO`는 YYYY-MM-DD 또는 미입력 */
export function bookFloorIssue(row: EvaluationDeltaRow, valuationDateISO?: string): BookFloorIssue | null {
  if (row.category !== "asset") {
    return row.assetValuationBasis !== undefined || row.bookFloor !== undefined
      ? { field: "assetValuationBasis", message: LIABILITY_BASIS_MESSAGE }
      : null;
  }
  if (effectiveAssetBasis(row) === "unset") {
    return { field: "assetValuationBasis", message: ASSET_VALUATION_BASIS_UNSET_MESSAGE };
  }
  if (!isBookFloorRow(row)) return null;
  // 2004.1.1. 전 평가기준일은 후단이 없다 — 화면도 두 칸을 숨긴다(남은 값은 엔진이 쓰지 않는다)
  if (!hasSection55BookFloorRule(valuationDateISO ? parseISO(valuationDateISO) : undefined)) return null;
  // 계정 계산 행은 도출값과 비교한다. 입력이 모자라면 `accountCalcIssue`가 먼저 알린다
  const calculated = row.calc ? evaluateAccountCalc(row.calc, valuationDateISO) : undefined;
  if (calculated?.status === "incomplete") return null;
  const evaluationAmount = calculated?.value ?? row.evaluationAmount;
  const floor = row.bookFloor?.statutoryBookAmount;
  if (floor === undefined) return { field: "bookFloor", message: BOOK_FLOOR_AMOUNT_MISSING_MESSAGE };
  if (evaluationAmount < floor && row.bookFloor?.justification === undefined) {
    return { field: "bookFloor", message: BOOK_FLOOR_JUSTIFICATION_MISSING_MESSAGE };
  }
  return null;
}

/** ⑧ 메시지 — 행 목록에서 첫 문제 */
export function validateBookFloorRows(
  rows: readonly EvaluationDeltaRow[] | undefined,
  valuationDateISO: string | undefined,
  itemName: string,
): string | null {
  for (const row of rows ?? []) {
    const issue = bookFloorIssue(row, valuationDateISO);
    if (issue) {
      const side = row.category === "asset" ? "자산" : "부채";
      return `비상장주식 "${itemName}" — ${side} 평가차액 "${row.accountName}": ${issue.message}`;
    }
  }
  return null;
}
