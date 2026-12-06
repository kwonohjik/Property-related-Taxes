/**
 * 부채 평가차액 행 현가할인(상증령 §58② 입회금·보증금 등 채무가액) 입력 검증 — ⑧·⑫ 공용 leaf.
 * ⑧ `validateUnlistedStockV2`(inheritance-validate-unlisted.ts)와 ⑫ `unlistedStockValuationInputSchema`
 * superRefine이 같은 함수·같은 문구로 막는다. 평가기준일은 호출자가 정한다(⑧: V2 평가기준일 → 상속개시일·증여일 fallback,
 * ⑫: 필수 `evaluationDate`).
 */
import type { EvaluationDeltaRow } from "@/lib/tax-engine/property-valuation/evaluation-delta";
import {
  isBeforePayableDiscountStart,
  isPayablePvMethod,
  PAYABLE_BEFORE_START_MESSAGE,
  PAYABLE_NO_DATE_MESSAGE,
} from "@/lib/tax-engine/property-valuation-payable";

export interface PayablePvIssue {
  field: "valuationMethod" | "payableSchedule" | "payablePrincipal";
  message: string;
}

/** 행 하나의 문제 — 없으면 null. `valuationDateISO`는 YYYY-MM-DD 또는 미입력 */
export function payablePvIssue(row: EvaluationDeltaRow, valuationDateISO?: string): PayablePvIssue | null {
  if (!isPayablePvMethod(row.valuationMethod)) return null;
  if (row.category !== "liability") {
    return { field: "valuationMethod", message: "현재가치 할인은 부채 행에서만 쓸 수 있습니다." };
  }
  if (!valuationDateISO) return { field: "valuationMethod", message: PAYABLE_NO_DATE_MESSAGE };
  if (isBeforePayableDiscountStart(valuationDateISO)) {
    return { field: "valuationMethod", message: PAYABLE_BEFORE_START_MESSAGE };
  }
  if (row.valuationMethod === "deemed_5y") {
    return (row.payablePrincipal ?? 0) > 0
      ? null
      : { field: "payablePrincipal", message: "회수기간 미정 입회금·보증금의 원본 가액을 입력하세요." };
  }
  const schedule = row.payableSchedule ?? [];
  if (schedule.length === 0) {
    return { field: "payableSchedule", message: "연도별 상환금액을 1건 이상 입력하세요." };
  }
  if (schedule.some((s) => !s.repayDate || !(s.amount > 0))) {
    return { field: "payableSchedule", message: "상환 일정마다 상환일과 상환금액(1원 이상)을 입력하세요." };
  }
  return null;
}

/** ⑧ 메시지 — 행 목록에서 첫 문제 */
export function validatePayablePvRows(
  rows: readonly EvaluationDeltaRow[] | undefined,
  valuationDateISO: string | undefined,
  itemName: string,
): string | null {
  for (const row of rows ?? []) {
    const issue = payablePvIssue(row, valuationDateISO);
    if (issue) return `비상장주식 "${itemName}" — 부채 평가차액 "${row.accountName}": ${issue.message}`;
  }
  return null;
}
