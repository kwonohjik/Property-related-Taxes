/**
 * 상속세 요약 ↔ 배부표 정합 (영리법인 면제 §3의2① · §69 신고세액공제)
 *
 * docs/00-pm/inheritance-filing-credit-corporate-exemption.plan.md
 *
 * §69①은 신고 1건의 총액 × 율이다. 교재(상속세 계산 사례, 피상속인 문00) 책 1867쪽 = 총액 × 3% 원 미만 반올림,
 *   책 1859쪽 표 ⑭ = 그 총액의 상속인별 배분. 요약(calcFilingCredit roundHalfUp)과 배부표(inheritance-allocation-filing-credit.ts
 *   최대잔여법)가 같은 방식으로 같은 기준의 총액을 내므로, 가드 충족 시 Σ⑭ = 요약 §69이고 보정액(filingDelta)은 0이다
 *   (2026-12-09 이전에는 상속인별 반올림 합을 채택해 요약 §69가 총액 반올림과 ±1~2원 달랐다 — RO2612 별건 1).
 *
 * **가드 — 배부표 §69 기준 합이 요약 §69 기준과 일치할 때만** 배부표 Σ⑭를 채택한다.
 *   요약 §69 기준 = (산출세액 + 할증) − §28 − §29 − §30 − 영리법인 면제(§3의2①) − §74 징수유예(§69①1호)
 *   배부표 §69 기준 = Σ (perHeir.preFilingCreditTax − culturalDeferralShare)
 *     (= 산출세액상당액 + 할증 − §28 − §29·§30 납부비율 안분 − 징수유예 상속인별 몫)
 *     §29·§30은 inheritance-allocation-other-credits.ts가 납세의무자 ⑬에서 빼므로 두 기준이 같다(2026-12-08 이전엔
 *     §29·§30이 있으면 항상 불일치해 요약 값을 유지했다).
 *   다르면 배부표가 §28(doneeId 누락)·할증(수유자 미플래그)·§29·§30을 요약과 다르게 모델링한 것이므로
 *   요약 단일값을 그대로 유지한다(회귀 방지). 가드와 상관없이 Σ⑮(납부의무자 행) ≠ 결정세액이면 경고 1줄(warning)을 낸다.
 *
 * finalTax는 요약 구성요소에서 §69만 교체해 재도출(배부표 computedTaxShare 분기 미사용).
 *
 * Pure Engine — DB 호출 없음, 순수 함수.
 */

import type { HeirAllocationResult } from "./types/inheritance-allocation-result.types";
import type { TaxCreditResult } from "./types/inheritance-tax-credit.types";
import { INH } from "./legal-codes";

export interface SummaryCreditReconciliation {
  filingCredit: number;
  filingCreditBase: number;
  totalCredit: number;
  finalTax: number;
  /** 화면 경고 1줄 — 배부표 ⑮(납부의무자 행) 합계 − 결정세액이 0이 아닐 때만 */
  warning?: string;
}

/** 배부표·결정세액 불일치 경고 — 금액은 Σ⑮ − 결정세액 직접 계산(§69 기준 차이가 아니다). */
function allocationFinalTaxGapWarning(allocation: HeirAllocationResult, finalTax: number): string | undefined {
  const payers = Object.values(allocation.perHeir).filter((h) => h.isTaxPayer !== false);
  const gap = payers.reduce((s, h) => s + h.finalTax, 0) - finalTax;
  if (gap === 0) return undefined;
  const head = `상속인별 배부표 ⑮ 차감자진납부세액 합계가 결정세액보다 ${Math.abs(gap).toLocaleString("ko-KR")}원 ${gap > 0 ? "많습니다" : "적습니다"}`;
  // 나눌 납부의무자가 없다(영리법인·상속인 아닌 자만 입력) — 계산 오류가 아니다
  if (payers.length === 0) {
    return (
      `${head} — 세액을 나눌 납부의무자(상속인·수유자)가 없습니다. 영리법인의 주주·출자자 중 상속인과 그 직계비속 등이 있으면 ` +
      `지분상당액 납부의무(${INH.TAXPAYER_CORPORATE_SHAREHOLDER})를 확인하십시오(확인 필요).`
    );
  }
  if (gap < 0 && payers.every((h) => h.taxableValueShare <= 0)) {
    return (
      `${head} — 상속인·수유자가 받았거나 받을 재산이 0원이라 나눌 비율이 없습니다. 재산·채무의 협의분할 입력을 확인하십시오. ` +
      `이때의 납부의무자는 확인 필요입니다.`
    );
  }
  return `${head} — 원인 확인 필요(결정세액은 요약 계산 기준)`;
}

/**
 * 배부표 Σ⑭로 요약 §69·결정세액 정합 (가드 충족 시 — 같은 총액이라 보정액 0).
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
    const warning = allocationFinalTaxGapWarning(allocation, finalTax);
    return warning ? { ...kept, warning } : kept;
  }

  const allocFilingCredit = ph.reduce((s, h) => s + h.filingCredit, 0);
  const otherCredits = credit.foreignTaxCredit + credit.shortTermReinheritCredit;
  // §69만 배부표 Σ⑭로 교체, 결정세액은 그 차액(filingDelta — 가드 충족 시 0)만 보정.
  const filingDelta = allocFilingCredit - credit.filingCredit;

  const reconciledFinalTax = Math.max(0, finalTax - filingDelta);
  const warning = allocationFinalTaxGapWarning(allocation, reconciledFinalTax);

  return {
    ...(warning ? { warning } : {}),
    filingCredit: allocFilingCredit,
    filingCreditBase: allocBase,
    totalCredit: credit.giftTaxCredit + credit.specialTreatmentCredit + otherCredits + allocFilingCredit,
    finalTax: reconciledFinalTax,
  };
}

/** 재계산한 세액공제가 배부표에 들어가는 값을 바꿨는가 — 바꿨으면 배부를 다시 돌린다 */
export function allocationCreditsChanged(prev: TaxCreditResult, next: TaxCreditResult): boolean {
  return (
    prev.foreignTaxCredit !== next.foreignTaxCredit ||
    prev.shortTermReinheritCredit !== next.shortTermReinheritCredit ||
    prev.creditCutByCap !== next.creditCutByCap ||
    // 일반 §28이 후단 한도로 바뀌면 특례 비환급액도 바뀐다 — 배부 비환급 상한(specialTreatmentNonRefundable)을 최신 값으로
    prev.specialTreatmentNonRefundable !== next.specialTreatmentNonRefundable
  );
}
