/**
 * 신고서 항목 주석 — 추계 본문이라 차감하지 않은 자본적지출·양도비(「소득세법」 §97②2호 · 시행령 §163⑥).
 * 단건 신고서(`buildRows`)와 합산 신고서(`buildAggregateRows`)가 같은 문장을 쓴다.
 */
import { parcelNotDeductedExpense } from "./parcel-acq-text";
import type { PerPropertyBreakdown } from "@/lib/tax-engine/types/transfer-aggregate.types";

export const lumpDeductionNote = (amount: number, of = "") =>
  `${of}자본적지출·양도비 ${amount.toLocaleString("ko-KR")}은 필요경비개산공제로 갈음되어 차감되지 않습니다 (소득세법 시행령 §163⑥)`;

/** 다필지의 환산 필지 고지 — 없으면 `undefined` */
export function parcelLumpDeductionNote(parcels: PerPropertyBreakdown["parcelDetails"]): string | undefined {
  const amount = parcelNotDeductedExpense(parcels);
  return amount > 0 ? lumpDeductionNote(amount, "환산 필지의 ") : undefined;
}

/** 합산 신고서 자산 열의 고지 — 금액은 엔진 echo 그대로다. */
export function propertyLumpDeductionNote(p: PerPropertyBreakdown): string | undefined {
  const amount = p.filingDisplay?.notDeductedExpense ?? 0;
  return amount > 0 ? lumpDeductionNote(amount) : parcelLumpDeductionNote(p.parcelDetails);
}
