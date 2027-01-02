/**
 * 자본조정 한 행의 발생일·비율 검사 — ⑧ 1단계(분할)·2단계와 ⑫가 함께 쓴다.
 *
 * ④는 발생일이나 비율이 빈 행을 싣지 않으므로 ⑧이 막지 않으면 그 행이 빠진 세액이 나온다.
 * 취득일·양도일과의 비교는 입력 방식마다 기준일이 달라 2단계 검사에 둔다.
 */

import type { CapitalAdjustmentForm } from "@/lib/stores/calc-wizard-stock-store";
import type { StockValidationError } from "./stock-transfer-tax-validate";

const parseF = (v: string | undefined) => parseFloat((v ?? "").replace(/,/g, "")) || 0;

/** 감자 비율이 1 이상이면 남는 주식이 없다 */
export const isFullReduction = (type: string, ratio: number): boolean => type.startsWith("reduction_") && ratio >= 1;

export const fullReductionMessage = (index: number): string =>
  `자본조정 #${index + 1}: 감자비율은 1 미만이어야 합니다 (100% 감자는 청산)`;

export function capitalAdjustmentRowErrors(adj: CapitalAdjustmentForm, index: number): StockValidationError[] {
  const errors: StockValidationError[] = [];
  const ratio = parseF(adj.ratio);
  const push = (field: "ratio" | "eventDate", message: string) =>
    errors.push({ field: `capitalAdjustments[${index}].${field}`, message, severity: "error" });
  if (ratio <= 0) push("ratio", `자본조정 #${index + 1}: 비율은 0보다 커야 합니다`);
  if (isFullReduction(adj.type, ratio)) push("ratio", fullReductionMessage(index));
  if (!adj.eventDate?.trim()) push("eventDate", `자본조정 #${index + 1}: 발생일을 입력하세요`);
  return errors;
}
