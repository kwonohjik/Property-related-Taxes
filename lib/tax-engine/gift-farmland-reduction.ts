/**
 * 조특법 §71 영농자녀 농지 증여세 감면 — 재차증여 감면세액·감면농지가액 안분
 *
 * 법령 근거:
 *   §71①   — 자경농민등이 영농자녀등에게 증여하는 농지등 가액의 증여세 100% 감면
 *   조특법 §133(증여일 시행본에 따라 ②·③·④항) — 감면받을 + 증여일 전 5년간 기감면 증여세액 합계 1억원 한도, 초과분 미감면
 *   예규: 재재산-1454(2022.11.22) · 법규재산-2314(2023.9.21)
 *
 * 재차증여 계산 (정상 §47② 합산·§56 누진 파이프라인 내 산출세액 감면):
 *   ㉣ 농지분 산출세액 = (합산 산출세액 − 가산 증여재산 산출세액 ㉠) × 감면농지 순액 / 금번 증여세 과세가액
 *     (㉠은 drop-out·사망 보정 뒤 · 한도 미적용 — 안분 분모 전용)
 *   ㉤ 농지 감면세액   = min(㉣, 5년 한도 잔여)
 *   ㉮ 감면농지가액(감면범위) = 농지가액 × ㉤ / ㉣
 *   ㉯ 감면한도 초과분 농지가액 = 농지가액 − ㉮ (일반 증여재산과 합산과세)
 *
 * 증여자가 증여세를 대신 낸 회차: ㉡에는 그 세금(§36① 별개 증여)분 세액이 섞여 있다. §71①은 「해당 농지등의 가액에 대한 증여세」만
 * 감면하므로, 대납액을 더하지 않은 ㉣이 5년 한도 잔여 이상이면 그 값으로 ㉣·㉮를 정한다(㉤은 잔여로 같아 결정세액 불변 · 근거
 * 재재산-521 「전체 농지에 대한 증여세 산출세액」, 대납을 직접 다룬 해석 미확보). 한도 미달이면 종전대로 — 확인 필요.
 *
 * 안분 기준은 §47① 과세가액이다: 감면농지 순액 = 농지가액 − 그 농지의 인수 채무, 분모 = 평가액 합계 − 비과세·불산입 − 인수 채무
 * (§71① 「해당 농지등의 가액에 대한 증여세」 · 재삼46014-240 「전체과세가액에서 면제대상농지 가액이 차지하는 비율」(구법). 현행법에서
 * 인수 채무를 직접 다룬 해석 미확보). 비과세·불산입은 농지가 아닌 재산의 것으로 본다(항목별 귀속 입력이 없다). ㉮·㉯도 순액을 나눈다.
 *
 * ㉣와 §58 기납부세액공제는 별개 — §58은 한도(min)를 적용한 결정세액 공제, ㉣는 full(한도없음) 안분 분모.
 * Phase 1 전제: 직전 회차 = prior 감면농지, §58 한도 비구속 (설계 R-3·R-9).
 *
 * Pure function — DB 호출 없음.
 */

import { subYears, isBefore, parseISO } from "./utc-date";
import { GIFT } from "./legal-codes";
import { safeMultiplyThenDivide } from "./tax-utils";
import type { CalculationStep, EstateItem } from "./types/inheritance-gift.types";
import type { PriorGift } from "./types/inheritance-prior-gift.types";

/** 조특법 §133 5년 감면한도 1억원 (§71②는 추징 조항 — 한도 아님) */
export const FARMLAND_GIFT_REDUCTION_LIMIT_5YR = 100_000_000;

/**
 * 증여일에 시행 중이던 §133 한도 항 — ~2023.12.31. ② · 2024.1.1.~2025.3.13. ③ · 2025.3.14.~ ④.
 * (`GIFT.FARMLAND_REDUCTION_LIMIT*` 주석의 MST 대조)
 */
export function farmlandReductionLimitLawRef(giftDate: string): string {
  if (giftDate < "2024-01-01") return GIFT.FARMLAND_REDUCTION_LIMIT_PRE_2024;
  if (giftDate < "2025-03-14") return GIFT.FARMLAND_REDUCTION_LIMIT_2024;
  return GIFT.FARMLAND_REDUCTION_LIMIT;
}

export interface FarmlandGiftReductionInput {
  /** 금번 감면농지 평가액 합계(원) = isFarmlandGiftReduction 자산 합 */
  farmlandValue: number;
  /** ㉡ 합산 산출세액 (gift-tax.ts computedTax) */
  aggregatedComputedTax: number;
  /** ㉠ 직전 회차 산출세액 — 가산재산 몫(drop-out·사망 보정 뒤 `resolveMarginalPriorAggregation`, full, 한도 없음) */
  priorComputedTax: number;
  /** 5년 내 기감면받은 증여세액 합계 (PriorGift 5년 필터 Σ farmlandReductionAmount) */
  priorReductionWithin5Years: number;
  /**
   * R-2: 금번 증여세 과세가액(§47① — 평가액 합계 − 비과세·불산입 − 인수 채무, 농지+비농지). ㉣ 안분 분모.
   * 단일 농지면 ratio=1 → ㉣=full marginal.
   */
  currentTotalGiftValue: number;
  /** 감면농지 순액(농지가액 − 그 농지의 인수 채무) — 생략하면 `farmlandValue` */
  farmlandNetValue?: number;
  /** 한도 조문 인용(증여일 시행본) — 미지정 시 현행 `GIFT.FARMLAND_REDUCTION_LIMIT` */
  limitLawRef?: string;
  /** 증여자가 대신 낸 증여세를 더한 회차만 — 더하지 않고 계산한 ㉡·㉠ */
  withoutDonorPaid?: { aggregatedComputedTax: number; priorComputedTax: number };
}

export interface FarmlandGiftReductionResult {
  /** 금번 감면농지 평가액 합계 */
  farmlandValue: number;
  /** ㉣ 농지분 산출세액 (≥0 가드) — 안분 분모 */
  farmlandComputedTax: number;
  /** 5년 감면한도 잔여 */
  reductionLimitRemaining: number;
  /** ㉤ 농지 감면세액 */
  reductionAmount: number;
  /** ㉮ 감면농지가액(감면범위) */
  reducedFarmlandValue: number;
  /** ㉯ 감면한도 초과분 농지가액 */
  excessFarmlandValue: number;
  /** 5년 1억 한도 조문 인용(증여일 시행본 §133 항) — 결과 카드 표시용 echo */
  limitLawRef: string;
  /** 5년 누적 감면 (기감면 + ㉤) */
  cumulative5yrReduction: number;
  /** ㉡ echo — 엔진이 실제로 쓴 합산 산출세액(손자 영농자녀면 ⑬). 결과 카드가 역산하지 않도록 (RO2612 view-gift-01) */
  aggregatedComputedTax: number;
  /** ㉠ echo — 엔진이 실제로 쓴 가산 증여재산 산출세액(drop-out·사망 보정 뒤 · 손자 영농자녀면 + Σ 직전 할증) */
  priorComputedTax: number;
  /** ㉣ 안분 분모 echo — 금번 증여세 과세가액(농지 + 비농지). 농지 순액보다 크면 안분 */
  currentTotalGiftValue: number;
  /** ㉣ 안분 분자·㉮ 기준 echo — 농지가액에서 인수 채무를 뺀 값. 농지가액과 다를 때만 */
  farmlandNetValue?: number;
  /** 대납 회차만 — 객체: ㉣을 대납액 없는 ㉡·㉠로 정했다 · null: 한도 미달이라 대납액 포함 ㉡·㉠ (위 머리말) */
  donorPaidExcludedBase?: { aggregatedComputedTax: number; priorComputedTax: number } | null;
  breakdown: CalculationStep[];
  warnings: string[];
}

/**
 * 농지 감면세액 + 감면농지가액 안분 계산.
 *
 * @example FR-1 (재재산-1454):
 *   farmlandValue=813,066,000, aggregatedComputedTax=230,046,000,
 *   priorComputedTax=20,750,800, priorReductionWithin5Years=20,750,800
 *   → ㉣=209,295,200 / 잔여=79,249,200 / ㉤=79,249,200 / ㉮≈307,867천 / ㉯≈505,199천
 */
export function calcFarmlandGiftReduction(
  input: FarmlandGiftReductionInput,
): FarmlandGiftReductionResult {
  const {
    farmlandValue,
    aggregatedComputedTax,
    priorComputedTax,
    priorReductionWithin5Years,
    currentTotalGiftValue,
  } = input;
  const limitLawRef = input.limitLawRef ?? GIFT.FARMLAND_REDUCTION_LIMIT;
  // 과세가액이 채무·비과세로 농지 순액보다 작아지면 분모에 맞춘다(비율 1 이하)
  const farmlandNet = Math.max(0, Math.min(input.farmlandNetValue ?? farmlandValue, currentTotalGiftValue));

  const breakdown: CalculationStep[] = [];
  const warnings: string[] = [];

  // ㉣ 농지분 산출세액 = (합산 − 직전) × 농지 순액/과세가액 (한도 미적용, ≥0 가드)
  //   R-2: 농지+비농지 혼합 시 농지분으로 가액비례 안분 — §71 감면(㉤)이 비농지분 세액까지
  //   감면하지 않도록 제한(재삼46014-240 — 구법). 단일 농지(농지=과세가액)면 ratio=1 → full marginal.
  const farmlandShare = (aggregated: number, prior: number) => {
    const marginal = Math.max(0, aggregated - prior);
    return farmlandNet > 0 ? safeMultiplyThenDivide(marginal, farmlandNet, currentTotalGiftValue) : 0;
  };
  // 5년 감면한도 잔여
  const reductionLimitRemaining = Math.max(
    0,
    FARMLAND_GIFT_REDUCTION_LIMIT_5YR - Math.max(0, priorReductionWithin5Years),
  );
  const { withoutDonorPaid } = input;
  const donorPaidExcluded =
    withoutDonorPaid !== undefined &&
    farmlandShare(withoutDonorPaid.aggregatedComputedTax, withoutDonorPaid.priorComputedTax) >= reductionLimitRemaining;
  const base = donorPaidExcluded ? withoutDonorPaid : { aggregatedComputedTax, priorComputedTax };
  const farmlandComputedTax = farmlandShare(base.aggregatedComputedTax, base.priorComputedTax);
  const donorPaidNote = donorPaidExcluded ? " — 대신 낸 증여세를 더하지 않은 산출세액" : "";
  const isMixed = farmlandNet < currentTotalGiftValue;
  breakdown.push({
    label:
      (isMixed
        ? "농지분 산출세액 ㉣ ((합산 − 직전) × (농지가액) / (금번 증여세 과세가액) 안분)"
        : "농지분 산출세액 ㉣ (합산 산출세액 − 직전 회차 산출세액)") + donorPaidNote,
    amount: farmlandComputedTax,
    lawRef: GIFT.FARMLAND_REDUCTION,
    note: isMixed
      ? `(${base.aggregatedComputedTax.toLocaleString("ko-KR")} − ${base.priorComputedTax.toLocaleString("ko-KR")}) × ${farmlandNet.toLocaleString("ko-KR")}/${currentTotalGiftValue.toLocaleString("ko-KR")}`
      : `${base.aggregatedComputedTax.toLocaleString("ko-KR")} − ${base.priorComputedTax.toLocaleString("ko-KR")}`,
  });

  if (reductionLimitRemaining === 0) {
    warnings.push(
      `${limitLawRef} 5년 감면한도(1억원)가 기감면으로 소진 — 농지 감면세액 0, 농지가액 전부 일반 증여세 과세`,
    );
  }

  // ㉤ 감면세액 = min(㉣, 잔여)
  const reductionAmount = Math.min(farmlandComputedTax, reductionLimitRemaining);
  breakdown.push({
    label: "농지 감면세액 ㉤ = ㉣ 농지분 산출세액과 5년 한도 잔여 중 작은 금액",
    amount: reductionAmount,
    lawRef: limitLawRef,
    note: `${farmlandComputedTax.toLocaleString("ko-KR")}과 ${reductionLimitRemaining.toLocaleString("ko-KR")} 중 작은 금액`,
  });

  // ㉮ 감면농지가액(감면범위) = farmlandValue × ㉤ / ㉣ — BigInt 안전 안분
  const reducedFarmlandValue =
    farmlandComputedTax <= 0
      ? 0
      : safeMultiplyThenDivide(farmlandNet, reductionAmount, farmlandComputedTax);
  // ㉯ 초과분 = 농지 순액 − ㉮
  const excessFarmlandValue = Math.max(0, farmlandNet - reducedFarmlandValue);

  if (farmlandComputedTax <= 0) {
    warnings.push(
      "농지분 산출세액(㉣)이 0 이하 — 감면농지가액 안분 불가(감면범위 0, 전부 과세부분)",
    );
  } else {
    breakdown.push(
      {
        label: "감면받은 농지가액(감면범위) ㉮ = 농지가액 × (㉤) / (㉣)",
        amount: reducedFarmlandValue,
        lawRef: GIFT.FARMLAND_REDUCTION,
        note: `${farmlandNet.toLocaleString("ko-KR")} × ${reductionAmount.toLocaleString("ko-KR")} / ${farmlandComputedTax.toLocaleString("ko-KR")}`,
      },
      {
        label: "감면한도 초과분 농지가액 ㉯ (일반 증여재산과 합산과세)",
        amount: excessFarmlandValue,
        lawRef: limitLawRef,
      },
    );
  }

  const cumulative5yrReduction =
    Math.max(0, priorReductionWithin5Years) + reductionAmount;

  return {
    farmlandValue,
    farmlandComputedTax,
    reductionLimitRemaining,
    reductionAmount,
    reducedFarmlandValue,
    excessFarmlandValue,
    limitLawRef,
    cumulative5yrReduction,
    aggregatedComputedTax,
    priorComputedTax,
    currentTotalGiftValue,
    ...(farmlandNet !== farmlandValue ? { farmlandNetValue: farmlandNet } : {}),
    ...(withoutDonorPaid !== undefined ? { donorPaidExcludedBase: donorPaidExcluded ? withoutDonorPaid : null } : {}),
    breakdown,
    warnings,
  };
}

/**
 * gift-tax.ts STEP 7.5 orchestrator 헬퍼 — 감면농지 평가액 집계 + 5년 기감면 필터 + 감면 계산.
 *
 * - farmlandValue = Σ valuatedAmounts[idx] (giftItems[idx]가 토지이고 isFarmlandGiftReduction)
 * - farmlandNetValue = farmlandValue − 그 농지들의 assumedDebtForGift
 * - priorReductionWithin5Years = Σ farmlandReductionAmount (giftDate 전 5년 이내, §133 수증자별 누계)
 * - 감면농지 없으면(farmlandValue=0) null 반환 → 기존 동작 불변.
 *
 * @param giftItems 금번 증여 자산
 * @param valuatedAmounts giftItems 인덱스 대응 평가액 (valuationResults[idx].valuatedAmount)
 * @param priorGifts 사전증여 전체
 * @param giftDate 금번 증여일 (5년 경계 기준)
 * @param aggregatedComputedTax ㉡ 합산 산출세액
 * @param priorComputedTax ㉠ 직전 회차 산출세액 — 가산재산 몫(drop-out·사망 보정 뒤 · §58① 단서 대체 전)
 * @param netCurrentGiftValue 금번 증여세 과세가액(§47① — 비과세·불산입·인수 채무를 뺀 값)
 */
export function deriveFarmlandReduction(
  giftItems: EstateItem[],
  valuatedAmounts: number[],
  priorGifts: PriorGift[],
  giftDate: string,
  aggregatedComputedTax: number,
  priorComputedTax: number,
  netCurrentGiftValue: number,
  withoutDonorPaid?: FarmlandGiftReductionInput["withoutDonorPaid"],
): FarmlandGiftReductionResult | null {
  // 감면 대상은 토지(real_estate_land)만 — UI 토글 노출 조건과 같은 축. 카테고리를 바꾼 뒤 남은 플래그
  // (저장된 옛 이력 포함)가 건물·현금·주식에 §71 감면을 계산하던 결함 차단(RO2612 서식 대조).
  // 조특법 §71① 「농지등」 중 어선·어업권 등 토지 밖 자산은 입력 경로가 없어 대상 밖이다 — 입력을 열 때 이 가드도 넓힌다.
  const farmlandValue = giftItems.reduce(
    (s, item, idx) =>
      item.category === "real_estate_land" && item.isFarmlandGiftReduction
        ? s + (valuatedAmounts[idx] ?? 0)
        : s,
    0,
  );
  if (farmlandValue <= 0) return null; // 감면농지 미신청 — 기존 동작 불변

  const farmlandDebt = giftItems.reduce(
    (s, item) =>
      item.category === "real_estate_land" && item.isFarmlandGiftReduction ? s + (item.assumedDebtForGift ?? 0) : s,
    0,
  );

  // §133 5년 기감면 누계 (수증자별, donor 무관). §47② 10년 합산과 별개 비대칭.
  // new Date(x) 직접호출 금지(CLAUDE.md) — parseISO 통일 (gift-prior-aggregation §47② 경계와 동일 패턴)
  const boundary5yr = subYears(parseISO(giftDate), 5);
  const priorReductionWithin5Years = priorGifts.reduce((s, p) => {
    if (!p.farmlandReductionApplied) return s;
    if (isBefore(parseISO(p.giftDate), boundary5yr)) return s; // 5년 초과 제외
    return s + (p.farmlandReductionAmount ?? 0);
  }, 0);

  return calcFarmlandGiftReduction({
    farmlandValue,
    aggregatedComputedTax,
    priorComputedTax,
    priorReductionWithin5Years,
    currentTotalGiftValue: netCurrentGiftValue,
    farmlandNetValue: farmlandValue - farmlandDebt,
    limitLawRef: farmlandReductionLimitLawRef(giftDate),
    withoutDonorPaid,
  });
}

/** GiftTaxResult.farmlandReductionDetail 매핑 — breakdown·warnings 제외 (orchestrator 1줄용) */
export function toFarmlandReductionDetail(
  r: FarmlandGiftReductionResult,
): Omit<FarmlandGiftReductionResult, "breakdown" | "warnings"> {
  return {
    farmlandValue: r.farmlandValue,
    farmlandComputedTax: r.farmlandComputedTax,
    reductionLimitRemaining: r.reductionLimitRemaining,
    reductionAmount: r.reductionAmount,
    reducedFarmlandValue: r.reducedFarmlandValue,
    excessFarmlandValue: r.excessFarmlandValue,
    limitLawRef: r.limitLawRef,
    cumulative5yrReduction: r.cumulative5yrReduction,
    aggregatedComputedTax: r.aggregatedComputedTax,
    priorComputedTax: r.priorComputedTax,
    currentTotalGiftValue: r.currentTotalGiftValue,
    ...(r.farmlandNetValue !== undefined ? { farmlandNetValue: r.farmlandNetValue } : {}),
    ...(r.donorPaidExcludedBase !== undefined ? { donorPaidExcludedBase: r.donorPaidExcludedBase } : {}),
  };
}
