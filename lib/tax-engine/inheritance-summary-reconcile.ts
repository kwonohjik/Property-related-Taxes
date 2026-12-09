/**
 * 상속세 요약 ↔ 배부표 정합 (영리법인 면제 §3의2② · §69 신고세액공제)
 *
 * docs/00-pm/inheritance-filing-credit-corporate-exemption.plan.md
 *
 * 목적: §69 신고세액공제를 배부표(상속인별 `Math.round` 합, PDF 책 1867)와 정확히 일치시킨다.
 *
 * **가드 — 배부표 §69 기준 합이 요약 §69 기준과 일치할 때만** per-heir round 합을 채택한다.
 *   요약 §69 기준 = (산출세액 + 할증) − §28 − §29 − §30 − 영리법인 면제(§3의2②) − §74 징수유예(§69①1호)
 *   배부표 §69 기준 = Σ (perHeir.preFilingCreditTax − culturalDeferralShare)
 *     (= 산출세액상당액 + 할증 − §28 − §29·§30 납부비율 안분 − 징수유예 상속인별 몫)
 *     §29·§30은 inheritance-allocation-other-credits.ts가 납세의무자 ⑬에서 빼므로 두 기준이 같다(2026-12-08 이전엔
 *     §29·§30이 있으면 항상 불일치해 요약 floor 값을 유지했다).
 *   두 기준이 같으면 차이는 floor(요약 단일) ↔ round 합(배부표)의 ±N원 정밀도뿐 → 배부표가 더 정밀.
 *   다르면 배부표가 §28(doneeId 누락)·할증(수유자 미플래그)·§29·§30을 요약과 다르게 모델링한 것이므로
 *   요약 단일값을 그대로 유지한다(회귀 방지). 이때 Σ⑮(납부의무자 행) ≠ 결정세액이면 경고 1줄(warning)을 낸다.
 *
 * finalTax는 요약 구성요소에서 §69만 교체해 재도출(배부표 computedTaxShare 분기 미사용).
 *
 * Pure Engine — DB 호출 없음, 순수 함수.
 */

import type { HeirAllocationResult } from "./types/inheritance-allocation-result.types";
import type { TaxCreditResult } from "./types/inheritance-tax-credit.types";

export interface SummaryCreditReconciliation {
  filingCredit: number;
  filingCreditBase: number;
  totalCredit: number;
  finalTax: number;
  /** 가드 미충족 시 화면 경고 1줄 — 배부표 ⑮(납부의무자 행) 합계 − 결정세액이 0이 아닐 때만 */
  warning?: string;
}

/** 가드 미충족 경고 — 금액은 Σ⑮ − 결정세액 직접 계산(§69 기준 차이가 아니다). */
function allocationFinalTaxGapWarning(gap: number): string {
  return (
    `상속인별 배부표 ⑮ 차감자진납부세액 합계가 결정세액보다 ${Math.abs(gap).toLocaleString("ko-KR")}원 ` +
    `${gap > 0 ? "많습니다" : "적습니다"} — 사전증여 수증자 지정·세대생략 대상 지정 등 원인 확인 필요(결정세액은 요약 계산 기준)`
  );
}

/**
 * 배부표 per-heir round 합으로 요약 §69·결정세액 정밀화 (가드 충족 시).
 *
 * @param allocation calcHeirAllocation 결과 (per-heir ⑬⑭ 포함)
 * @param credit     요약 credit 엔진 산출값 (§28·§29·§30·§69·기준·합계)
 * @param finalTax   STEP 12 결정세액 (영리법인 면제 차감 후)
 * @returns 정합된 값. 가드 미충족 시 요약 값 그대로 반환(무변경).
 */
export function reconcileSummaryWithAllocation(
  allocation: HeirAllocationResult,
  credit: TaxCreditResult,
  finalTax: number,
): SummaryCreditReconciliation {
  const summaryBase = credit.filingCreditBase ?? 0;
  const ph = Object.values(allocation.perHeir);
  // §69①1호 — 상속인별 징수유예 몫(culturalDeferralShare)도 기준에서 뺀다(요약 기준이 징수유예 전액을 빼므로).
  const allocBase = ph.reduce((s, h) => s + h.preFilingCreditTax - (h.culturalDeferralShare ?? 0), 0);

  const kept: SummaryCreditReconciliation = {
    filingCredit: credit.filingCredit,
    filingCreditBase: summaryBase,
    totalCredit: credit.totalCredit,
    finalTax,
  };
  // 가드: 배부표 §69 기준 ≠ 요약 §69 기준 → 배부표 미채택(요약 유지·회귀 방지). 조용히 두지 않고 Σ⑮ 차이를 알린다.
  if (allocBase !== summaryBase) {
    const gap = ph.filter((h) => h.isTaxPayer !== false).reduce((s, h) => s + h.finalTax, 0) - finalTax;
    return gap !== 0 ? { ...kept, warning: allocationFinalTaxGapWarning(gap) } : kept;
  }

  const allocFilingCredit = ph.reduce((s, h) => s + h.filingCredit, 0);
  const otherCredits = credit.foreignTaxCredit + credit.shortTermReinheritCredit;
  // §69만 per-heir round 합으로 교체, 결정세액은 그 차액(filingDelta)만 보정.
  const filingDelta = allocFilingCredit - credit.filingCredit;

  return {
    filingCredit: allocFilingCredit,
    filingCreditBase: allocBase,
    totalCredit: credit.giftTaxCredit + credit.specialTreatmentCredit + otherCredits + allocFilingCredit,
    finalTax: Math.max(0, finalTax - filingDelta),
  };
}
