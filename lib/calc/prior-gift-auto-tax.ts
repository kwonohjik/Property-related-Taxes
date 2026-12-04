/**
 * 사전증여 기납부 증여세 자동계산 — single-source (donee-phase2)
 *
 * 단순 1건 독립 산식: (증여재산가액 − §53 관계별 증여재산공제) × §56 누진세율.
 *   동일인 10년 합산·§57 세대생략 할증·§69 신고세액공제는 미반영 (인터뷰 Q1: 단순 1건 독립).
 *
 * 라우팅:
 *   - 자연인(상속인·수유자)·비영리법인 → giftTaxPaid 제안 (§28 증여세액공제용)
 *   - 영리법인 → corporateGiftComputedTax(§3의2② 산출세액 상당액) 대체
 *
 * 검증(실측): 배우자 760m → 22,000,000 / 영리법인 700m(공제 0) → 150,000,000.
 *
 * Plan:   docs/00-pm/inheritance-prior-gift-donee-phase2.plan.md
 * Design: docs/02-design/features/inheritance-prior-gift-donee-phase2.design.md
 */

import { calcRelationDeduction } from "@/lib/tax-engine/deductions/gift-deductions";
import { calcInheritanceGiftTax } from "@/lib/tax-engine/inheritance-gift-common";
import { giftTaxBaseMinimum } from "@/lib/tax-engine/gift-tax-helpers";
import { TAX_BASE_MIN } from "@/lib/tax-engine/gift-tax-helpers";
import { toGiftDeductionDonorRelation } from "@/lib/calc/prior-gift-deduction-perspective";
import { deriveDonorRelation } from "@/lib/calc/prior-gift-donee-derive";
import type {
  DonorRelation,
  GiftDonorRelation,
  PriorGift,
} from "@/lib/tax-engine/types/inheritance-gift.types";

/**
 * 단순 1건 추정의 과세표준 — `relation`은 §53 관계(**수증자 관점**: 증여자가 수증자의 무엇인가).
 * 관계가 있는데 증여일이 비어 있으면 어느 시기의 한도인지 알 수 없어 0(추정하지 않음).
 */
function estimateTaxBase(
  giftAmount: number,
  relation: DonorRelation | undefined,
  giftDate: string,
): number {
  if (giftAmount <= 0) return 0;
  if (!relation) return giftAmount;
  if (!giftDate) return 0;
  const { relationDeduction } = calcRelationDeduction(
    { donorRelation: relation, priorUsedDeduction: 0 },
    giftAmount,
    giftDate,
  );
  return Math.max(0, giftAmount - relationDeduction);
}

function estimateTax(taxBase: number, giftDate: string): number {
  const minimum = giftDate ? giftTaxBaseMinimum(giftDate) : TAX_BASE_MIN;
  if (taxBase < minimum) return 0; // §55② 과세최저한 — 미만이면 부과하지 않음
  return calcInheritanceGiftTax(taxBase); // §56 누진세율 (brackets 기본값 = 현행 · 2000.1.1.부터 같음)
}

/** 상속세 사전증여의 `doneeRelation`(피상속인 관점) → §53 관계. 미성년은 반영하지 않는다(성년 기준 추정). */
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
): number {
  return estimateTaxBase(giftAmount, inheritanceRowRelation(doneeRelation), giftDate);
}

/**
 * 사전증여 1건의 증여세 산출세액 자동계산 (단순 1건 독립).
 *
 * @param giftAmount 증여재산가액 (원)
 * @param doneeRelation 수증자 관계(**피상속인 관점**). undefined(영리법인·비친족 수유자) → 공제 0.
 * @param giftDate 증여일 — §53 한도 기준. 관계가 있는데 비어 있으면 0.
 * @returns 산출세액 (원, 정수). giftAmount ≤ 0 또는 과세표준이 §55② 과세최저한 미만 → 0.
 */
export function autoComputePriorGiftTax(
  giftAmount: number,
  doneeRelation: DonorRelation | undefined,
  giftDate: string,
): number {
  return estimateTax(autoComputeGiftTaxBase(giftAmount, doneeRelation, giftDate), giftDate);
}

/**
 * 영리법인 사전증여 §3의2② 산출세액 상당액 진입 fallback (phase2-후속).
 *
 * 기존 데이터·진입 시점(onChange 트리거 없음)에 corporateGiftComputedTax가 미설정(undefined)·0·음수이고
 * 증여재산가액이 있으면 autoComputePriorGiftTax로 채워 계산 정합을 보장.
 *   - corporateGiftComputedTax === undefined 또는 ≤ 0 → 미계산 → fallback (가액>0 시)
 *     (영리법인은 가액>0이면 산출세액>0이 정상. cgct=0은 가액 입력 전 수증자 선택·구버전 데이터의 잔재로
 *      표시 빈칸·계산 0·validate 차단을 유발 — probe 실증. feedback_anchor_correction_legal_priority)
 *   - > 0 (이력·계산값) → 존중 (덮어쓰지 않음)
 *
 * UI 표시 fallback(GiftRowEditor)과 동일 산식 — mirror 3중(표시·API) single-source.
 * store(폼 state)는 변경하지 않음 — 엔진 전달용 정제만.
 *
 * @param gifts 사전증여 배열
 * @returns corporate 미계산 항목만 cgct 채운 새 배열 (그 외 동일 참조)
 */
export function applyCorporateGiftTaxFallback(gifts: PriorGift[]): PriorGift[] {
  return gifts.map((g) =>
    g.beneficiaryType === "corporate" &&
    (g.corporateGiftComputedTax === undefined ||
      g.corporateGiftComputedTax <= 0) &&
    (g.giftAmount ?? 0) > 0
      ? {
          ...g,
          corporateGiftComputedTax: autoComputePriorGiftTax(
            g.giftAmount,
            g.doneeRelation,
            g.giftDate,
          ),
        }
      : g,
  );
}

/**
 * 증여세 모드 사전증여 ⑤ 합산과세표준·⑦ 산출세액 prefill (store commit — D1).
 *
 * 증여자(donor) + 증여재산가액에서 §53 관계를 deriveDonorRelation으로 도출하여
 * 단순 1건 독립 기준 ⑤·⑦ 추정값을 산정. UI(GiftRowEditor)가 미터치·비특례 시
 * 실제 store에 set하여 validate(동일그룹 ⑤·⑦ 필수)를 통과시킨다.
 *
 * 게이트: donor 미선택·giftAmount ≤ 0·증여일 공란 → null (prefill 안 함).
 * 미성년 직계존속 공제는 성인 기준 추정 — 사용자 수정으로 커버.
 * 그 회차가 또 합산됐거나 2000.1.1. 전 세율이면 실제 신고서 ⑤·⑦로 수정 필요(⑧ `gift-prior-prefill-gate.ts`).
 *
 * @returns { giftTaxBase, computedTax } 또는 null (게이트 미충족)
 */
export function computePriorGiftBaseTaxPrefill(
  donor: GiftDonorRelation | undefined,
  giftAmount: number,
  giftDate: string,
): { giftTaxBase: number; computedTax: number } | null {
  if (!donor || giftAmount <= 0 || !giftDate) return null;
  // deriveDonorRelation은 이미 수증자 관점 — 다시 뒤집지 않는다.
  const giftTaxBase = estimateTaxBase(giftAmount, deriveDonorRelation(donor, false), giftDate);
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
  current: { giftTaxBase?: number; computedTax?: number },
  donor: GiftDonorRelation | undefined,
  giftAmount: number,
): boolean {
  if (!current.giftTaxBase && !current.computedTax) return true;
  return DEDUCTION_ERA_SAMPLES.some((d) => {
    const p = computePriorGiftBaseTaxPrefill(donor, giftAmount, d);
    return (
      p !== null &&
      (p.giftTaxBase || undefined) === (current.giftTaxBase || undefined) &&
      (p.computedTax || undefined) === (current.computedTax || undefined)
    );
  });
}
