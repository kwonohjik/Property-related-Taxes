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
import { taxBaseMinimumAt } from "./tax-base-minimum";

// §55② 과세최저한 — 상속 §25②와 같은 금액·같은 연혁이라 공용 파일(`tax-base-minimum.ts`)로 옮겼다. 기존 import 경로 유지용 재수출.
export { TAX_BASE_MIN, TAX_BASE_MIN_500K_FROM, belowTaxBaseMinimumNote } from "./tax-base-minimum";

/** 증여일(YYYY-MM-DD)에 적용되는 §55② 과세최저한 */
export function giftTaxBaseMinimum(giftDate: string): number {
  return taxBaseMinimumAt(giftDate);
}

export interface GiftTaxEngineOptions {
  brackets?: TaxBracket[];
  /** @deprecated 미사용 */ foreignPropertyRatio?: number;
  /** 내부 전용(calcGiftTaxWithDonorPaidTax만). partialResult에 합체 → buildBesshi10Rows가 donorPaidTax 참조. 외부 세팅 금지. */
  _echoGrossUp?: GiftTaxResult["donorPaidTaxGrossUp"];
  /** 내부 전용(calcGiftTaxWithDonorPaidTax만). 대납액을 더하지 않은 §71 ㉡·㉠ — 농지분 산출세액 ㉣의 기준. 외부 세팅 금지. */
  _farmlandBaseWithoutDonorPaid?: { aggregatedComputedTax: number; priorComputedTax: number };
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
