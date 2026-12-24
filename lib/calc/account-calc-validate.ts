/**
 * 평가차액 행 계정과목별 계산 입력 검증 — ⑧·⑫·주식 평가 도구 공용 leaf(`book-floor-validate.ts`와 같은 모양).
 */
import { accountCalcSide, evaluateAccountCalc } from "@/lib/tax-engine/property-valuation/account-valuation";
import type { EvaluationDeltaRow } from "@/lib/tax-engine/property-valuation/evaluation-delta";
import { isPayablePvMethod } from "@/lib/tax-engine/property-valuation-payable";

export const ACCOUNT_CALC_SIDE_MESSAGE = "이 계정의 평가액 계산은 자산·부채 구분이 맞지 않습니다 — 계정 종류를 다시 고르세요.";
export const ACCOUNT_CALC_PV_CONFLICT_MESSAGE =
  "「평가액 계산」과 「현재가치 할인」을 함께 쓸 수 없습니다 — 둘 중 하나를 「직접 입력」으로 바꾸세요.";

/** 행 하나의 문제 — 없으면 null */
export function accountCalcIssue(row: EvaluationDeltaRow, valuationDateISO?: string): { message: string } | null {
  if (!row.calc) return null;
  if (accountCalcSide(row.calc.kind) !== row.category) return { message: ACCOUNT_CALC_SIDE_MESSAGE };
  if (isPayablePvMethod(row.valuationMethod)) return { message: ACCOUNT_CALC_PV_CONFLICT_MESSAGE };
  const out = evaluateAccountCalc(row.calc, valuationDateISO);
  return out.status === "incomplete" ? { message: out.message } : null;
}

/** ⑧ 메시지 — 행 목록에서 첫 문제 */
export function validateAccountCalcRows(
  rows: readonly EvaluationDeltaRow[] | undefined,
  valuationDateISO: string | undefined,
  itemName: string,
): string | null {
  for (const row of rows ?? []) {
    const issue = accountCalcIssue(row, valuationDateISO);
    if (issue) {
      return `비상장주식 "${itemName}" — ${row.category === "asset" ? "자산" : "부채"} 평가차액 "${row.accountName}": ${issue.message}`;
    }
  }
  return null;
}
