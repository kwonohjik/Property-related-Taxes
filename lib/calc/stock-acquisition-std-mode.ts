/**
 * 상장 환산 「기준시가 산정 방식」(폼 `acquisitionStdMode`) 술어 — ③·④·⑧·⑤가 함께 쓴다.
 *
 * | 값 | 양도 당시(분모) | 취득 당시(분자) |
 * |---|---|---|
 * | monthly_avg | 1개월 평균 | 1개월 평균 |
 * | halt_transfer_only | 보충평가(§165④) | 1개월 평균 |
 * | halt_transfer | 보충평가 | 보충평가 |
 */

import type { AcquisitionStdMode } from "@/lib/stores/calc-wizard-stock-form-types";

/** 양도일 거래정지·관리종목인 방식 — 분모가 §165④ 보충평가다 */
export function isTransferHaltMode(mode: AcquisitionStdMode): boolean {
  return mode === "halt_transfer" || mode === "halt_transfer_only";
}

/** 분자가 취득일 이전 1개월 종가평균인 방식 */
export function usesAcqMonthlyAvg(mode: AcquisitionStdMode): boolean {
  return mode === "monthly_avg" || mode === "halt_transfer_only";
}
