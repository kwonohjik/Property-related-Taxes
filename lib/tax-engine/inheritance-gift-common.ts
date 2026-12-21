/**
 * 상속세·증여세 공통 유틸 (상증법 §13·§26·§27·§47)
 *
 * - §26 누진세율 구간 (상속세·증여세 공통)
 * - 세대생략 할증과세 (§27 상속 / §57 증여)
 * - 10년 이내 사전증여재산 합산 (§13 / §47)
 * - 장례비 공제 계산 (§14)
 * - 1000원 미만 절사 (과세표준)
 */

import { differenceInYears, isBefore, subYears } from "./utc-date";
import { INH, GIFT } from "./legal-codes";
import {
  applyRate,
  calculateProgressiveTax,
  safeMultiplyThenDivide,
  truncateToThousand,
} from "./tax-utils";
import type {
  CalculationStep,
  PriorGift,
  GenerationSkipSurchargeDetail,
  DonorGroup,
  Heir,
} from "./types/inheritance-gift.types";
import type { TaxBracket as TaxBracketBase } from "./types";
import type { PriorAggregationResult } from "./gift-prior-aggregation";
import type { LegalShareResult } from "./inheritance-legal-share";
import { isRenouncedHeir } from "./inheritance-legal-share";

// ============================================================
// 영리법인 수유자 판정 — UI·엔진 단일 진실
// ============================================================

/**
 * 영리법인 수유자 판정 — `relation === "corporate"` AND `isForProfit !== false`.
 *
 * - 영리법인(undefined·true): §3의2② 상속세 면제·별도 배부 → 협의분할 제외·per-heir finalTax=0.
 * - 비영리법인(false): 상속세 납세의무 → 협의분할 대상·수유자처럼 과세.
 *
 * UI(HeirAllocationInput)와 엔진(inheritance-allocation)이 공용해 dual-truth 방지.
 * 기준: HeirComposition.tsx 영리법인 토글 `checked={isForProfit !== false}`(영리 기본 ON)과 일치.
 */
export function isForProfitCorporate(
  h: Pick<Heir, "relation" | "isForProfit">,
): boolean {
  return h.relation === "corporate" && h.isForProfit !== false;
}

/**
 * 상속세 납부의무자 판정 (§3의2① — 상속인 또는 수유자).
 *
 * 민법 §1000 순위 자동판정: 실제 상속인 = `computeLegalShares.shares` 멤버
 * (선순위 존재 시 후순위는 shares에서 제외 — 장례비 배분과 동일 단일진실).
 * 수유자(legatee)는 법정상속분이 없어 shares에 없으나 유증으로 납세의무 → OR 포함.
 * 영리법인은 §3의2① 단서로 납부의무 제외.
 *
 * 후순위 "기타(other)"·인척(며느리 등 사전증여만 받은 비상속인)은 false
 * → ⑪ 산출세액 배부·⑫ 증여세액공제 대상에서 제외(§3의2①·§28② 후단).
 * 그들의 사전증여세액공제는 §28② 본문으로 ⑩에서 처리.
 *
 * @param h 상속인·수유자 정보
 * @param legalShares computeLegalShares 결과 (순위 자동판정 단일진실)
 */
export function isInheritanceTaxPayer(
  h: Heir,
  legalShares: LegalShareResult,
): boolean {
  if (isForProfitCorporate(h)) return false; // 영리법인 §3의2① 단서 제외
  // 수유자(유증)·비영리법인은 재산을 받아 §3의2① 납세의무(법정상속분 없어 shares 비멤버).
  if (h.relation === "legatee" || h.relation === "corporate") return true;
  // 상속포기자(직계비속·직계존속 isHeir===false): 법정상속분은 없지만 상속인(상증법 §2 4호)이라
  //   §3의2① 「각자가 받았거나 받을 재산」(사전증여 가산분 포함) 기준 납부의무 — 서면-2019-상속증여-1034.
  if (isRenouncedHeir(h)) return true;
  // 그 외 혈족·인척: 민법 §1000 순위상 실제 상속인(shares 멤버)만.
  //   후순위 other·인척(며느리 등 사전증여만)은 shares 비멤버 → false.
  return legalShares.shares.some((s) => s.heirId === h.id);
}

// ============================================================
// §26 상속세·증여세 누진세율 구간 (법정 기본값)
// DB에서 다른 세율을 로드하면 이 값을 대체해야 함
// ============================================================

/** §26 기본 누진세율 구간 (상속세·증여세 공용) */
export const DEFAULT_INHERITANCE_GIFT_BRACKETS: TaxBracketBase[] = [
  { min: 0,               max: 100_000_000,   rate: 0.10, deduction: 0           },
  { min: 100_000_001,     max: 500_000_000,   rate: 0.20, deduction: 10_000_000  },
  { min: 500_000_001,     max: 1_000_000_000, rate: 0.30, deduction: 60_000_000  },
  { min: 1_000_000_001,   max: 3_000_000_000, rate: 0.40, deduction: 160_000_000 },
  { min: 3_000_000_001,   max: null,          rate: 0.50, deduction: 460_000_000 },
];

// ============================================================
// 누진세율 적용 (§26 / §56)
// ============================================================

/**
 * 상속세·증여세 산출세액 계산 (§26 / §56)
 *
 * @param taxBase 과세표준 (1,000원 미만 절사 후 전달)
 * @param brackets 세율 구간 (기본값: DEFAULT_INHERITANCE_GIFT_BRACKETS)
 */
export function calcInheritanceGiftTax(
  taxBase: number,
  brackets: TaxBracketBase[] = DEFAULT_INHERITANCE_GIFT_BRACKETS,
): number {
  if (taxBase <= 0) return 0;
  return calculateProgressiveTax(taxBase, brackets);
}

/**
 * 과세표준에 적용되는 누진세율 구간의 한계세율·누진공제 조회 (§26 / §56).
 *
 * 산출세액 산식 표시용 echo — `calcInheritanceGiftTax`(=`calculateProgressiveTax`)는
 * 결과액만 반환하므로, 적용 세율·누진공제를 별도로 노출하기 위한 순수 조회 함수.
 * 계산 로직에는 영향 없음 (동일 brackets로 동일 bracket 선택).
 *
 * @param taxBase 과세표준
 * @param brackets 세율 구간 (기본값: DEFAULT_INHERITANCE_GIFT_BRACKETS)
 * @returns { rate, deduction } — taxBase<=0 이면 { 0, 0 }
 */
export function findApplicableBracket(
  taxBase: number,
  brackets: TaxBracketBase[] = DEFAULT_INHERITANCE_GIFT_BRACKETS,
): { rate: number; deduction: number } {
  if (taxBase <= 0) return { rate: 0, deduction: 0 };
  const b =
    brackets.find((x) => x.max === null || taxBase <= x.max) ??
    brackets[brackets.length - 1];
  return { rate: b.rate, deduction: b.deduction };
}

// ============================================================
// 세대생략 할증과세 (§27 / §57)
// ============================================================

/**
 * 세대생략 할증과세 계산 (§27 상속 / §57 증여)
 *
 * 기본 할증율: 30%
 * 미성년자 수증인 + 세대생략 재산가액이 20억 초과인 경우: 40%
 *
 * §27 ① 안분 계산 (상속세): 전체 상속인 중 일부만 세대생략인 경우
 *   할증세액 = 산출세액 × (세대생략 해당 재산 / 전체 상속재산) × 할증율
 *   generationSkipAssetAmount, totalEstateValue 미제공 시 전체 산출세액에 적용.
 *
 * @param computedTax 산출세액 (세대생략 전)
 * @param isGenerationSkip 세대생략 여부
 * @param isMinorDonee 수증인이 미성년자 여부
 * @param taxBase 과세표준 (fallback용)
 * @param mode 'inheritance' = §27, 'gift' = §57
 * @param generationSkipAssetAmount 세대생략 해당 상속재산가액 (안분용, 상속세만)
 * @param totalEstateValue 전체 상속재산가액 (안분용, 상속세만)
 * @param nonHeirNonLegateeGifts 상속인·수유자 외 자(영리법인 등)가 받은 사전증여 가산가액
 *   서면인터넷방문상담4팀-1447, 2008.6.17.: §27 ① 분모 "총상속재산가액"에서 상속인·수유자가 아닌 자(영리법인 등)의 증여재산은 차감.
 *   분모 = totalEstateValue − nonHeirNonLegateeGifts. 상속세만 적용 (gift 모드는 무시).
 * @param assetValueForThreshold 40% 판정 기준 재산가액 (미제공 시 상속: generationSkipAssetAmount ?? totalEstateValue, 증여: taxBase로 fallback)
 * @param eventDate 상속개시일·증여일(YYYY-MM-DD) — 2016.1.1. 전이면 40% 없이 30%(`isGenerationSkip40Era`). 미전달 = 현행.
 */
/**
 * §27②·§57② 미성년 20억 초과 40% 할증의 시행일 — 법률 제13557호(2015.12.15.) 부칙 §2
 * 「이 법 시행(2016.1.1.) 이후 상속이 개시되거나 증여받는 경우부터 적용」. 그 전은 30% 단일(2015.12.31. 시행본 §27·§57).
 */
export const GENERATION_SKIP_40_FROM = "2016-01-01";

/** 40% 할증 시행 구간인가 — 날짜 없으면 현행으로 본다(종전 호출 동작 불변). */
export function isGenerationSkip40Era(eventDate?: string): boolean {
  return !eventDate || eventDate >= GENERATION_SKIP_40_FROM;
}

export function calcGenerationSkipSurcharge(
  computedTax: number,
  isGenerationSkip: boolean,
  isMinorDonee: boolean,
  taxBase: number,
  mode: "inheritance" | "gift" = "inheritance",
  generationSkipAssetAmount?: number,
  totalEstateValue?: number,
  nonHeirNonLegateeGifts?: number,
  assetValueForThreshold?: number,
  eventDate?: string,
): { surchargeAmount: number; breakdown: CalculationStep[] } {
  if (!isGenerationSkip || computedTax <= 0) {
    return { surchargeAmount: 0, breakdown: [] };
  }

  const SURCHARGE_THRESHOLD = 2_000_000_000; // 20억

  // §27 ② / §57 ②: 미성년자 수증인 + 세대생략 재산가액 20억 초과 → 40%, 그 외 → 30%
  // 판정 기준: assetValueForThreshold (명시 전달) → 상속: generationSkipAssetAmount ?? totalEstateValue → taxBase(fallback)
  const thresholdValue =
    assetValueForThreshold ??
    (mode === "inheritance"
      ? (generationSkipAssetAmount ?? totalEstateValue ?? taxBase)
      : taxBase);
  const surchargeRate =
    isMinorDonee && isGenerationSkip40Era(eventDate) && thresholdValue > SURCHARGE_THRESHOLD ? 0.4 : 0.3;

  const lawRef = mode === "inheritance" ? INH.GENERATION_SKIP : GIFT.GENERATION_SKIP;

  // §27 ① 안분: 세대생략 재산가액이 제공된 경우 안분 비율 적용
  // 곱셈 먼저 수행하여 소수점 오차 방지
  const hasProration =
    mode === "inheritance" &&
    generationSkipAssetAmount != null &&
    totalEstateValue != null &&
    totalEstateValue > 0;

  let surchargeAmount: number;
  const breakdown: CalculationStep[] = [];

  if (hasProration) {
    // 안분 분모 보정: 상속세만 — 영리법인 등 상속인·수유자 외 자가 받은 증여재산 차감 (서서이-1447)
    const denominatorAdjustment =
      mode === "inheritance" && nonHeirNonLegateeGifts != null
        ? nonHeirNonLegateeGifts
        : 0;
    const adjustedDenominator = totalEstateValue! - denominatorAdjustment;

    // PDF 종합사례 (책 1864): floor(산출세액 × 세대생략재산 / 분모 × 할증율) — 단일 floor.
    // 큰 값 곱셈이 2^53 초과 가능 → 할증율을 정수(×10)로 올려 safeMultiplyThenDivide BigInt 단일 floor (§57 경로와 동일).
    const surchargeRateTenths = Math.round(surchargeRate * 10); // 0.3 → 3, 0.4 → 4
    surchargeAmount = safeMultiplyThenDivide(
      computedTax * surchargeRateTenths,
      generationSkipAssetAmount!,
      adjustedDenominator * 10,
    );
    breakdown.push({
      label: `세대생략 할증 — 안분기준 (산출세액 × (세대생략재산) / (분모))`,
      amount: safeMultiplyThenDivide(
        computedTax,
        generationSkipAssetAmount!,
        adjustedDenominator,
      ),
      note: `${generationSkipAssetAmount!.toLocaleString("ko-KR")} / ${adjustedDenominator.toLocaleString("ko-KR")}${
        denominatorAdjustment > 0
          ? ` (총상속 ${totalEstateValue!.toLocaleString("ko-KR")} − 영리법인 등 ${denominatorAdjustment.toLocaleString("ko-KR")})`
          : ""
      }`,
      lawRef,
    });
  } else {
    surchargeAmount = applyRate(computedTax, surchargeRate);
  }

  breakdown.push({
    label: `세대생략 할증 (${surchargeRate * 100}% — ${
      surchargeRate === 0.4 ? "미성년자·20억 초과" : "기본"
    })${hasProration ? " [안분 적용]" : ""}`,
    amount: surchargeAmount,
    lawRef,
  });

  return { surchargeAmount, breakdown };
}

// ============================================================
// §57 할증과세 한도 산식 (Phase A — 사례 2 PDF ⑧⑨⑩⑪⑫⑬ 재현용)
// ============================================================

/** 상증령 §46의3② 시행일(대통령령 제26960호, 2016.2.5.) — 이날부터 ⑩ 공제한도 없이 종전 할증과세액 전액 차감 */
const SURCHARGE_PRIOR_PAID_FROM = "2016-02-05";

/**
 * 증여세 §57 세대생략 할증과세 + 한도 안분 (donorGroup="B" 일 때만 활성).
 *
 * 산식 (PDF 사례 2 박스):
 *   ⑧ surchargeBase = floor(⑦ × 비율 × 할증율)
 *     비율 = (부모 제외 직계존속 ① 누계 + 현 회차 ①) / (priorTotal + 현 회차 ①)
 *     할증율 = 0.30 원칙 / 0.40 미성년+20억 초과
 *   ⑩ surchargeCreditLimit = floor(⑦ × ⑤_prior / ⑤ × 할증율) — 2016.2.5. 전 증여만 (이후는 null)
 *   ⑪ priorSurchargeCredit = Min(⑨, ⑩) — 2016.2.5. 이후 증여는 ⑨ 그대로 (상증령 §46의3②)
 *   ⑫ additionalSurcharge = Max(0, ⑧ − ⑪)
 *   ⑬ totalComputedTaxWithSurcharge = ⑦ + ⑫
 *
 * @param computedTax 산출세액 ⑦
 * @param donorGroup 현재 증여자 그룹 — "B" 일 때만 §57 활성
 * @param isMinorDonee 수증자 미성년 여부
 * @param currentGiftValue 금번 증여재산가액 ① (할증율 40% 판정 기준)
 * @param priorAggregation 사전증여 합산 결과
 * @param aggregatedTaxBase 금번 합산과세표준 ⑤
 * @param giftDate 금번 증여일 (YYYY-MM-DD) — 40% 시행일·§46의3① 시행일·부칙 §9 판정
 * @param isSubstituteGift §57① 단서 — 최근친 직계비속 사망 시 할증 배제 여부
 *
 * 40% (상증법 §57① 괄호, 2016.1.1. 이후 증여분 — 법률 제13557호 부칙 §2):
 *   미성년 + 증여재산가액 20억 초과. 2016.2.5. 이후 증여는 그 가액에 §47② 가산분을 포함한다(상증령 §46의3①).
 *   2016.1.1.~2.4. 증여는 §46의3① 시행 전이라 금번 증여분만으로 판정한다.
 *   40%여도 2016.1.1. 전 증여분은 30%로 안분 계산한다(상증령 부칙(제26960호) §9 · 법령해석과-3102).
 */
export function calcGiftGenerationSkipSurchargeWithLimit(
  computedTax: number,
  donorGroup: DonorGroup,
  isMinorDonee: boolean,
  currentGiftValue: number,
  priorAggregation: PriorAggregationResult,
  aggregatedTaxBase: number,
  giftDate: string,
  isSubstituteGift?: boolean,
): {
  detail: GenerationSkipSurchargeDetail | null;
  additionalSurcharge: number;
  breakdown: CalculationStep[];
} {
  // §57 적용 조건: 그룹 B (조부모 → 손자녀) 만
  if (donorGroup !== "B" || computedTax <= 0) {
    return { detail: null, additionalSurcharge: 0, breakdown: [] };
  }

  // §57① 단서: 증여자의 최근친 직계비속이 사망하여 그 사망자의 최근친인 직계비속이
  // 증여받은 경우 → 할증 전액 배제 (예: 조부→손자, 부(父) 사망 케이스)
  if (isSubstituteGift) {
    return {
      detail: null,
      additionalSurcharge: 0,
      breakdown: [
        {
          label: "§57① 단서 적용 — 최근친 직계비속 사망으로 할증 배제",
          amount: 0,
          lawRef: GIFT.GENERATION_SKIP_PROVISO,
        },
      ],
    };
  }

  const SURCHARGE_THRESHOLD_FOR_40 = 2_000_000_000;
  // 비율 분자: 부모 제외 직계존속 ① 누계 + 현 회차 ① (donorGroup="B" 이므로 현 회차 ① 전체 포함)
  const nonParentLinealTotal =
    priorAggregation.nonParentLinealAmount + currentGiftValue;
  const totalGiftAmount = priorAggregation.totalAmount + currentGiftValue;
  const thresholdValue =
    giftDate >= "2016-02-05" ? totalGiftAmount : currentGiftValue;
  const surchargeRate =
    isMinorDonee &&
    isGenerationSkip40Era(giftDate) &&
    thresholdValue > SURCHARGE_THRESHOLD_FOR_40
      ? 0.4
      : 0.3;
  const ratio = totalGiftAmount === 0 ? 0 : nonParentLinealTotal / totalGiftAmount; // 표시(⑧ 라벨·detail)용
  const surchargeRateTenths = Math.round(surchargeRate * 10); // 0.3 → 3, 0.4 → 4

  // ⑧ 단일 floor — ⑩과 동일하게 할증율 정수(×10) + safeMultiplyThenDivide BigInt 경로.
  //   종전 float 곱(computedTax × ratio × rate)은 큰 값에서 1원 미달 가능·⑩과 방식 불일치 (P-12).
  //   floor(computedTax × 비부모직계 / 전체 × rate) = safeMultiplyThenDivide(computedTax×tenths, 비부모직계, 전체×10).
  //   40%인데 2016.1.1. 전 증여분이 있으면 그 부분만 30% — 두 부분을 각각 절사해 더한다(부칙 §9).
  const pre2016Amount =
    surchargeRate === 0.4 ? priorAggregation.nonParentLinealPre2016Amount : 0;
  const portion = (amount: number, tenths: number) =>
    totalGiftAmount === 0
      ? 0
      : safeMultiplyThenDivide(computedTax * tenths, amount, totalGiftAmount * 10);
  const pre2016Split =
    pre2016Amount > 0
      ? {
          pre2016Amount,
          laterAmount: nonParentLinealTotal - pre2016Amount,
          totalAmount: totalGiftAmount,
          pre2016Surcharge: portion(pre2016Amount, 3),
          laterSurcharge: portion(nonParentLinealTotal - pre2016Amount, 4),
        }
      : undefined;
  const surchargeBase = pre2016Split
    ? pre2016Split.pre2016Surcharge + pre2016Split.laterSurcharge
    : portion(nonParentLinealTotal, surchargeRateTenths);

  // ⑩ 한도 = ⑦ × ⑤_prior / ⑤ × 할증율 (단일 floor) — 2016.2.5. 전 증여만.
  //   한도식 근거는 시행령 신설 전 해석(서면4팀-3707·재산세과-818)뿐이다. 2016.2.5. 신설된
  //   상증령 §46의3②는 「− 종전에 납부한 할증과세액(음수면 영)」만 정하고 한도를 두지 않으므로
  //   그 이후 증여는 문언대로 ⑨ 전액을 뺀다(사용자 결정 2026-12-05).
  //   2016.1.1.~2.4. 40%(부칙 §9 분리 포함)는 한도 할증율도 40% 그대로 — 종전 동작 유지.
  // 곱셈이 MAX_SAFE_INTEGER 초과 가능 → 할증율을 정수 분자(×10)로 올려
  // safeMultiplyThenDivide BigInt 경로에서 단일 floor 의미 보존
  const limitApplies = giftDate < SURCHARGE_PRIOR_PAID_FROM;
  const surchargeCreditLimit = !limitApplies
    ? null
    : aggregatedTaxBase === 0
      ? 0
      : safeMultiplyThenDivide(
          computedTax * surchargeRateTenths,
          priorAggregation.priorAddedTaxBase,
          aggregatedTaxBase * 10,
        );

  // ⑨ 종전에 납부한 할증과세액(상증령 §46의3②) — 부과제척기간 만료로 부과되지 아니한 회차 ⑫는 뺀다(gift-prior-aggregation.ts)
  const priorPaidSurcharge = priorAggregation.paidAdditionalSurcharge ?? priorAggregation.totalAdditionalSurcharge;
  // ⑪ 차감 기할증과세액
  const priorSurchargeCredit =
    surchargeCreditLimit === null
      ? priorPaidSurcharge
      : Math.min(priorPaidSurcharge, surchargeCreditLimit);

  // ⑫ 추가 할증세액
  const additionalSurcharge = Math.max(0, surchargeBase - priorSurchargeCredit);

  const detail: GenerationSkipSurchargeDetail = {
    surchargeBase,
    nonParentLinealRatio: ratio,
    surchargeRate,
    priorAdditionalCumulative: priorPaidSurcharge,
    surchargeCreditLimit,
    priorSurchargeCredit,
    additionalSurcharge,
    totalComputedTaxWithSurcharge: computedTax + additionalSurcharge,
    ...(pre2016Split ? { pre2016Split } : {}),
  };

  const breakdown: CalculationStep[] = [
    pre2016Split
      ? {
          label: "⑧ 할증과세 (2016.1.1. 전 증여분 30% + 그 밖의 증여분 40%)",
          amount: surchargeBase,
          lawRef: GIFT.SURCHARGE_MINOR_PRE2016_ADDENDA,
          note: `${pre2016Split.pre2016Surcharge.toLocaleString("ko-KR")} + ${pre2016Split.laterSurcharge.toLocaleString("ko-KR")}`,
        }
      : {
          label: `⑧ 할증과세 (⑦ × ${(ratio * 100).toFixed(0)}% × ${surchargeRate * 100}%)`,
          amount: surchargeBase,
          lawRef:
            surchargeRate === 0.4 && giftDate >= "2016-02-05" && thresholdValue > currentGiftValue
              ? GIFT.SURCHARGE_MINOR_AGGREGATED_VALUE
              : GIFT.GENERATION_SKIP,
        },
    {
      label: "⑨ 누적 기할증과세액 (직전 증여 ⑫의 합계)",
      amount: priorPaidSurcharge,
      ...(priorPaidSurcharge !== priorAggregation.totalAdditionalSurcharge
        ? {
            lawRef: GIFT.SURCHARGE_PRIOR_PAID_DEDUCTION,
            note: `부과제척기간 만료로 부과되지 아니한 회차 ⑫ ${(priorAggregation.totalAdditionalSurcharge - priorPaidSurcharge).toLocaleString("ko-KR")}원은 납부한 할증과세액이 아니라 뺍니다`,
          }
        : {}),
    },
    surchargeCreditLimit === null
      ? {
          label: "⑩ 공제한도 — 2016.2.5. 이후 증여는 적용 안 함",
          amount: 0,
          lawRef: GIFT.SURCHARGE_PRIOR_PAID_DEDUCTION,
        }
      : {
          label: "⑩ 공제한도 (⑦ × (가산과표) / (합산과표) × 할증율)",
          amount: surchargeCreditLimit,
          lawRef: GIFT.GENERATION_SKIP_LIMIT_FORMULA,
        },
    {
      label:
        surchargeCreditLimit === null
          ? "⑪ 차감 기할증과세액 — 종전에 납부한 할증과세액(⑨) 전액"
          : "⑪ 차감 기할증과세액 — ⑨와 ⑩ 중 작은 금액",
      amount: priorSurchargeCredit,
      ...(surchargeCreditLimit === null ? { lawRef: GIFT.SURCHARGE_PRIOR_PAID_DEDUCTION } : {}),
    },
    {
      label: "⑫ 추가 할증세액 (⑧ − ⑪)",
      amount: additionalSurcharge,
      lawRef: GIFT.GENERATION_SKIP,
    },
    {
      label: "⑬ 산출세액합계 (⑦ + ⑫)",
      amount: computedTax + additionalSurcharge,
    },
  ];

  return { detail, additionalSurcharge, breakdown };
}

// ============================================================
// 10년 이내 사전증여재산 합산 (§13 / §47)
// ============================================================

/**
 * §13 cutoff 판정 — 사전증여 합산 시기 도과 여부.
 *
 * 상증법 §13 ① 1호: 상속인 — 10년 이내
 * 상증법 §13 ① 2호: 상속인 아닌 자 (영리법인 포함 통설) — 5년 이내
 *
 * single source of truth — `aggregatePriorGiftsForInheritance` + `inheritance-tax.ts`
 * STEP 10 corporate 필터 양쪽에서 재사용 ([[single-source-engine-helper]] 정책).
 *
 * @param gift 사전증여 항목
 * @param deathDate 상속개시일 (ISO date)
 * @returns true: 합산 대상 / false: cutoff (도과)
 */
/**
 * §13 cutoff 판정 — **일(日) 단위** 비교.
 *
 * 상증법 §13①: "상속개시일 전 N년 이내" = 증여일 >= subYears(deathDate, N)
 * 민법 §160②: 기간 종료일 = 기산일에 해당하는 날의 전일.
 * boundary = subYears(deathDate, limitYears) 가 경계 기산일에 해당하는 날.
 * 증여일이 boundary 당일이면 포함(§13의 "이내"), 전날이면 제외.
 *
 * 수정 이력: differenceInYears(만 연수 절사) → !isBefore(giftDate, boundary)
 *   - 구버전: elapsedYears <= limitYears — 경계일 1~364일 이전 도과분까지 포함하는 버그
 *   - 신버전: 일(日) 단위 — deathDate=2026-05-21, limit=5 → boundary=2021-05-21
 *            giftDate=2021-05-21 → 포함 / giftDate=2021-05-20 → 제외
 */
/** 상증법 §13① 합산기간 연장(상속인 5→10년·비상속인 3→5년) 시행일 — 법률 제5582호 부칙 ①·④ */
export const PRIOR_GIFT_PERIOD_EXTENDED_FROM = "1999-01-01";

export function isWithin13Cutoff(gift: PriorGift, deathDate: string): boolean {
  // 조특법 §30의5⑨·§30의6⑤: 창업자금·가업승계 특례 prior는 기간과 관계없이 §13 가산 대상
  // "증여받은 날부터 상속개시일까지의 기간과 관계없이 상속세 과세가액에 가산"
  if (gift.specialTreatmentType !== undefined) return true;
  // 일반 prior: §13①1호(상속인 10년) / 2호(비상속인 5년) cutoff — 일(日) 단위 비교
  // 1998.12.31. 이전 증여분은 종전 합산기간(상속인 5년·비상속인 3년 — 법률 제5193호 §13①):
  //   1999.1.1. 이후 상속개시분은 법률 제5582호(1998.12.28.) 부칙 ④ 합산기간연장 경과조치,
  //   1997.1.1.~1998.12.31. 상속개시분은 그 시행본 §13① 자체(증여일도 1999.1.1. 전).
  const giftDate = new Date(gift.giftDate);
  const limitYears = gift.giftDate < PRIOR_GIFT_PERIOD_EXTENDED_FROM ? (gift.isHeir ? 5 : 3) : gift.isHeir ? 10 : 5;
  const boundary = subYears(new Date(deathDate), limitYears);
  // !isBefore === giftDate >= boundary (경계 포함)
  return !isBefore(giftDate, boundary);
}

/**
 * 상속세 과세가액 합산: 상속개시일 전 10년 이내 사전증여재산 (§13)
 *
 * 상속인·수유자에 대한 사전증여: 10년 이내
 * 비상속인에 대한 사전증여: 5년 이내
 *
 * @param priorGifts 사전증여 내역
 * @param deathDate 상속개시일 (ISO date)
 * @param heirIdsOnly true면 상속인 증여만 (§24 한도 계산용)
 */
export function aggregatePriorGiftsForInheritance(
  priorGifts: PriorGift[],
  deathDate: string,
  heirIdsOnly = false,
): { totalAmount: number; breakdown: CalculationStep[] } {
  const breakdown: CalculationStep[] = [];
  let totalAmount = 0;

  for (const gift of priorGifts) {
    // §13 ①1호 (상속인 10년) / 2호 (비상속인 5년) cutoff — isWithin13Cutoff 헬퍼 사용
    if (heirIdsOnly && !gift.isHeir) continue;
    if (!isWithin13Cutoff(gift, deathDate)) continue;

    totalAmount += gift.giftAmount;
    breakdown.push({
      label: `사전증여 합산 (${gift.giftDate}, ${gift.isHeir ? "상속인" : "비상속인"})`,
      amount: gift.giftAmount,
      lawRef: INH.TAXABLE_VALUE,
    });
  }

  return { totalAmount, breakdown };
}

// ============================================================
// 장례비 공제 계산 (§14 ③)
// ============================================================

/** 장례비 최소값 (증빙 없어도 인정): 500만원 — single-source-engine-helper (사이드바 추정에서도 import) */
export const FUNERAL_MIN = 5_000_000;

/** 장례비 일반(식대) 한도: 1,000만원 (상증법 시행령 §9 ①) */
export const FUNERAL_GENERAL_MAX = 10_000_000;

/** 봉안시설·자연장지 추가 한도: 500만원 */
export const FUNERAL_BONGAN_EXTRA = 5_000_000;

/**
 * 장례비 행별 한도 적용 (debtItems 경로) — 식대(비봉안) 합계 1,000만, 봉안 합계 500만.
 * 카테고리별 잔여 한도를 순차 소진하며 각 행의 한도내 공제 인정액을 반환.
 * 합계(Σ 반환값) = min(식대합, 1,000만) + min(봉안합, 500만) = 엔진 funeralDeduction.
 */
export function capFuneralRowAmounts(
  rows: { amount: number; isBongan: boolean }[],
): number[] {
  let mealBudget = FUNERAL_GENERAL_MAX;
  let bonganBudget = FUNERAL_BONGAN_EXTRA;
  const applied = rows.map((r) => {
    const raw = Math.max(r.amount, 0);
    if (r.isBongan) {
      const allowed = Math.min(raw, bonganBudget);
      bonganBudget -= allowed;
      return allowed;
    }
    const allowed = Math.min(raw, mealBudget);
    mealBudget -= allowed;
    return allowed;
  });
  // §9②1호 최소 500만: 식대(비봉안) 인정합이 500만 미만이면 부족분을 마지막 식대 행에 흡수.
  // (식대 행이 하나도 없으면 보정 불가 — 호출부에서 합성 행으로 처리)
  const mealApplied = FUNERAL_GENERAL_MAX - mealBudget;
  if (mealApplied < FUNERAL_MIN) {
    for (let i = rows.length - 1; i >= 0; i--) {
      if (!rows[i].isBongan) {
        applied[i] += FUNERAL_MIN - mealApplied;
        break;
      }
    }
  }
  return applied;
}

/**
 * 장례비 공제 계산 — 상증령 §9② 분리 적용 (single-source, debtItems 경로와 통일).
 *
 * 상증령 §9②:
 *   1호: 일반 장례비(봉안 제외) — 500만 미만이면 500만, 1천만 초과이면 1천만. → clamp [500만, 1천만]
 *   2호: 봉안시설·자연장지 — 500만 초과이면 500만. → min(실제, 500만). 0원이면 0원.
 *
 * @param mealExpense  일반 장례비(봉안 제외) — 상증령 §9②1호
 * @param bonganExpense 봉안시설·자연장지 비용 — 상증령 §9②2호 (미제공 시 0 처리)
 *
 * Legacy overload (하위호환):
 *   calcFuneralExpenseDeduction(expense, includesBongan_boolean) 형태로 호출 시
 *   bonganExpense가 boolean이면 구 로직(통합한도) 적용.
 *   신규 호출에서는 숫자 두 개를 넘겨야 함.
 */
export function calcFuneralExpenseDeduction(
  mealExpense: number,
  bonganExpenseOrLegacyFlag: number | boolean,
): {
  deduction: number;
  /** 1호 식대 인정액 (clamp[500만, 1천만]). legacy boolean 경로에서는 deduction과 같다. */
  mealApplied: number;
  /** 2호 봉안 인정액 (min(실제, 500만)). legacy boolean 경로에서는 0. */
  bonganApplied: number;
  breakdown: CalculationStep[];
} {
  // legacy 하위호환: boolean이 넘어오면 구 로직 (통합 한도)
  if (typeof bonganExpenseOrLegacyFlag === "boolean") {
    const includesBongan = bonganExpenseOrLegacyFlag;
    const maxLimit = FUNERAL_GENERAL_MAX + (includesBongan ? FUNERAL_BONGAN_EXTRA : 0);
    const capped = Math.min(mealExpense, maxLimit);
    const deduction = Math.max(capped, FUNERAL_MIN);
    return {
      deduction,
      mealApplied: deduction, // legacy는 통합 한도라 분리 값이 없다
      bonganApplied: 0,
      breakdown: [
        { label: "장례비 지출액", amount: mealExpense, lawRef: INH.DEBT_DEDUCTION },
        { label: `장례비 공제 한도 (${includesBongan ? "봉안 포함 1,500만" : "일반 1,000만"})`, amount: maxLimit },
        {
          label: "장례비 공제 확정액",
          amount: deduction,
          lawRef: INH.DEBT_DEDUCTION,
          note: mealExpense < FUNERAL_MIN ? "최소 500만원 인정" : undefined,
        },
      ],
    };
  }

  // 신규 경로: 상증령 §9②1호 + 2호 분리 적용
  const bonganExpense = bonganExpenseOrLegacyFlag;
  // 1호: 일반 장례비 clamp [500만, 1천만]
  const mealApplied = Math.min(Math.max(mealExpense, FUNERAL_MIN), FUNERAL_GENERAL_MAX);
  // 2호: 봉안 min(실제, 500만)
  const bonganApplied = Math.min(Math.max(bonganExpense, 0), FUNERAL_BONGAN_EXTRA);
  const deduction = mealApplied + bonganApplied;

  const breakdown: CalculationStep[] = [
    {
      label: "일반 장례비(식대·제수) 지출액",
      amount: mealExpense,
      lawRef: INH.DEBT_DEDUCTION,
    },
    {
      label: "일반 장례비 공제액 (한도 500만~1,000만)",
      amount: mealApplied,
      lawRef: INH.DEBT_DEDUCTION,
      note:
        mealExpense < FUNERAL_MIN
          ? "최소 500만원 인정 (상증령 §9②1호)"
          : mealExpense > FUNERAL_GENERAL_MAX
            ? "1,000만원 한도 적용 (상증령 §9②1호)"
            : undefined,
    },
  ];
  if (bonganExpense > 0) {
    breakdown.push(
      {
        label: "봉안시설·자연장지 비용 지출액",
        amount: bonganExpense,
        lawRef: INH.DEBT_DEDUCTION,
      },
      {
        label: "봉안시설·자연장지 공제액 (한도 500만)",
        amount: bonganApplied,
        lawRef: INH.DEBT_DEDUCTION,
        note:
          bonganExpense > FUNERAL_BONGAN_EXTRA
            ? "500만원 한도 적용 (상증령 §9②2호)"
            : undefined,
      },
    );
  }
  breakdown.push({
    label: "장례비 공제 확정액",
    amount: deduction,
    lawRef: INH.DEBT_DEDUCTION,
  });

  return { deduction, mealApplied, bonganApplied, breakdown };
}

// ============================================================
// 과세표준 절사 (1,000원 미만)
// ============================================================

/**
 * 상속세·증여세 과세표준 1,000원 미만 절사
 */
export function truncateTaxBase(amount: number): number {
  return truncateToThousand(amount);
}

// ============================================================
// §27 세대생략 — 미성년 판정 헬퍼
// ============================================================

/**
 * §27② 미성년 판정 (민법 §4: 19세 미만).
 *
 * 우선순위:
 *   1. heir.isMinorOverride != null → 수동 override (true/false)
 *   2. heir.birthDate 존재 → differenceInYears(deathDate, birthDate) < 19
 *   3. 미입력 → false (보수적 — 30% 적용)
 *
 * @param heir 상속인·수유자 정보
 * @param deathDate 상속개시일 (Date | string)
 */
export function resolveMinorBeneficiary(
  heir: Heir,
  deathDate: Date | string,
): boolean {
  if (heir.isMinorOverride != null) return heir.isMinorOverride;
  if (heir.birthDate) {
    const death = typeof deathDate === "string" ? new Date(deathDate) : deathDate;
    const birth = new Date(heir.birthDate);
    return differenceInYears(death, birth) < 19;
  }
  return false;
}
