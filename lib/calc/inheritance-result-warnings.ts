/**
 * 상속세 결과 화면 「주의 사항」 카드(·PDF 주의 사항)에 그릴 엔진 경고 — `result.warnings`에서
 * **같은 결과 화면의 다른 카드가 같은 문구를 그대로 그리는 것만** 뺀다.
 *
 * 배경: 2026-06-09 「주의 사항」 카드를 중복 표시 정리로 지웠는데(커밋 7ed60f8b8), 그 뒤 추가된 경고
 * (§3의2② 유증 면제 누락·배부표 ⑮ 합계 ≠ 결정세액·가산세 기준 ㊱ 포함 등)는 화면·PDF 어디에도 나오지 않았다.
 * 그래서 「뺄 것만 나열하고 나머지는 전부 그린다」 — 새 경고는 아무것도 하지 않아도 카드에 나온다.
 *
 * 빼는 것(문구가 그대로 다른 카드에 있다 — 술어는 그 카드의 렌더 술어와 같다):
 *  1. 재산 평가 경고 `valuationResults[].warnings` — 「재산 평가 내역」 카드가 항목별로 그린다(항상 렌더, 접힘).
 *  2. 징수유예 고지 `culturalHeritageDeferralDetail.notices` — 징수유예 카드(징수유예세액 > 0일 때만 렌더).
 *
 * 빼지 않는 것: 동거 10년 미달 경고 — 동거주택 카드는 배제 배지·일반 문장만 보이고 계산한 동거연수와
 * 「실제 동거기간을 확인하세요」는 보이지 않는다(CohabitDeductionDetailCard의 연수 행은 미배제 분기에만 있다).
 *
 * PDF는 같은 목록을 싣는다. PDF에는 재산 평가 내역·징수유예 카드가 없다 — 징수유예 고지는 PDF 징수유예 고지
 * (inheritance-cultural-deferral-notes.tsx)가 싣고, 재산 평가 경고는 이 수정 전과 같이 PDF에 없다.
 */
import type { InheritanceTaxResult } from "@/lib/tax-engine/types/inheritance-gift.types";

export function inheritanceWarningsShownElsewhere(result: InheritanceTaxResult): Set<string> {
  const shown = new Set<string>();
  for (const vr of result.valuationResults ?? []) for (const w of vr.warnings ?? []) shown.add(w);
  if ((result.culturalHeritageDeferredTax ?? 0) > 0) {
    for (const n of result.culturalHeritageDeferralDetail?.notices ?? []) shown.add(n);
  }
  return shown;
}

/** 「주의 사항」에 그릴 경고 — 다른 카드에 이미 있는 문구를 빼고, 같은 문구는 한 번만(엔진 순서 유지). */
export function inheritanceResidualWarnings(result: InheritanceTaxResult): string[] {
  const shown = inheritanceWarningsShownElsewhere(result);
  return [...new Set(result.warnings ?? [])].filter((w) => !shown.has(w));
}
