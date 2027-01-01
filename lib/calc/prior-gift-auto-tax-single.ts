/**
 * 사전증여 기납부 증여세 자동계산 — 단건 추정 산식 (prior-gift-auto-tax.ts에서 분리, 2026-12-16)
 *
 * 단순 1건 독립 산식: (증여재산가액 − §53 관계별 증여재산공제 − §53의2 혼인·출산 공제) × §56 누진세율, §55② 과세최저한.
 * 목록 합산(`autoComputePriorGiftTaxInList`)·특례 행(prior-gift-auto-tax-special.ts)이 이 산식을 쓴다.
 * 외부 호출처는 prior-gift-auto-tax.ts의 재수출을 쓴다 — `estimateTaxBase`·`estimateTax`·`marriageBirthDeductionsOf`는 자동계산 모듈 내부용.
 */

import { calcRelationDeduction } from "@/lib/tax-engine/deductions/gift-deductions";
import { calcInheritanceGiftTax } from "@/lib/tax-engine/inheritance-gift-common";
import { giftTaxBaseMinimum } from "@/lib/tax-engine/gift-tax-helpers";
import { TAX_BASE_MIN } from "@/lib/tax-engine/gift-tax-helpers";
import { toGiftDeductionDonorRelation } from "@/lib/calc/prior-gift-deduction-perspective";
import { deriveDonorRelation } from "@/lib/calc/prior-gift-donee-derive";
import { marriageBirthDeductionsByDate } from "@/lib/calc/prior-gift-marriage-birth-cap";
import type {
  DonorRelation,
  GiftDonorRelation,
  PriorGift,
} from "@/lib/tax-engine/types/inheritance-gift.types";

/**
 * 단순 1건 추정의 과세표준 — `relation`은 §53 관계(**수증자 관점**: 증여자가 수증자의 무엇인가).
 * 관계가 있는데 증여일이 비어 있으면 어느 시기의 한도인지 알 수 없어 0(추정하지 않음).
 */
export function estimateTaxBase(
  giftAmount: number,
  relation: DonorRelation | undefined,
  giftDate: string,
  marriageBirthDeduction = 0,
): number {
  if (giftAmount <= 0) return 0;
  if (!relation) return giftAmount;
  if (!giftDate) return 0;
  const { relationDeduction } = calcRelationDeduction(
    { donorRelation: relation, priorUsedDeduction: 0 },
    giftAmount,
    giftDate,
  );
  return Math.max(0, giftAmount - relationDeduction - marriageBirthDeduction);
}

/**
 * 행마다 적용할 §53의2 혼인·출산 공제 — 엔진 `derivePriorGiftTaxBase`와 같은 캡(증여일 2024.1.1. 이후·수증자별 합산 1억,
 * `marriageBirthDeductionsByDate`)을 엔진과 같은 순서(증여일 순)·같은 대상 행에 적용한다. 같은 수증자(doneeId) 행끼리 한도를 나눠 쓰고,
 * 수증자가 없으면 행마다 1억. 과세표준을 직접 입력한 행(이력 행)은 그 회차가 받은 §53의2 입력값(엔진과 같이 한도를 쓴다 — 별건 ②),
 * 특례 행·관계 없는 행은 0.
 */
export function marriageBirthDeductionsOf(gifts: readonly PriorGift[]): number[] {
  return marriageBirthDeductionsByDate(
    gifts,
    (g) => g.giftTaxBase === undefined && g.specialTreatmentType === undefined && Boolean(g.doneeRelation),
  );
}

export function estimateTax(taxBase: number, giftDate: string): number {
  const minimum = giftDate ? giftTaxBaseMinimum(giftDate) : TAX_BASE_MIN;
  if (taxBase < minimum) return 0; // §55② 과세최저한 — 미만이면 부과하지 않음
  return calcInheritanceGiftTax(taxBase); // §56 누진세율 (brackets 기본값 = 현행 · 2000.1.1.부터 같음)
}

/**
 * 상속세 사전증여의 `doneeRelation`(피상속인 관점) → §53 관계. 미성년은 반영하지 않는다(성년 기준 추정) — 행·상속인을 받지 않는
 * 단건 함수(`autoComputeGiftTaxBase`·`autoComputePriorGiftTax`) 전용. 목록 계산은 `rowDeductionRelation`.
 */
function inheritanceRowRelation(doneeRelation: DonorRelation | undefined): DonorRelation | undefined {
  return doneeRelation ? toGiftDeductionDonorRelation(doneeRelation, false) : undefined;
}

/**
 * 사전증여 1건의 증여세 과세표준 자동계산 (증여재산가액 − 증여일 기준 §53 관계별 공제).
 *
 * 상속세 모드 사전증여엔 과세표준(giftTaxBase) 입력 UI가 없어(증여세 모드 전용),
 * 배우자 법정상속분(§19) 산정의 spouseGiftTaxBase가 giftAmount로 fallback되는 버그를 차단.
 *   배우자 760m → 760m − 600m(§53 배우자공제) = 160m.
 *
 * @param doneeRelation 상속세 사전증여의 수증자 관계(**피상속인 관점**)
 * @returns 과세표준 (원, 정수). §55 단서(50만원 미만)는 적용 안 함 — 한도 분자 차감용 raw 과세표준.
 */
export function autoComputeGiftTaxBase(
  giftAmount: number,
  doneeRelation: DonorRelation | undefined,
  giftDate: string,
  marriageBirthDeduction?: number,
): number {
  const mb = marriageBirthDeductionsOf([{ giftDate, giftAmount, giftTaxPaid: 0, isHeir: true, doneeRelation, marriageBirthDeduction }])[0];
  return estimateTaxBase(giftAmount, inheritanceRowRelation(doneeRelation), giftDate, mb);
}

/**
 * 사전증여 1건의 증여세 산출세액 자동계산 (단순 1건 독립).
 *
 * @param giftAmount 증여재산가액 (원)
 * @param doneeRelation 수증자 관계(**피상속인 관점**). undefined(영리법인·비친족 수유자) → 공제 0.
 * @param giftDate 증여일 — §53 한도 기준. 관계가 있는데 비어 있으면 0.
 * @param marriageBirthDeduction 그 증여에 적용된 §53의2 혼인·출산 공제(2024.1.1. 이후 증여·1억 한도) — §53과 별개로 과세가액에서 공제
 * @returns 산출세액 (원, 정수). giftAmount ≤ 0 또는 과세표준이 §55② 과세최저한 미만 → 0.
 */
export function autoComputePriorGiftTax(
  giftAmount: number,
  doneeRelation: DonorRelation | undefined,
  giftDate: string,
  marriageBirthDeduction?: number,
): number {
  return estimateTax(autoComputeGiftTaxBase(giftAmount, doneeRelation, giftDate, marriageBirthDeduction), giftDate);
}

/**
 * 증여세 모드 사전증여 ⑤ 합산과세표준·⑦ 산출세액 prefill (store commit — D1).
 *
 * 증여자(donor) + 증여재산가액에서 §53 관계를 deriveDonorRelation으로 도출하여
 * 단순 1건 독립 기준 ⑤·⑦ 추정값을 산정. UI(GiftRowEditor)가 미터치·비특례 시
 * 실제 store에 set하여 validate(동일그룹 ⑤·⑦ 필수)를 통과시킨다.
 *
 * 게이트: donor 미선택·giftAmount ≤ 0·증여일 공란 → null (prefill 안 함).
 * 그 회차가 또 합산됐거나 2000.1.1. 전 세율이면 실제 신고서 ⑤·⑦로 수정 필요(⑧ `gift-prior-prefill-gate.ts`).
 *
 * @returns { giftTaxBase, computedTax } 또는 null (게이트 미충족)
 */
export function computePriorGiftBaseTaxPrefill(
  donor: GiftDonorRelation | undefined,
  giftAmount: number,
  giftDate: string,
  /** 그 회차 혼인·출산 공제액(`roundMarriageBirthDeduction`) — 그 회차 과세표준에서 §53과 함께 뺀다. 공란은 0 */
  roundMarriageBirthDeduction = 0,
  /** 그 증여 때 수증자가 미성년 — 직계존속 증여의 §53 한도만 바꾼다 */
  minor = false,
): { giftTaxBase: number; computedTax: number } | null {
  if (!donor || giftAmount <= 0 || !giftDate) return null;
  // deriveDonorRelation은 이미 수증자 관점 — 다시 뒤집지 않는다.
  const giftTaxBase = estimateTaxBase(giftAmount, deriveDonorRelation(donor, minor), giftDate, roundMarriageBirthDeduction);
  return { giftTaxBase, computedTax: estimateTax(giftTaxBase, giftDate) };
}

/** 증여일 규칙이 갈리는 시기의 대표 날짜 — 저장된 값이 «자동 추정값»인지 가리는 데만 쓴다 */
const DEDUCTION_ERA_SAMPLES = ["1997-01-01", "2003-01-01", "2008-01-01", "2014-01-01", "2016-01-01"];

/**
 * 증여일을 고칠 때 기납부 증여세를 다시 추정해도 되는가 — 비어 있거나 어느 시기의 추정값과 같을 때만.
 * 사용자가 신고서에서 옮긴 값은 덮지 않는다.
 */
export function isReplaceablePriorGiftTax(
  value: number | undefined,
  giftAmount: number,
  doneeRelation: DonorRelation | undefined,
): boolean {
  if (!value) return true;
  return DEDUCTION_ERA_SAMPLES.some((d) => autoComputePriorGiftTax(giftAmount, doneeRelation, d) === value);
}

/** `isReplaceablePriorGiftTax`의 증여세 모드 ⑤·⑦ 판 */
export function isReplaceablePriorGiftBaseTax(
  current: { giftTaxBase?: number; computedTax?: number; roundMarriageBirthDeduction?: number; baseTaxPrefilled?: boolean },
  donor: GiftDonorRelation | undefined,
  giftAmount: number,
): boolean {
  if (!current.giftTaxBase && !current.computedTax) return true;
  // 미성년 한도 추정값은 자동 채움 표시가 있는 행만 본다 — 표시 없이 같은 값이면 신고서에서 옮긴 값이다(미성년 추정은 표시가 생긴 뒤 도입)
  const ages = current.baseTaxPrefilled ? [false, true] : [false];
  return DEDUCTION_ERA_SAMPLES.some((d) =>
    ages.some((minor) => {
      const p = computePriorGiftBaseTaxPrefill(donor, giftAmount, d, current.roundMarriageBirthDeduction, minor);
      return (
        p !== null &&
        (p.giftTaxBase || undefined) === (current.giftTaxBase || undefined) &&
        (p.computedTax || undefined) === (current.computedTax || undefined)
      );
    }),
  );
}
