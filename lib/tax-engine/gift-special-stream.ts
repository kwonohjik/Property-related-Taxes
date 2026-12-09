/**
 * 조특법 증여세 특례 2-스트림 분리과세 모듈
 *
 * 법령 근거:
 *   §30의5① — 창업자금: 5억 공제, 10% 단일세율 (일반 증여세 §53·§56 §47 배제)
 *   §30의5①후단 — "2회 이상 증여받는 경우 각각의 과세가액을 합산" (기간 무관)
 *   §30의5⑪ — "창업자금 외의 다른 증여재산은 창업자금 과세가액에 가산하지 아니함" (§47② 배제)
 *   §30의5⑫ — 신청 게이트 (특례 선택 = 신청 의제로 단순화)
 *   §30의6⑤ — §30의5 제8항~제13항 준용 → §30의5⑪·⑫ 동일 적용
 *
 * 2-스트림 아키텍처:
 *   특례 스트림: 특례 자산(isSpecialTreatmentAsset=true) + 특례 prior (기간무관)
 *               → 증여일 구간의 한도·공제·세율(special-treatment-eras.ts) → §69 배제
 *               → 기납부 특례세액 차감 (priorSpecialTaxPaid)
 *   일반 스트림: 일반 자산(isSpecialTreatmentAsset=false) + 일반 prior (10년 cutoff)
 *               → §53·§53의2 공제 → §56 누진 → §57 → §58 → §69
 *
 * Pure function — DB 호출 없음.
 */

import { GIFT as GIFT_LAW } from "./legal-codes";
import { calculateProgressiveTax } from "./tax-utils";
import type {
  AssetCategory,
  EstateItem,
  GiftDeductionResult,
  GiftTaxCreditInput,
  CalculationStep,
} from "./types/inheritance-gift.types";
import type { PriorGift } from "./types/inheritance-prior-gift.types";
import type { TaxBracket } from "./types";
import type { SpecialTreatmentDonorArg } from "./gift-special-donor-gate";
import type { SpecialTreatmentDonorFacts } from "./gift-special-donor-gate";
import { calcStartupStream } from "./gift-special-stream-by-type";
import { calcFamilyBusinessStream } from "./gift-special-stream-by-type";
import type { SpecialStreamResult } from "./gift-special-stream-by-type";
import type { SpecialStreamOptions } from "./gift-special-stream-by-type";
import type { SpecialExclusionPrior } from "./gift-special-exclusion-gate";

// 유형별 스트림 계산(증여자·연령·유형 요건 → 증여일 구간 한도·공제·세율)은 gift-special-stream-by-type.ts.
export type { SpecialStreamResult, SpecialStreamOptions } from "./gift-special-stream-by-type";

// ============================================================
// 자산 귀속 분류
// ============================================================

export interface GiftItemPartition {
  /** 특례 스트림 귀속 자산 (isSpecialTreatmentAsset=true, 또는 단일 자산 전체) */
  specialItems: EstateItem[];
  /** 일반 스트림 귀속 자산 (isSpecialTreatmentAsset=false) */
  ordinaryItems: EstateItem[];
  /** 귀속 오류 여부 (N개 혼합에서 미설정 자산 존재) */
  hasUnassignedItems: boolean;
  /** 미설정 자산 수 */
  unassignedCount: number;
}

/**
 * 자산 귀속 분류 — 특례/일반 스트림 자산 분리.
 *
 * 귀속 규칙:
 *   - giftItems 1개: 전체 자동 특례 귀속 (isSpecialTreatmentAsset 무시)
 *   - giftItems N개: isSpecialTreatmentAsset 명시 필수.
 *     true  → 특례 스트림
 *     false → 일반 스트림
 *     undefined → 미설정 (hasUnassignedItems=true, validation 차단 대상)
 */
export function partitionGiftItems(giftItems: EstateItem[]): GiftItemPartition {
  if (giftItems.length === 0) {
    return {
      specialItems: [],
      ordinaryItems: [],
      hasUnassignedItems: false,
      unassignedCount: 0,
    };
  }

  // 자산 1개: 자동 특례 귀속
  if (giftItems.length === 1) {
    return {
      specialItems: giftItems,
      ordinaryItems: [],
      hasUnassignedItems: false,
      unassignedCount: 0,
    };
  }

  // 자산 N개: isSpecialTreatmentAsset 명시 필수
  const specialItems: EstateItem[] = [];
  const ordinaryItems: EstateItem[] = [];
  let unassignedCount = 0;

  for (const item of giftItems) {
    if (item.isSpecialTreatmentAsset === true) {
      specialItems.push(item);
    } else if (item.isSpecialTreatmentAsset === false) {
      ordinaryItems.push(item);
    } else {
      // undefined = 미설정
      unassignedCount++;
      // 미설정 자산은 일반 스트림으로 임시 분류 (validation이 차단하므로 도달 안 해야 함)
      ordinaryItems.push(item);
    }
  }

  return {
    specialItems,
    ordinaryItems,
    hasUnassignedItems: unassignedCount > 0,
    unassignedCount,
  };
}

// ============================================================
// 사전증여 prior 필터링
// ============================================================

/**
 * 특례 prior 필터 — specialTreatmentType이 있는 prior만 반환.
 * 이들은 §47② 일반 합산에서 제외되고 특례 스트림에서만 기간무관 합산됨.
 *
 * §30의5⑪: "창업자금 외의 다른 증여재산은 창업자금 과세가액에 가산하지 아니함"
 * (역으로: 창업자금 prior는 일반 합산에서 제외해야 함)
 */
export function filterSpecialPriors(
  priorGifts: PriorGift[],
  treatmentType: "startup" | "family_business",
): PriorGift[] {
  return priorGifts.filter(
    (p) => p.specialTreatmentType === treatmentType,
  );
}

/**
 * 일반 prior 필터 — specialTreatmentType이 없는 prior만 반환.
 * §47② 10년 cutoff 합산 대상.
 *
 * §30의5⑪: specialTreatmentType 설정 prior는 §47② 일반 합산에서 제외.
 */
export function filterOrdinaryPriors(priorGifts: PriorGift[]): PriorGift[] {
  return priorGifts.filter((p) => p.specialTreatmentType === undefined);
}

// ============================================================
// 특례 귀속 가능 재산 종류 판정 — UI ⑤·validateStep ⑧·Zod ⑩⑫ 단일 진실
// ============================================================

/** 소득세법 §94① 양도소득세 과세대상 재산 카테고리 — 창업자금 특례 제외 대상 (조특령 §27의5①) */
const INCOME_TAX_94_1_CATEGORIES: ReadonlySet<AssetCategory> = new Set([
  "real_estate_land", // §94①1 토지
  "real_estate_building", // §94①1 건물
  "real_estate_apartment", // §94①1 건물(공동주택)
  "listed_stock", // §94①3 주식
  "unlisted_stock", // §94①3 주식
]);

/**
 * 특례 귀속 가능 재산 종류 판정.
 *
 * - startup (§30의5① 전단 + 조특령 §27의5①): "토지·건물 등 대통령령으로 정하는 재산
 *   (= 소득세법 §94①에 따른 재산)을 제외한 재산" — 부동산·주식은 창업자금 불가.
 *   cash·financial·other 등은 허용 (financial 내 일부 §94① 해당 가능성은 차단하지 않고
 *   허용 — false positive 차단 방지, 안내는 UI 캡션).
 * - family_business (§30의6①): "해당 가업의 주식 또는 출자지분" — 주식만 허용.
 *   출자지분은 unlisted_stock 카테고리로 입력.
 */
export function isSpecialTreatmentEligibleCategory(
  category: AssetCategory,
  specialTreatment: "startup" | "family_business",
): boolean {
  if (specialTreatment === "family_business") {
    return category === "listed_stock" || category === "unlisted_stock";
  }
  return !INCOME_TAX_94_1_CATEGORIES.has(category);
}

/** 차단 사유 문구 (validateStep ⑧·Zod ⑩⑫·UI ⑤ 공용) */
export const SPECIAL_TREATMENT_CATEGORY_BLOCK_REASON: Record<
  "startup" | "family_business",
  string
> = {
  startup:
    "소득세법 §94①의 양도소득세 과세대상 재산(토지·건물·주식 등)은 창업자금 과세특례 대상이 아닙니다 (조특법 §30의5① · 시행령 §27의5①)",
  family_business:
    "가업승계 과세특례는 가업의 주식·출자지분만 대상입니다 (조특법 §30의6①)",
};

/**
 * 특례 스트림 계산 통합 진입점.
 *
 * @param specialItemsValue 특례 귀속 자산 평가액 합계
 * @param specialPriors 특례 prior 배열 (specialTreatmentType 일치분)
 * @param creditInput 증여세 세액공제 입력
 * @param giftDate 증여일 — 한도·공제·세율·연령 요건 구간(special-treatment-eras.ts)
 * @param donor 증여자 사실(§30의5①·§30의6① 증여자 요건) — 필수. 상속세 사전증여 행(과세 사실 기록)은 `"recorded"`
 * @param exclusionPriors 중복 적용 배제(§30의5⑭·§30의6⑦) 판정용 사전증여 — 필수(빠진 호출부를 TypeScript가 잡게).
 *   동시증여는 모든 건 목록의 특례 행 합집합(`specialExclusionPriorsUnion`). `"recorded"` 호출은 판정하지 않는다
 * @param options 상속세 사전증여 행(과세 사실 기록)은 `ageRequirementRecorded` — 연령 요건을 다시 묻지 않는다
 */
export function calcSpecialTreatmentStream(
  specialItemsValue: number,
  specialPriors: PriorGift[],
  creditInput: GiftTaxCreditInput,
  giftDate: string,
  donor: SpecialTreatmentDonorArg,
  exclusionPriors: ReadonlyArray<SpecialExclusionPrior>,
  options: SpecialStreamOptions = {},
): SpecialStreamResult {
  if (!creditInput.specialTreatment) {
    // specialTreatment 미선택: 이 함수에 도달하면 안 됨 (방어 코드)
    return {
      aggregatedValue: 0,
      eligibleValue: 0,
      taxBase: 0,
      grossSpecialTax: 0,
      priorSpecialTaxPaid: 0,
      finalTax: 0,
      isEligible: false,
      ineligibleReason: "특례 미선택",
      excessToOrdinary: 0,
      breakdown: [],
      warnings: [],
    };
  }

  if (creditInput.specialTreatment === "startup") {
    return calcStartupStream(specialItemsValue, specialPriors, creditInput, giftDate, donor, exclusionPriors, options);
  }
  return calcFamilyBusinessStream(specialItemsValue, specialPriors, creditInput, giftDate, donor, exclusionPriors, options);
}

/**
 * 특례 요건(증여자·중복 적용 배제·연령·창업자금 투자 완료·가업 영위 10년) 충족 여부 — 금액과 무관하다. 결과
 * echo(`specialTreatmentEligible`)와 같은 판정을 ⑤·⑧(연부연납 §71②2호 15년 상한 등)이 쓴다. 특례 미선택이면 false.
 * 증여자 사실·배제 판정용 사전증여(§30의5⑭·§30의6⑦)는 필수 — 빠뜨린 호출부를 TypeScript가 잡게 한다.
 */
export function isSpecialTreatmentEligible(
  facts: SpecialTreatmentRequirementFacts,
  giftDate: string,
  donor: SpecialTreatmentDonorFacts,
  exclusionPriors: ReadonlyArray<SpecialExclusionPrior>,
): boolean {
  return calcSpecialTreatmentStream(0, [], { isFiledOnTime: false, ...facts }, giftDate, donor, exclusionPriors).isEligible;
}

/** 특례 요건 판정에 쓰는 입력 — 금액·신고 여부 제외 */
export type SpecialTreatmentRequirementFacts = Pick<
  GiftTaxCreditInput,
  | "specialTreatment"
  | "startupInvestmentCompleted"
  | "familyBusinessYears"
  | "specialTreatmentDoneeAge"
  | "specialTreatmentDonorAge"
  | "specialTreatmentDoneeMarried"
>;

// ============================================================
// 일반 스트림 결과 타입
// ============================================================

export interface OrdinaryStreamResult {
  /** 일반 스트림 합산 과세가액 (일반 자산 + 일반 prior 10년 합산) */
  aggregatedValue: number;
  /** 일반 스트림 과세표준 (§53 공제 후) */
  taxBase: number;
  /** 일반 스트림 산출세액 (§56 누진세율) */
  computedTax: number;
  /** 세대생략 할증액 (§57) */
  generationSkipSurcharge: number;
  /** 최종 일반 스트림 세액 (§58·§69 적용 후) */
  finalTax: number;
  breakdown: CalculationStep[];
  warnings: string[];
}

/**
 * 일반 스트림 세액 계산.
 *
 * 기존 calcGiftTax 파이프라인을 그대로 따르되,
 * 입력으로 일반 자산·일반 prior만 전달받아 실행.
 *
 * §47② 10년 합산은 aggregatePriorGiftsForGift를 거친 ordinaryPriorTotal로 직접 전달.
 * §57 세대생략·§58 기납부·§69 신고세액공제는 일반 스트림에만 적용됨.
 *
 * @param ordinaryNetValue 일반 스트림 자산 순 과세가액 (비과세·채무 차감 후)
 * @param ordinaryPriorTotal §47② 10년 내 일반 prior 합산액
 * @param deductionInput 증여공제 입력 (§53·§53의2)
 * @param brackets 누진세율 구간
 * @param generationSkipSurchargeAmount §57 세대생략 할증액 (호출자 산출값 전달)
 * @param priorPaidCredit §58 기납부세액공제 (호출자 산출값 전달)
 * @param filingCredit §69 신고세액공제 (호출자 산출값 전달)
 */
export function calcOrdinaryGiftStream(params: {
  ordinaryNetValue: number;
  ordinaryPriorTotal: number;
  deductionInput: GiftDeductionResult;
  brackets: TaxBracket[];
  generationSkipSurchargeAmount: number;
  priorPaidCredit: number;
  filingCredit: number;
  foreignTaxCredit: number;
}): OrdinaryStreamResult {
  const {
    ordinaryNetValue,
    ordinaryPriorTotal,
    deductionInput: deductionResult,
    brackets,
    generationSkipSurchargeAmount,
    priorPaidCredit,
    filingCredit,
    foreignTaxCredit,
  } = params;

  const breakdown: CalculationStep[] = [];

  // 합산 과세가액
  const aggregatedValue = ordinaryNetValue + ordinaryPriorTotal;
  breakdown.push({
    label: "일반 스트림 합산 증여가액",
    amount: aggregatedValue,
    lawRef: GIFT_LAW.TAXABLE_VALUE,
    note: `일반 자산 ${ordinaryNetValue.toLocaleString("ko-KR")} + 일반 prior ${ordinaryPriorTotal.toLocaleString("ko-KR")}`,
  });

  // §53 공제
  const totalDeduction = deductionResult.totalDeduction;
  breakdown.push({
    label: "일반 스트림 증여재산공제 (§53·§53의2)",
    amount: -totalDeduction,
    lawRef: GIFT_LAW.GIFT_DEDUCTION,
  });

  // 과세표준
  const TAX_BASE_MIN = 500_000;
  const rawTaxBase = Math.max(0, aggregatedValue - totalDeduction);
  const taxBase = rawTaxBase < TAX_BASE_MIN ? 0 : rawTaxBase;
  breakdown.push({
    label: "일반 스트림 과세표준 (§55)",
    amount: taxBase,
    lawRef: GIFT_LAW.TAX_BASE,
    note: taxBase === 0 && rawTaxBase > 0
      ? `50만원 미만(${rawTaxBase.toLocaleString("ko-KR")}) — 과세 없음`
      : undefined,
  });

  // §56 누진세율
  const computedTax = calculateProgressiveTax(taxBase, brackets);
  breakdown.push({
    label: "일반 스트림 산출세액 (§56)",
    amount: computedTax,
    lawRef: GIFT_LAW.TAX_RATE,
  });

  // §57 세대생략 할증 (호출자가 산출, 여기서 합산만)
  if (generationSkipSurchargeAmount > 0) {
    breakdown.push({
      label: "일반 스트림 세대생략 할증 (§57)",
      amount: generationSkipSurchargeAmount,
      lawRef: GIFT_LAW.GENERATION_SKIP,
    });
  }
  const totalWithSurcharge = computedTax + generationSkipSurchargeAmount;

  // §58 기납부세액공제 (호출자가 산출)
  if (priorPaidCredit > 0) {
    breakdown.push({
      label: "일반 스트림 §58 기납부세액공제",
      amount: -priorPaidCredit,
      lawRef: GIFT_LAW.PRIOR_TAX_CREDIT,
    });
  }

  // §59 외국납부세액공제
  if (foreignTaxCredit > 0) {
    breakdown.push({
      label: "일반 스트림 §59 외국납부세액공제",
      amount: -foreignTaxCredit,
    });
  }

  // §69 신고세액공제 (호출자가 산출)
  if (filingCredit > 0) {
    breakdown.push({
      label: "일반 스트림 §69 신고세액공제",
      amount: -filingCredit,
      lawRef: GIFT_LAW.TAX_BASE, // §69 법령 상수는 TAX_CREDIT.FILING_CREDIT이나 GIFT_LAW에 없으므로 참조 생략
    });
  }

  const finalTax = Math.max(
    0,
    totalWithSurcharge - priorPaidCredit - foreignTaxCredit - filingCredit,
  );
  breakdown.push({
    label: "일반 스트림 결정세액",
    amount: finalTax,
  });

  return {
    aggregatedValue,
    taxBase,
    computedTax,
    generationSkipSurcharge: generationSkipSurchargeAmount,
    finalTax,
    breakdown,
    warnings: [],
  };
}
