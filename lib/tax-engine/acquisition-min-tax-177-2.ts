/**
 * 지방세특례제한법 §177의2① 최소납부 — 면제를 100분의 85 감면으로 제한(산출세액 200만원 이하는 면제 유지)
 * (민간임대사업자 §31·§31의3 · 주거환경개선·재개발 §74④3호·종전 ① 공용 — 같은 조항을 두 곳에 복사하지 않는다)
 *
 * 법문: 「지방세법」에 따라 산출한 취득세의 세액(1년 이내 동일 소유자·연접 부동산 합산 — 2022.1.1.~)이 200만원을 넘으면
 * 면제 대신 100분의 85를 감면하고, 「제13조제1항부터 제4항까지의 세율은 적용하지 아니한 감면율」이다 — 그 중과분은 85% 대상에서 뺀다.
 */
import { ACQUISITION_RENTAL_CONST as C } from "./legal-codes";
import { applyRate } from "./tax-utils";

export interface MinTax177Result {
  /** 200만원 초과로 85% 감면을 적용했는가 */
  applied: boolean;
  /** 200만원 판정에 쓴 세액(이번 산출세액 + 합산분) */
  judgedTax: number;
  /** 최소납부 반영 뒤 감면세액 — 미적용이면 `exemptAmount` 그대로 */
  amount: number;
}

export function calcMinTax177_2(a: {
  /** 이번 취득의 산출세액(중과 반영) — 200만원 판정(`judgeTax`가 없을 때) */
  acquisitionTax: number;
  /**
   * 200만원 판정 세액 — 「「지방세법」에 따라 산출한 취득세의 세액」. §73·§92·종전 §74를 먼저 적용하고 남은 세액에
   * 이 감면을 거는 순차 적용(§180 단서)에서는 남은 세액이 아니라 1차 감면 전 산출세액이다(AR-07). 없으면 `acquisitionTax`
   */
  judgeTax?: number;
  /** 1년 이내 합산분(합산 시행 전 취득이면 0) */
  priorTax: number;
  /** 85%를 거는 세액 — §13①~④ 중과분을 뺀 세액 */
  minTaxBaseTax: number;
  /** 면제하려던 금액(전부 면제 = 산출세액) — 85% 감면은 이 금액을 넘지 못한다 */
  exemptAmount: number;
}): MinTax177Result {
  const judgedTax = (a.judgeTax ?? a.acquisitionTax) + a.priorTax;
  if (judgedTax <= C.MIN_TAX_CAP) return { applied: false, judgedTax, amount: a.exemptAmount };
  return { applied: true, judgedTax, amount: Math.min(a.exemptAmount, applyRate(a.minTaxBaseTax, C.MIN_TAX_RATE)) };
}
