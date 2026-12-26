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
 *               → 기납부 특례세액 차감 (priorSpecialTaxPaid — §58② 한도 안)
 *   일반 스트림: 일반 자산(isSpecialTreatmentAsset=false) + 일반 prior (10년 cutoff)
 *               → §53·§53의2 공제 → §56 누진 → §57 → §58 → §69
 *
 * Pure function — DB 호출 없음.
 */

import type {
  AssetCategory,
  EstateItem,
  GiftTaxCreditInput,
} from "./types/inheritance-gift.types";
import type { PriorGift } from "./types/inheritance-prior-gift.types";
import type { SpecialTreatmentDonorArg } from "./gift-special-donor-gate";
import type { SpecialTreatmentDonorFacts } from "./gift-special-donor-gate";
import { GIFT, TAX_CREDIT } from "./legal-codes";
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
 * 특정법인과의 거래를 통한 이익(상증법 §45의5①) — 수증자가 창업에 쓸 자금을 받은 것이 아니라 계산된 금액을 증여받은 것으로 보는 이익이다.
 * 창업자금의 뜻(조특령 §27의5②)에 맞지 않아 특례 귀속을 막는다(사용자 결정 2026-12-26). 명시해 제외한 규정·해석례는 찾지 못했다.
 */
const SPECIFIC_CORP_BLOCK_REASON = `특정법인과의 거래를 통한 이익(${GIFT.SPECIFIC_CORP})은 창업에 직접 쓰는 자금이 아니어서 창업자금 과세특례 대상으로 보지 않습니다 (${TAX_CREDIT.STARTUP_FUND_USE})`;

/** 이 재산을 특례에 귀속할 수 없는 까닭 — 없으면 null (validateStep ⑧·Zod ⑩·UI ⑤ 공용) */
export function specialTreatmentBlockReason(
  item: { category: AssetCategory; deemedGiftTaxCap?: unknown },
  specialTreatment: "startup" | "family_business",
): string | null {
  if (!isSpecialTreatmentEligibleCategory(item.category, specialTreatment)) return SPECIAL_TREATMENT_CATEGORY_BLOCK_REASON[specialTreatment];
  if (item.deemedGiftTaxCap === undefined) return null;
  return specialTreatment === "startup" ? SPECIFIC_CORP_BLOCK_REASON : SPECIAL_TREATMENT_CATEGORY_BLOCK_REASON.family_business;
}

/** 특례에 귀속한 재산 중 귀속할 수 없는 것이 있으면 안내 문구 — 엔진과 같이 합산배제증여재산을 뺀 뒤 1건이면 자동 귀속으로 본다 (⑧·⑩ 공용) */
export function ineligibleSpecialItemsMessage(
  items: readonly EstateItem[],
  specialTreatment: "startup" | "family_business",
): string | null {
  const special = partitionGiftItems(items.filter((i) => !i.isAggregationExcludedGift)).specialItems;
  const reasons = special.flatMap((i) => specialTreatmentBlockReason(i, specialTreatment) ?? []);
  return reasons.length === 0 ? null : `특례 귀속 불가 재산 ${reasons.length}개 — ${[...new Set(reasons)].join(" / ")}`;
}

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
      priorSpecialTaxCredit: 0,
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
