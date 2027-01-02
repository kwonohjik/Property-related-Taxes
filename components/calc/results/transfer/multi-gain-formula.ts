/**
 * 연간 합산 건별 상세의 「양도차익」 행 산식 — 여러 부분을 더한 자산은 엔진 단계가 부분마다 하나라 첫 부분의 산식이 잡힌다
 * (다필지 첫 필지 · 재개발 인가 전 분). 금액은 합계이므로 합산임을 적고, 부분별 금액은 아래 상세 카드가 보인다.
 */
import type { PerPropertyBreakdown } from "@/lib/tax-engine/transfer-tax-aggregate";

export function multiGainFormula(breakdown: Pick<PerPropertyBreakdown, "parcelDetails" | "redevelopmentDetail">, stepFormula: string | undefined): string | undefined {
  if (breakdown.parcelDetails?.length) return "필지별 합산";
  const redev = breakdown.redevelopmentDetail;
  if (redev && !redev.successorMemberApplied && redev.preApproval.gain !== redev.total.gain) return "인가 전 · 인가 후 · 청산금 분 합산 (소득세법 시행령 §166)";
  return stepFormula;
}
