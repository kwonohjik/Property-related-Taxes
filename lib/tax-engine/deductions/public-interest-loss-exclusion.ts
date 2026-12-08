/**
 * 상증령 §38⑨ — 이사·사용인의 불법행위(출연자와 §2의2①1호 관계자의 것은 제외) 또는 분실·도난으로
 * 직접 공익목적사업에 사용할 수 없게 된 금액은 출연받은 재산등의 가액에서 뺀 금액을 기준으로 한다.
 *
 * 요건 해당 여부는 판정하지 않는다 — 입력은 요건을 갖춘 금액이다.
 */

import { EXEMPTION } from "../legal-codes";
import { TaxCalculationError, TaxErrorCode } from "../tax-errors";
import type { PublicInterestStep } from "../types/public-interest-post-mgmt.types";

export const LOSS_EXCLUSION_WARNING =
  "§38⑨ 차감을 반영했습니다 — 이사·사용인의 불법행위(출연자와 상증령 §2의2①1호 관계인 자의 불법행위는 제외) 또는 분실·도난으로 직접 공익목적사업에 사용할 수 없게 된 금액인지는 이 계산기가 판정하지 않습니다.";

export const LOSS_EXCLUSION_HINT_WARNING =
  "불법행위(출연자 등의 행위는 제외)·분실·도난으로 사용할 수 없게 된 금액이 있으면 §38⑨ 차감을 선택하세요 — 이 계산에는 차감한 금액이 없습니다.";

/** 화면 검증도 이 함수를 쓴다(판정 단일 소스). 문제가 없으면 null */
export function lossExclusionError(excluded: number, base: number, baseLabel: string): string | null {
  return excluded > Math.max(0, base) ? `§38⑨ 차감액은 ${baseLabel}보다 클 수 없습니다` : null;
}

export const SALE_EXCLUSION_ORDER_ERROR = "§38⑨ 2년 이내 차감액(누계)은 1년 이내 차감액보다 작을 수 없습니다";

/** `base`는 0 이상 원 단위 정수 */
export function applyLossExclusion(base: number, excludedAmount: number | undefined, baseLabel: string) {
  const excluded = Math.max(0, Math.floor(excludedAmount ?? 0));
  const error = lossExclusionError(excluded, base, baseLabel);
  if (error) throw new TaxCalculationError(TaxErrorCode.INVALID_INPUT, error);
  return { excluded, net: base - excluded };
}

export function lossExclusionStep(label: string, base: number, excluded: number): PublicInterestStep {
  return {
    label: `${label} (§38⑨ 차감 후)`,
    formula: `${base.toLocaleString("ko-KR")} − 사용할 수 없게 된 금액 ${excluded.toLocaleString("ko-KR")}`,
    amount: base - excluded,
    legalBasis: EXEMPTION.PUBLIC_INTEREST_LOSS_EXCLUSION,
  };
}
