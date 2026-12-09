/**
 * 증여세 메인 엔진 공유 헬퍼·상수·옵션 타입
 *
 * 800줄 정책으로 gift-tax.ts에서 분리 (2026-06-26).
 * gift-tax.ts(메인 calcGiftTax) ↔ gift-tax-two-stream.ts(calcGiftTaxTwoStream) 공용.
 * gift-tax.ts가 GiftTaxEngineOptions를 re-export하므로 기존 import 경로 무변경.
 */

import type { TaxBracket } from "./types";
import type { GiftTaxResult } from "./types/inheritance-gift.types";
import type { SpecialExclusionPrior } from "./gift-special-exclusion-gate";

/** 증여세 과세표준 최소값 (§55 단서) */
export const TAX_BASE_MIN = 500_000;

/** §55② 과세최저한이 50만원이 된 날 — 법률 제7010호 부칙 §2(시행 후 증여하는 분부터). 그 전 증여분은 20만원 */
export const TAX_BASE_MIN_500K_FROM = "2004-01-01";

/** 증여일(YYYY-MM-DD)에 적용되는 §55② 과세최저한 */
export function giftTaxBaseMinimum(giftDate: string): number {
  return giftDate < TAX_BASE_MIN_500K_FROM ? 200_000 : TAX_BASE_MIN;
}

/** 과세최저한 미만 안내 문구 — 「20만원 미만(150,000) — 과세 없음」 */
export function belowTaxBaseMinimumNote(rawTaxBase: number, minimum: number): string {
  return `${minimum / 10_000}만원 미만(${rawTaxBase.toLocaleString("ko-KR")}) — 과세 없음`;
}

export interface GiftTaxEngineOptions {
  brackets?: TaxBracket[];
  /** @deprecated 미사용 */ foreignPropertyRatio?: number;
  /** 내부 전용(calcGiftTaxWithDonorPaidTax만). partialResult에 합체 → buildBesshi10Rows가 donorPaidTax 참조. 외부 세팅 금지. */
  _echoGrossUp?: GiftTaxResult["donorPaidTaxGrossUp"];
  /**
   * 내부 전용(calcSimultaneousGifts만). §30의5⑭·§30의6⑦ 중복 적용 배제 판정에 쓰는 모든 동시증여 건의 특례 사전증여 행
   * 합집합(`specialExclusionPriorsUnion`). 없으면 그 건의 priorGiftsWithin10Years. 금액·§47 합산에는 쓰지 않는다. 외부 세팅 금지.
   */
  _specialExclusionPriors?: ReadonlyArray<SpecialExclusionPrior>;
}

/** 세율 구간 라벨 (⑥ 표시용) */
export function formatBracketRate(taxBase: number, brackets: TaxBracket[]): string {
  for (const b of brackets) {
    if (taxBase <= 0) return "0%";
    if (b.max === null || taxBase <= b.max) {
      return `${(b.rate * 100).toFixed(0)}%`;
    }
  }
  return "—";
}
