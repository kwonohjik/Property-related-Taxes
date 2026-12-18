/**
 * 증여세 결과 「주의 사항」(화면 카드 · PDF)에 그릴 엔진 경고 — 같은 문구는 한 번만(엔진 순서 유지).
 *
 * 엔진은 자산별 재산 평가 경고를 중복 제거 없이 이어 붙인다(기준시가 아파트 2건이면 같은 문구 2회 — 2026-12-18 실측).
 * 증여 결과 화면에는 평가 경고를 따로 그리는 카드가 없으므로(GiftValuationBasisCard는 vr.warnings를 그리지 않는다)
 * 상속(`inheritanceResidualWarnings`)과 달리 뺄 것은 없다.
 */
import type { GiftTaxResult } from "@/lib/tax-engine/types/inheritance-gift.types";

export function giftResultWarnings(result: GiftTaxResult): string[] {
  return [...new Set(result.warnings ?? [])];
}
