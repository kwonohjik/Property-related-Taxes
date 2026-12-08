/**
 * 상속인별 배부 — 사전증여 수증자별 집계 · §27 분자 집계 · PRE-4 단독 과세표준상당액 (800줄 정책 분리, 2026-12-08).
 * inheritance-allocation.ts에서 옮겼다(그 파일은 re-export로 기존 import 경로를 유지한다).
 *
 * Pure Engine.
 */

import type { LegalShareResult } from "./inheritance-legal-share";
import { bigIntRoundDiv } from "./inheritance-allocation-corporate";
import { resolveAllocationsByHeir } from "./inheritance-allocation-deductions";
import type { EstateItem, PriorGift } from "./types/inheritance-gift.types";

// ────────────────────────────────────────────────────
// PRE-4 anchor용 단독 share 계산 입력
// ────────────────────────────────────────────────────

export interface HeirTaxBaseShareInput {
  heirId: string;
  /** 상속인별 과세가액상당액 (본래·간주·추정·사전증여 − 채무) */
  taxableValueShare: number;
  /** 상속인별 사전증여 가산가액 (gross) */
  priorGiftAmount: number;
  /** 상속인별 사전증여 과세표준 */
  priorGiftTaxBase: number;
  /** 상속인별 증여공제 합계 */
  priorGiftDeduction: number;
  /** 간접배부 분자 (taxBase − Σ직접 − corporateGiftTaxBase) */
  indirectNumerator: number;
  /** 간접배부 분모 (grossEstateWithGifts − Σ(상속인·수유자 외 자 사전증여 가액)) */
  indirectDenominator: number;
}

/**
 * 상속인 단독 과세표준상당액 산출 (PRE-4 anchor용).
 *
 * 직접배부 = max(0, 사전증여 과세표준 − 증여공제)
 *   ※ giftTaxBase는 통상 이미 증여공제 후 값. 입력측 어느 단계인지에 따라 fallback 처리.
 *
 * 간접배부 = floor(indirectNumerator × (taxableValueShare − priorGiftAmount) / indirectDenominator)
 */
export function calcHeirTaxBaseShare(input: HeirTaxBaseShareInput): {
  directTaxBaseShare: number;
  indirectTaxBaseShare: number;
  taxBaseShare: number;
} {
  // 직접배부: 사전증여 과세표준 (이미 공제 후) 그대로 사용.
  // priorGiftDeduction이 별도 제공된 경우만 추가 차감.
  const directTaxBaseShare = Math.max(
    0,
    input.priorGiftTaxBase - 0, // priorGiftTaxBase는 이미 증여공제 후 — 추가 차감 없음
  );

  // 간접배부 = floor(numerator × (taxableValueShare − priorGiftAmount) / denominator)
  // BigInt 사용 — JS Number 2^53 한계 초과 곱셈 정밀도 손실 방지
  const indirectBase = input.taxableValueShare - input.priorGiftAmount;
  const indirectTaxBaseShare =
    input.indirectDenominator > 0
      ? bigIntRoundDiv(
          BigInt(input.indirectNumerator) * BigInt(indirectBase),
          BigInt(input.indirectDenominator),
        )
      : 0;

  return {
    directTaxBaseShare,
    indirectTaxBaseShare,
    taxBaseShare: directTaxBaseShare + indirectTaxBaseShare,
  };
}

/**
 * 사전증여 가액·과세표준을 상속인별로 합산 (doneeId 기준).
 */
export function sumPriorGiftsByDonee(priorGifts: PriorGift[]): {
  amountByDonee: Map<string, number>;
  taxBaseByDonee: Map<string, number>;
  computedTaxByDonee: Map<string, number>;
  /** 조특법 §30의5⑩·§30의6⑤ 특례(창업자금·가업승계) 증여세 — computedTaxByDonee의 부분집합 */
  specialTaxByDonee: Map<string, number>;
  /** 같은 특례 증여의 과세표준 — taxBaseByDonee의 부분집합. §28② 후단 한도 분자에서 뺀다 */
  specialTaxBaseByDonee: Map<string, number>;
  corporateComputedTaxByDonee: Map<string, number>;
} {
  const amountByDonee = new Map<string, number>();
  const taxBaseByDonee = new Map<string, number>();
  const computedTaxByDonee = new Map<string, number>();
  const specialTaxByDonee = new Map<string, number>();
  const specialTaxBaseByDonee = new Map<string, number>();
  const corporateComputedTaxByDonee = new Map<string, number>();

  for (const gift of priorGifts) {
    if (!gift.doneeId) continue;
    amountByDonee.set(
      gift.doneeId,
      (amountByDonee.get(gift.doneeId) ?? 0) + gift.giftAmount,
    );
    taxBaseByDonee.set(
      gift.doneeId,
      (taxBaseByDonee.get(gift.doneeId) ?? 0) +
        (gift.giftTaxBase ?? gift.giftAmount),
    );
    computedTaxByDonee.set(
      gift.doneeId,
      (computedTaxByDonee.get(gift.doneeId) ?? 0) + gift.giftTaxPaid,
    );
    if (gift.specialTreatmentType !== undefined) {
      specialTaxByDonee.set(
        gift.doneeId,
        (specialTaxByDonee.get(gift.doneeId) ?? 0) + gift.giftTaxPaid,
      );
      specialTaxBaseByDonee.set(
        gift.doneeId,
        (specialTaxBaseByDonee.get(gift.doneeId) ?? 0) + (gift.giftTaxBase ?? gift.giftAmount),
      );
    }
    // ⑩a 영리법인 증여세 산출세액 — PriorGift 단일 진실 (Heir.corporateGiftComputedTax 죽은 필드 대체).
    // 자연인 gift는 corporateGiftComputedTax undefined(→0)이라 키 값 0 — corporate 분기에서만 사용(무해).
    corporateComputedTaxByDonee.set(
      gift.doneeId,
      (corporateComputedTaxByDonee.get(gift.doneeId) ?? 0) +
        (gift.corporateGiftComputedTax ?? 0),
    );
  }

  return {
    amountByDonee,
    taxBaseByDonee,
    computedTaxByDonee,
    specialTaxByDonee,
    specialTaxBaseByDonee,
    corporateComputedTaxByDonee,
  };
}

// ────────────────────────────────────────────────────
// A-4: §27 분자 집계 헬퍼 — STEP 8.5·STEP 9·STEP 13 공유 (단일 진실)
// ────────────────────────────────────────────────────

/**
 * heir별 재산가액 집계 (§27 분자 도출용 — STEP 8.5).
 * 내부 resolveAllocationsByHeir를 래핑하여 STEP 8.5와 STEP 13이 동일 로직 공유.
 *
 * @param estateItems 상속재산 항목 배열
 * @param valuatedAmountById estateItem id → 평가액 Map
 * @param legalShares 법정상속분 (computeLegalShares 결과)
 * @returns Map<heirId, 수령 재산가액>
 */
export function aggregateEstateByHeir(
  estateItems: EstateItem[],
  valuatedAmountById: Map<string, number>,
  legalShares: LegalShareResult,
): Map<string, number> {
  return resolveAllocationsByHeir(
    estateItems,
    (it) => valuatedAmountById.get(it.id) ?? 0,
    legalShares,
  );
}

/**
 * §13 cutoff 필터 후 수증자별 사전증여 가액 집계 (§27 분자 도출용 — STEP 8.5).
 * 내부 sumPriorGiftsByDonee.amountByDonee를 래핑.
 *
 * @param cutoffFilteredGifts isWithin13Cutoff 필터 완료된 사전증여 배열
 * @returns Map<doneeId, 증여가액 합계>
 */
export function aggregatePriorGiftByDonee(
  cutoffFilteredGifts: PriorGift[],
): Map<string, number> {
  return sumPriorGiftsByDonee(cutoffFilteredGifts).amountByDonee;
}
