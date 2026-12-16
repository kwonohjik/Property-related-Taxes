/**
 * 종합부동산세 별도합산 토지분 계산 엔진 (T-10)
 *
 * 종합부동산세법 §12(별도합산 과세대상)·§14(기본공제·세율·공제) 기반:
 * - 기본공제 80억원
 * - 공정시장가액비율 100% (주택분 60%와 다름!)
 * - 누진세율 3단계: 0.5% / 0.6% / 0.7%
 * - 재산세 비율 안분 공제 (전액 차감 아님)
 * - 농어촌특별세 20%
 * - 세부담 상한 150% (종부세법 §15② — KoreanLaw 축자 검증 2026-06-12.
 *   종전 "상한 없음"은 드리프트였음. previousYearTotalTax 입력 시에만 적용)
 *
 * 2-레이어 아키텍처 Layer 2:
 *   DB 직접 호출 없음 — 세율 데이터는 내부 상수 사용 (DB fallback 구조)
 */

import { applyRate, truncateToTenThousand, safeMulDivRound } from "./tax-utils";
import { COMPREHENSIVE_LAND_CONST, PROPERTY_CONST, PROPERTY_SEPARATE_CONST } from "./legal-codes";
import type {
  SeparateAggregateLandForComprehensive,
  SeparateAggregateLandTaxResult,
  TaxCapResult,
} from "./types/comprehensive.types";

/**
 * 별도합산 토지분 세부담 상한 (종합부동산세법 §15② — 150% 단일 상한).
 * 종합합산 applyAggregateLandTaxCap와 동형. previousYearTotalTax 미입력 시 undefined(상한 미적용).
 */
export function applySeparateLandTaxCap(
  comprehensiveTax: number,
  propertyTaxAmount: number,
  previousYearTotalTax: number | undefined,
): TaxCapResult | undefined {
  if (previousYearTotalTax === undefined) return undefined;
  const capAmount = Math.floor(
    (previousYearTotalTax * Math.round(COMPREHENSIVE_LAND_CONST.SEPARATE_TAX_CAP_RATE * 100)) / 100,
  );
  const cappedTax = Math.max(Math.min(comprehensiveTax, capAmount - propertyTaxAmount), 0);
  return {
    previousYearTotalTax,
    capRate: COMPREHENSIVE_LAND_CONST.SEPARATE_TAX_CAP_RATE,
    capAmount,
    cappedTax,
    isApplied: cappedTax < comprehensiveTax,
  };
}

// ============================================================
// 세율 적용 함수 (종합부동산세법 §14②)
// ============================================================

/**
 * 별도합산 토지 누진세율 3단계 적용
 *
 * | 구간       | 세율  | 누진공제 |
 * |-----------|-------|---------|
 * | 200억 이하 | 0.5% | —       |
 * | 200억~400억 | 0.6% | 2,000만원 |
 * | 400억 초과 | 0.7% | 6,000만원 |
 */
export function applySeparateAggregateLandRate(taxBase: number): {
  appliedRate: number;
  progressiveDeduction: number;
  calculatedTax: number;
} {
  if (taxBase <= 0) {
    return { appliedRate: COMPREHENSIVE_LAND_CONST.SEPARATE_RATE_1, progressiveDeduction: 0, calculatedTax: 0 };
  }

  if (taxBase <= COMPREHENSIVE_LAND_CONST.SEPARATE_BRACKET_1) {
    // 200억 이하: 0.5%
    return {
      appliedRate: COMPREHENSIVE_LAND_CONST.SEPARATE_RATE_1,
      progressiveDeduction: 0,
      calculatedTax: applyRate(taxBase, COMPREHENSIVE_LAND_CONST.SEPARATE_RATE_1),
    };
  }

  if (taxBase <= COMPREHENSIVE_LAND_CONST.SEPARATE_BRACKET_2) {
    // 200억 초과 ~ 400억 이하: 0.6%, 누진공제 2,000만원
    return {
      appliedRate: COMPREHENSIVE_LAND_CONST.SEPARATE_RATE_2,
      progressiveDeduction: COMPREHENSIVE_LAND_CONST.SEPARATE_DEDUCTION_2,
      calculatedTax:
        applyRate(taxBase, COMPREHENSIVE_LAND_CONST.SEPARATE_RATE_2) -
        COMPREHENSIVE_LAND_CONST.SEPARATE_DEDUCTION_2,
    };
  }

  // 400억 초과: 0.7%, 누진공제 6,000만원
  return {
    appliedRate: COMPREHENSIVE_LAND_CONST.SEPARATE_RATE_3,
    progressiveDeduction: COMPREHENSIVE_LAND_CONST.SEPARATE_DEDUCTION_3,
    calculatedTax:
      applyRate(taxBase, COMPREHENSIVE_LAND_CONST.SEPARATE_RATE_3) -
      COMPREHENSIVE_LAND_CONST.SEPARATE_DEDUCTION_3,
  };
}

// ============================================================
// 별도합산 토지 재산세 표준세율 산출세액 계산 (⑥ 계산용)
// ============================================================

/**
 * 별도합산 토지 재산세 표준세율 산출세액 계산 (지방세법 §111①1호 나목)
 *
 * 세율표:
 *   ≤ 2억원:  0.2%
 *   ≤ 10억원: 0.3% - 200,000원
 *   > 10억원: 0.4% - 1,200,000원   ← 종부세 대상 고액은 이 구간
 *
 * ⑥(총표준세율재산세) 계산에 사용 — applyRate()로 분수 정수 연산 보장.
 */
export function calcSeparateAggregateLandStdTax(propertyTaxBase: number): number {
  if (propertyTaxBase <= 0) return 0;
  const B1 = PROPERTY_SEPARATE_CONST.BRACKET_1;  // 2억원
  const B2 = PROPERTY_SEPARATE_CONST.BRACKET_2;  // 10억원
  if (propertyTaxBase <= B1) {
    return applyRate(propertyTaxBase, PROPERTY_SEPARATE_CONST.RATE_1);
  } else if (propertyTaxBase <= B2) {
    return applyRate(propertyTaxBase, PROPERTY_SEPARATE_CONST.RATE_2) -
      PROPERTY_SEPARATE_CONST.DEDUCTION_2;
  } else {
    return applyRate(propertyTaxBase, PROPERTY_SEPARATE_CONST.RATE_3) -
      PROPERTY_SEPARATE_CONST.DEDUCTION_3;
  }
}

// ============================================================
// 재산세 비율 안분 공제 (종합부동산세법 시행령 §4의3)
// ============================================================

/**
 * 별도합산 토지 재산세 비율 안분 공제 계산 (종합부동산세법 시행령 §4의3)
 *
 * 법정 산식:
 *   공제액 = ⓐ × (⑤ ÷ ⑥)
 *
 *   ⓐ = 재산세 별도합산 부과세액 (propertyTaxAmount)
 *   ⑤ = 종부세 과세표준 × 재산세 FMR(70%) × 최고세율(0.4%)  [누진공제 없음]
 *       → 호출부에서 분수 정수 연산으로 계산하여 인자로 전달
 *   ⑥ = 재산세 과세표준 전체 표준세율 산출세액 (누진공제 포함)
 *       = calcSeparateAggregateLandStdTax(propertyTaxBase)
 *
 * 사례11 (2022) 실측:
 *   ⑤ = 430억 × 70% × 0.4% = 120,400,000
 *   ⑥ = 510억 × 70% × 0.4% - 1,200,000 = 141,600,000
 *   ⓐ = 140,400,000
 *   공제 = 140,400,000 × 120,400,000 / 141,600,000 = 119,379,661
 *
 * @param calculatedTax         - 공제 상한 (종부세 산출세액)
 * @param propertyTaxAmount     - ⓐ: 재산세 부과세액 합계
 * @param numeratorStdTaxEq     - ⑤: 종부세 과표분 표준세율 재산세 상당액
 * @param denominatorStdTax     - ⑥: 재산세 과표 전체 표준세율 산출세액
 */
export function applySeparateLandPropertyTaxCredit(
  calculatedTax: number,
  propertyTaxAmount: number,
  numeratorStdTaxEq: number,
  denominatorStdTax: number,
): {
  propertyTaxAmount: number;
  propertyTaxBase: number;
  comprehensiveTaxBase: number;
  ratio: number;
  creditAmount: number;
} {
  if (denominatorStdTax === 0) {
    return {
      propertyTaxAmount,
      propertyTaxBase: 0,
      comprehensiveTaxBase: 0,
      ratio: 0,
      creditAmount: 0,
    };
  }

  const ratio = Math.min(numeratorStdTaxEq / denominatorStdTax, 1.0);
  // ⓓ 공제할 재산세액 = round-half-up(ⓐ × ⑤ / ⑥) — §4의3 절사 미규정, 주택분과 동일 반올림
  const creditRaw = safeMulDivRound(propertyTaxAmount, numeratorStdTaxEq, denominatorStdTax);

  // 산출세액 초과 불가
  const creditAmount = Math.min(creditRaw, calculatedTax);

  return {
    propertyTaxAmount,
    // 하위 호환 필드: 법정 산식 전환 후 의미 변경
    // propertyTaxBase → denominatorStdTax (총 표준세율 재산세 산출세액)
    // comprehensiveTaxBase → numeratorStdTaxEq (종부세 과표분 표준세율 재산세 상당액)
    propertyTaxBase: denominatorStdTax,
    comprehensiveTaxBase: numeratorStdTaxEq,
    ratio,
    creditAmount,
  };
}

// ============================================================
// 메인 계산 함수
// ============================================================

/**
 * 별도합산 토지분 종합부동산세 계산 (T-10)
 *
 * 전체 흐름:
 *   납세의무 판정 (80억 초과) → 과세표준 → 세율 → 비율안분 → 세부담 상한(§15②, 직전 총세액 입력 시) → 농특세
 *
 * @param lands - 별도합산 토지 목록 (개별 공시지가 + 재산세 데이터)
 * @param fairMarketRatio - 종부세 토지 공정시장가액비율 (시행령 §2의4② — 2021=0.95, 2022~=1.00).
 *                          기본값 1.00 → 기존 직접 호출 하위호환.
 */
export function calculateSeparateAggregateLandTax(
  lands: SeparateAggregateLandForComprehensive[],
  fairMarketRatio: number = COMPREHENSIVE_LAND_CONST.SEPARATE_FAIR_MARKET_RATIO,
  previousYearTotalTax?: number,
): SeparateAggregateLandTaxResult {
  // 빈 배열 처리
  if (lands.length === 0) {
    return buildZeroResult(0, fairMarketRatio);
  }

  // 인별 합산: 공시지가 합계 + 재산세 과세표준·부과세액 합계
  const totalPublicPrice = lands.reduce((sum, l) => sum + l.publicPrice, 0);
  const totalPropertyTaxBase = lands.reduce((sum, l) => sum + l.propertyTaxBase, 0);
  const totalPropertyTaxAmount = lands.reduce((sum, l) => sum + l.propertyTaxAmount, 0);

  // 납세의무 판정: 80억 초과 여부
  const isSubjectToTax =
    totalPublicPrice > COMPREHENSIVE_LAND_CONST.SEPARATE_DEDUCTION_AMOUNT;

  if (!isSubjectToTax) {
    // 종부세 비대상이어도 입력 재산세 합은 참고 값으로 echo — 공제용 ⓐ(0)와 별개 (RO2612 X-comp-total)
    return buildZeroResult(totalPublicPrice, fairMarketRatio, totalPropertyTaxAmount);
  }

  // 과세표준: (합산 - 80억) × FMR → 만원 미만 절사
  // 절사 순서는 종합합산 calcAggregateLandTaxBase와 동일: floor(× FMR) → 만원 절사
  const afterDeduction =
    totalPublicPrice - COMPREHENSIVE_LAND_CONST.SEPARATE_DEDUCTION_AMOUNT;
  const taxBase = truncateToTenThousand(Math.floor(afterDeduction * fairMarketRatio));

  // 세율 적용
  const { appliedRate, progressiveDeduction, calculatedTax } =
    applySeparateAggregateLandRate(taxBase);

  // ── 재산세 비율 안분 공제 (종합부동산세법 시행령 §4의3) ──
  //
  // ⑤ = 종부세 과표 × 재산세FMR(70%) × 별도합산 최고세율(0.4%)  [누진공제 없음]
  //   = taxBase × 70 × 4 / 100_000
  //   (×0.004 float 직접 곱 시 floor 1원 부족 — feedback_applyrate_fractional)
  //
  // ⑥ = 재산세 과표 전체에 대한 별도합산 표준세율 산출세액
  //   = calcSeparateAggregateLandStdTax(totalPropertyTaxBase)
  //   (누진공제 포함: 10억 초과 → 과표×0.4% - 1,200,000)
  const landFMR = PROPERTY_CONST.FAIR_MARKET_RATIO_LAND_BUILDING; // 0.70
  // landFMR = 70/100, 최고세율 = 4/1000 → 합산 분수: ×70×4/100_000
  const numeratorStdTaxEq = Math.floor(
    (taxBase * Math.round(landFMR * 100) * 4) / 100_000,
  );
  const denominatorStdTax = calcSeparateAggregateLandStdTax(totalPropertyTaxBase);

  const credit = applySeparateLandPropertyTaxCredit(
    calculatedTax,
    totalPropertyTaxAmount,
    numeratorStdTaxEq,
    denominatorStdTax,
  );

  // 세부담상한 전 종부세액 (재산세 공제 후, 음수 방어) — ③
  const comprehensiveTaxAfterCredit = Math.max(calculatedTax - credit.creditAmount, 0);

  // 세부담상한 (§15② 150% — previousYearTotalTax 입력 시만)
  const taxCap = applySeparateLandTaxCap(
    comprehensiveTaxAfterCredit,
    totalPropertyTaxAmount,
    previousYearTotalTax,
  );
  const determinedTax = taxCap ? taxCap.cappedTax : comprehensiveTaxAfterCredit;

  // 농어촌특별세 (결정세액 × 20%)
  const ruralSpecialTax = Math.floor(
    determinedTax * COMPREHENSIVE_LAND_CONST.RURAL_SPECIAL_TAX_RATE,
  );

  return {
    isSubjectToTax: true,
    totalPublicPrice,
    basicDeduction: COMPREHENSIVE_LAND_CONST.SEPARATE_DEDUCTION_AMOUNT,
    afterDeduction,
    fairMarketRatio,
    taxBase,
    appliedRate,
    progressiveDeduction,
    calculatedTax,
    propertyTaxCredit: credit,
    taxCap,
    determinedTax,
    ruralSpecialTax,
    totalTax: determinedTax + ruralSpecialTax,
    // ── 납부할세액 카드 echo (전 모드 공통) ──
    propertyFairMarketRatio: landFMR,
    taxBeforeCap: comprehensiveTaxAfterCredit,
    currentYearTotalEquivalent: taxCap
      ? totalPropertyTaxAmount + comprehensiveTaxAfterCredit
      : undefined,
    referencePropertyTaxAmount: totalPropertyTaxAmount, // 참고 재산세 echo (RO2612 X-comp-total)
  };
}

/** 납세의무 없는 경우 0원 결과 생성 */
function buildZeroResult(
  totalPublicPrice: number,
  fairMarketRatio: number = COMPREHENSIVE_LAND_CONST.SEPARATE_FAIR_MARKET_RATIO,
  referencePropertyTaxAmount: number = 0,
): SeparateAggregateLandTaxResult {
  return {
    isSubjectToTax: false,
    totalPublicPrice,
    basicDeduction: COMPREHENSIVE_LAND_CONST.SEPARATE_DEDUCTION_AMOUNT,
    afterDeduction: 0,
    fairMarketRatio,
    taxBase: 0,
    appliedRate: COMPREHENSIVE_LAND_CONST.SEPARATE_RATE_1,
    progressiveDeduction: 0,
    calculatedTax: 0,
    propertyTaxCredit: {
      propertyTaxAmount: 0,
      propertyTaxBase: 0,
      comprehensiveTaxBase: 0,
      ratio: 0,
      creditAmount: 0,
    },
    determinedTax: 0,
    ruralSpecialTax: 0,
    totalTax: 0,
    referencePropertyTaxAmount,
  };
}
