/**
 * 종합부동산세 과세연도별 세법 파라미터 (정적 상수 테이블)
 *
 * 종합부동산세는 연도별로 기본공제·세율·공정시장가액비율·세부담상한이 크게 개정됨.
 * `assessmentYear`로 해당 연도 파라미터를 조회 → 엔진이 소비.
 *
 * 출처 (KoreanLaw MCP + 국세청 「2022 귀속 종합부동산세 계산 사례」 실측 교차검증):
 *   - 기본공제 §8①: 2022 일반 6억/1세대1주택 11억 → 2023~ 9억/12억 (사례1·4 실측)
 *   - 공정시장가액비율 시행령 §2의4: 2021 95% / 2022~ 주택 60%·토지 100% (사례집 pdf36 표)
 *   - 주택 세율 §9①: 구간 3/6/12/50/94억 (사례집 pdf38 국세청 공식표 300dpi 실측)
 *       · 2021·2022 일반 0.6~3.0% / 다주택 1.2~6.0%
 *       · 2023~ §9①1호(2주택↓) 0.5~2.7% / §9①2호(3주택↑) 12억 초과 중과 2.0~5.0%
 *   - 2027·2028 귀속: 법률 제22153호(2026.12.22. 공포) §8①·§9①②·§14① — 2027 주택 0.5~3.5%/0.5~5.0%, 2028~ 주택 수 무관 0.5~5.0%
 *       ⚠️ 기본공제는 아직 2026년 금액이다. §8① 개정(거주 여부별 공제)은 docs/00-pm/comprehensive-2027-amendment.plan.md PR-3
 *   - 세부담상한 §10: 2022 이하 일반 150%·조정다주택/3주택+ 300% / 2023~ 단일 150%
 *
 * 정적 데이터 정책: memory feedback_historical_tax_tables (개정 없는 역사 확정값은 정적 상수).
 */

import type { AggregateLandTopBracket, ComprehensiveBracket } from "../types/comprehensive.types";
import { COMPREHENSIVE_LAND_CONST, PROPERTY_CONST } from "../legal-codes";

export interface ComprehensiveYearParams {
  /** 이 기준이 처음 적용되는 귀속연도. 다음 행의 fromYear 전까지 쓴다 */
  fromYear: number;

  // ── 기본공제 (§8①) ──
  basicDeductionGeneral: number;     // 일반
  basicDeductionOneHouse: number;    // 1세대1주택자

  // ── 공정시장가액비율 (시행령 §2의4) ──
  fairMarketRatioHousing: number;    // 주택분 (0~1)
  fairMarketRatioLand: number;       // 토지분 (0~1)

  // ── 주택분 세율 (§9①) ──
  /** 일반(2주택 이하, §9①1호) */
  housingBracketsGeneral: ComprehensiveBracket[];
  /**
   * 다주택 세율. 연도별 의미 상이:
   *   ≤2022: 조정대상지역 2주택 OR 3주택 이상 (구 §9①3호)
   *   2023+: 3주택 이상 (§9①2호 — 12억 초과 구간부터 중과)
   */
  housingBracketsMulti: ComprehensiveBracket[];

  // ── 세부담 상한 (§10) ──
  taxCapRateGeneral: number;                   // 1.5
  /** 조정다주택/3주택+ 상한율. 2023+ undefined (구 §10② 삭제 — 단일 150%) */
  taxCapRateMultiHouseAdjusted?: number;       // 3.0 (≤2022)

  // ── 법인 단일세율 (§9②3호 — corporate_special) ──
  /**
   * §9②3호 가목: 2주택 이하 법인 단일세율.
   *   2021·2022 구법 §9②: 1천분의 30 (3.0%)
   *   2023~   현행 §9②3호 가목: 1천분의 27 (2.7%)
   *
   * 나목(3주택+ 또는 ≤2022 조정 2주택) 판정은 isMultiHouseRate() 재사용.
   * 출처: KoreanLaw MCP 구법·현행 §9② 축자 + 국세청 2022 사례집 pdf38 법인 열 실측
   */
  corporateRate2HouseOrLess: number;   // 0.030 (≤2022) / 0.027 (2023~)
  /**
   * §9②3호 나목: 3주택 이상(또는 ≤2022 조정대상지역 2주택) 법인 단일세율.
   *   2021·2022 구법 §9②: 1천분의 60 (6.0%)
   *   2023~   현행 §9②3호 나목: 1천분의 50 (5.0%)
   */
  corporateRate3HouseOrMore: number;   // 0.060 (≤2022) / 0.050 (2023~)

  // ── 토지분 종합합산 최고구간(45억 초과, §14①) ──
  landAggregateTopBracket: AggregateLandTopBracket; // 3% (~2027) / 4% (2028~)
}

// ============================================================
// 세율 구간 — 국세청 공식표(사례집 pdf38) + KoreanLaw §9① 실측
// ============================================================

/** 2021·2022 일반(2주택 이하) — 사례1(0.6%)·사례13 21년분(0.8%−60만)·사례4(1.2%−300만) 실측 + 경계검산 */
const BRACKETS_PRE2023_GENERAL: ComprehensiveBracket[] = [
  { limit: 300_000_000,   rate: 0.006, deduction: 0 },
  { limit: 600_000_000,   rate: 0.008, deduction: 600_000 },
  { limit: 1_200_000_000, rate: 0.012, deduction: 3_000_000 },
  { limit: 5_000_000_000, rate: 0.016, deduction: 7_800_000 },
  { limit: 9_400_000_000, rate: 0.022, deduction: 37_800_000 },
  { limit: Infinity,      rate: 0.030, deduction: 113_000_000 },
];

/** 2021·2022 다주택(조정 2주택 OR 3주택+) — 사례8(2.2%−480만)·사례9(3.6%−2,160만) 실측 + 경계검산 */
const BRACKETS_PRE2023_MULTI: ComprehensiveBracket[] = [
  { limit: 300_000_000,   rate: 0.012, deduction: 0 },
  { limit: 600_000_000,   rate: 0.016, deduction: 1_200_000 },
  { limit: 1_200_000_000, rate: 0.022, deduction: 4_800_000 },
  { limit: 5_000_000_000, rate: 0.036, deduction: 21_600_000 },
  { limit: 9_400_000_000, rate: 0.050, deduction: 91_600_000 },
  { limit: Infinity,      rate: 0.060, deduction: 185_600_000 },
];

/** 2023~ 현행 §9①1호 (2주택 이하) — 기존 comprehensive-tax.ts HOUSING_BRACKETS와 동일 */
const BRACKETS_2023_GENERAL: ComprehensiveBracket[] = [
  { limit: 300_000_000,   rate: 0.005, deduction: 0 },
  { limit: 600_000_000,   rate: 0.007, deduction: 600_000 },
  { limit: 1_200_000_000, rate: 0.010, deduction: 2_400_000 },
  { limit: 2_500_000_000, rate: 0.013, deduction: 6_000_000 },
  { limit: 5_000_000_000, rate: 0.015, deduction: 11_000_000 },
  { limit: 9_400_000_000, rate: 0.020, deduction: 36_000_000 },
  { limit: Infinity,      rate: 0.027, deduction: 101_800_000 },
];

/**
 * 2023~ 현행 §9①2호 (3주택 이상) — KoreanLaw §9① 실측.
 * 12억까지는 1호와 동일(0.5/0.7/1.0), 12억 초과부터 중과(2.0/3.0/4.0/5.0).
 * 누진공제는 경계 연속성으로 산출: 12억 경계값 960만 = 2.0%×12억−base → base 1,440만 (KoreanLaw §9① 별표 역산 일치).
 */
const BRACKETS_2023_MULTI: ComprehensiveBracket[] = [
  { limit: 300_000_000,   rate: 0.005, deduction: 0 },
  { limit: 600_000_000,   rate: 0.007, deduction: 600_000 },
  { limit: 1_200_000_000, rate: 0.010, deduction: 2_400_000 },
  { limit: 2_500_000_000, rate: 0.020, deduction: 14_400_000 },
  { limit: 5_000_000_000, rate: 0.030, deduction: 39_400_000 },
  { limit: 9_400_000_000, rate: 0.040, deduction: 89_400_000 },
  { limit: Infinity,      rate: 0.050, deduction: 183_400_000 },
];

/** 2027 §9①1호가목 (2주택 이하) — 법률 제22153호. 누진공제는 법령 표의 구간별 기초세액에서 역산 */
const BRACKETS_2027_GENERAL: ComprehensiveBracket[] = [
  { limit: 300_000_000,   rate: 0.005, deduction: 0 },
  { limit: 600_000_000,   rate: 0.007, deduction: 600_000 },
  { limit: 1_200_000_000, rate: 0.013, deduction: 4_200_000 },
  { limit: 2_500_000_000, rate: 0.015, deduction: 6_600_000 },
  { limit: 5_000_000_000, rate: 0.020, deduction: 19_100_000 },
  { limit: 9_400_000_000, rate: 0.027, deduction: 54_100_000 },
  { limit: Infinity,      rate: 0.035, deduction: 129_300_000 },
];

/** §9①2호 표 — 2027은 3주택 이상(1호나목이 이 표를 인용), 2028부터는 주택 수와 무관하게 모두 */
const BRACKETS_2028_UNIFIED: ComprehensiveBracket[] = [
  { limit: 300_000_000,   rate: 0.005, deduction: 0 },
  { limit: 600_000_000,   rate: 0.007, deduction: 600_000 },
  { limit: 1_200_000_000, rate: 0.013, deduction: 4_200_000 },
  { limit: 2_500_000_000, rate: 0.020, deduction: 12_600_000 },
  { limit: 5_000_000_000, rate: 0.030, deduction: 37_600_000 },
  { limit: 9_400_000_000, rate: 0.040, deduction: 87_600_000 },
  { limit: Infinity,      rate: 0.050, deduction: 181_600_000 },
];

const LAND_TOP_3PCT: AggregateLandTopBracket = {
  rate: COMPREHENSIVE_LAND_CONST.AGGREGATE_RATE_3,
  deduction: COMPREHENSIVE_LAND_CONST.AGGREGATE_DEDUCTION_3,
};
const LAND_TOP_4PCT: AggregateLandTopBracket = {
  rate: COMPREHENSIVE_LAND_CONST.AGGREGATE_RATE_3_FROM_2028,
  deduction: COMPREHENSIVE_LAND_CONST.AGGREGATE_DEDUCTION_3_FROM_2028,
};

/** 주택 수에 따른 세율 구분이 없어지는 첫 귀속연도 (§9①2호) */
export const HOUSE_COUNT_RATE_ABOLISHED_YEAR = 2028;

// ============================================================
// 연도별 파라미터 테이블
// ============================================================

const YEAR_PARAMS: readonly ComprehensiveYearParams[] = [
  {
    fromYear: 2021,
    basicDeductionGeneral: 600_000_000,
    basicDeductionOneHouse: 1_100_000_000,
    fairMarketRatioHousing: 0.95,
    fairMarketRatioLand: 0.95,
    housingBracketsGeneral: BRACKETS_PRE2023_GENERAL,
    housingBracketsMulti: BRACKETS_PRE2023_MULTI,
    taxCapRateGeneral: 1.5,
    taxCapRateMultiHouseAdjusted: 3.0,
    corporateRate2HouseOrLess: 0.030,
    corporateRate3HouseOrMore: 0.060,
    landAggregateTopBracket: LAND_TOP_3PCT,
  },
  {
    fromYear: 2022,
    basicDeductionGeneral: 600_000_000,
    basicDeductionOneHouse: 1_100_000_000,
    fairMarketRatioHousing: 0.60,
    fairMarketRatioLand: 1.00,
    housingBracketsGeneral: BRACKETS_PRE2023_GENERAL,
    housingBracketsMulti: BRACKETS_PRE2023_MULTI,
    taxCapRateGeneral: 1.5,
    taxCapRateMultiHouseAdjusted: 3.0,
    corporateRate2HouseOrLess: 0.030,
    corporateRate3HouseOrMore: 0.060,
    landAggregateTopBracket: LAND_TOP_3PCT,
  },
  {
    fromYear: 2023, // 2023~2026
    basicDeductionGeneral: 900_000_000,
    basicDeductionOneHouse: 1_200_000_000,
    fairMarketRatioHousing: 0.60,
    fairMarketRatioLand: 1.00,
    housingBracketsGeneral: BRACKETS_2023_GENERAL,
    housingBracketsMulti: BRACKETS_2023_MULTI,
    taxCapRateGeneral: 1.5,
    taxCapRateMultiHouseAdjusted: undefined, // 구 §10② 삭제
    corporateRate2HouseOrLess: 0.027,
    corporateRate3HouseOrMore: 0.050,
    landAggregateTopBracket: LAND_TOP_3PCT,
  },
  {
    fromYear: 2027,
    basicDeductionGeneral: 900_000_000,
    basicDeductionOneHouse: 1_200_000_000,
    // 법 §8①이 정한 하한. 시행령 §2의4①은 아직 60%라 위임 범위를 벗어난다(2026-12-25 조회) — 개정되면 확인한다
    fairMarketRatioHousing: 0.70,
    fairMarketRatioLand: 1.00,
    housingBracketsGeneral: BRACKETS_2027_GENERAL,
    housingBracketsMulti: BRACKETS_2028_UNIFIED,
    taxCapRateGeneral: 1.5,
    taxCapRateMultiHouseAdjusted: undefined,
    corporateRate2HouseOrLess: 0.035,
    corporateRate3HouseOrMore: 0.050,
    landAggregateTopBracket: LAND_TOP_3PCT,
  },
  {
    fromYear: 2028,
    basicDeductionGeneral: 900_000_000,
    basicDeductionOneHouse: 1_200_000_000,
    fairMarketRatioHousing: 0.70, // 정부안은 3주택 이상·조정대상지역 주택 보유자 80% — 시행령 대기
    fairMarketRatioLand: 1.00,
    // §9②1호 법인(공공주택사업자 등)도 2028부터 §9①2호 표를 쓴다 → 두 표가 같다
    housingBracketsGeneral: BRACKETS_2028_UNIFIED,
    housingBracketsMulti: BRACKETS_2028_UNIFIED,
    taxCapRateGeneral: 1.5,
    taxCapRateMultiHouseAdjusted: undefined,
    corporateRate2HouseOrLess: 0.050,
    corporateRate3HouseOrMore: 0.050,
    landAggregateTopBracket: LAND_TOP_4PCT,
  },
];

/** 2020 §9①1호 (조정대상지역 2주택을 뺀 2주택 이하) — 법률 제16109호. 직전연도 상당액 전용 */
const BRACKETS_2020_GENERAL: ComprehensiveBracket[] = [
  { limit: 300_000_000,   rate: 0.005, deduction: 0 },
  { limit: 600_000_000,   rate: 0.007, deduction: 600_000 },
  { limit: 1_200_000_000, rate: 0.010, deduction: 2_400_000 },
  { limit: 5_000_000_000, rate: 0.014, deduction: 7_200_000 },
  { limit: 9_400_000_000, rate: 0.020, deduction: 37_200_000 },
  { limit: Infinity,      rate: 0.027, deduction: 103_000_000 },
];

/** 2020 §9①2호 (3주택 이상 또는 조정대상지역 2주택) — 법률 제16109호 */
const BRACKETS_2020_MULTI: ComprehensiveBracket[] = [
  { limit: 300_000_000,   rate: 0.006, deduction: 0 },
  { limit: 600_000_000,   rate: 0.009, deduction: 900_000 },
  { limit: 1_200_000_000, rate: 0.013, deduction: 3_300_000 },
  { limit: 5_000_000_000, rate: 0.018, deduction: 9_300_000 },
  { limit: 9_400_000_000, rate: 0.025, deduction: 44_300_000 },
  { limit: Infinity,      rate: 0.032, deduction: 110_100_000 },
];

/** 직전연도 상당액 계산이 쓰는 값 */
export type ComprehensivePriorYearParams = Pick<
  ComprehensiveYearParams,
  "basicDeductionGeneral" | "basicDeductionOneHouse" | "fairMarketRatioHousing" | "housingBracketsGeneral" | "housingBracketsMulti"
>;

/**
 * 2021 귀속의 직전연도(2020) — 시행령 §5②2호는 직전 연도의 법을 적용한다.
 * 당해연도 지원 대상이 아니라서 YEAR_PARAMS에 넣지 않는다. 주택분만(토지분 자동계산은 2022 귀속부터).
 * 1세대1주택 기본공제 9억 = §8① 3억 + 6억 · 비율 90% = 영 §2의4①2호(제30404호).
 */
const PRIOR_PARAMS_2020: ComprehensivePriorYearParams = {
  basicDeductionGeneral: 600_000_000,
  basicDeductionOneHouse: 900_000_000,
  fairMarketRatioHousing: 0.90,
  housingBracketsGeneral: BRACKETS_2020_GENERAL,
  housingBracketsMulti: BRACKETS_2020_MULTI,
};

/** 직전연도 상당액 계산용 파라미터 — 2020만 전용 값, 나머지는 당해연도 표 */
export function getPriorYearParams(priorYear: number): ComprehensivePriorYearParams {
  return priorYear === 2020 ? PRIOR_PARAMS_2020 : getComprehensiveParams(priorYear);
}

/** 지원 연도 하한 (이 미만은 미지원 — 조용한 잘못된 계산 방지) */
export const COMPREHENSIVE_MIN_SUPPORTED_YEAR = 2021;

/**
 * UI 연도 선택용 — 최초 지원연도 ~ 현재연도 전부.
 * 고정 목록 + 현재연도 보강 방식은 연도가 바뀌면 직전 연도가 빠진다(2027이 되면 2026 누락) — 범위로 생성한다.
 */
export function getComprehensiveSelectableYears(currentYear: number): number[] {
  const last = Math.max(currentYear, COMPREHENSIVE_MIN_SUPPORTED_YEAR);
  return Array.from({ length: last - COMPREHENSIVE_MIN_SUPPORTED_YEAR + 1 }, (_, i) => COMPREHENSIVE_MIN_SUPPORTED_YEAR + i);
}

/**
 * 과세귀속연도로 세법 파라미터 반환.
 * - fromYear가 귀속연도 이하인 마지막 행 (2023 행 = 2023~2026, 2028 행 = 2028 이후)
 * - 2021 미만(미지원): 2023 행 적용 + isSupported=false (호출부가 경고 처리)
 */
export function getComprehensiveParams(assessmentYear: number): ComprehensiveYearParams {
  const year = assessmentYear < COMPREHENSIVE_MIN_SUPPORTED_YEAR ? 2023 : assessmentYear;
  const row = YEAR_PARAMS.findLast((p) => p.fromYear <= year);
  if (!row) throw new Error("종합부동산세 연도별 파라미터 누락");
  return row;
}

/** 지원 연도 여부 (2021 미만은 미지원 — 엔진 warnings용) */
export function isComprehensiveYearSupported(assessmentYear: number): boolean {
  return assessmentYear >= COMPREHENSIVE_MIN_SUPPORTED_YEAR;
}

/**
 * 재산세 비율 안분 공제(§9③·시행령 §4의3)의 재산세 공정시장가액비율 — 연도·1세대1주택 분기.
 *
 * 지방세법 시행령 §109①2호 단서 (KoreanLaw 행위시법 축자 확정):
 *   - 2022년도 1세대1주택(시가표준액 9억 초과 포함): 100분의 45 (제32747호, 단일 비율)
 *   - 2024·2025·2026년도 1세대1주택: 구간별 43/44/45 (calcTaxBase가 실세액에 적용).
 *     안분공제는 종부세 과세 1주택(공시 12억 초과)에서만 유효한데, 12억 초과는 필연적으로
 *     6억 초과 구간이므로 재산세 실세액 FMR은 항상 45%. 안분 factor도 45%로 일치시켜
 *     재산세 실세액(경로1, calcTaxBase)과 안분 factor(경로2, 본 함수)의 FMR 비대칭
 *     (이중과세조정 과소공제 → 결정세액 과다)을 제거한다.
 *   - 그 외 (2021·2023 또는 다주택·법인): 100분의 60 (본문)
 *
 * @param assessmentYear 과세귀속연도
 * @param isOneHouseSingle 1세대1주택자이면서 주택 수가 정확히 1채 (재산세 특례 게이트와 동일)
 */
export function getPropertyFmrForProration(
  assessmentYear: number,
  isOneHouseSingle: boolean,
): number {
  if (assessmentYear === PROPERTY_CONST.ONE_HOUSE_FMR_2022_YEAR && isOneHouseSingle) {
    return PROPERTY_CONST.ONE_HOUSE_FMR_2022_RATIO; // 0.45
  }
  if (
    isOneHouseSingle &&
    PROPERTY_CONST.ONE_HOUSE_FMR_BRACKET_YEARS.includes(assessmentYear)
  ) {
    return PROPERTY_CONST.ONE_HOUSE_FMR_RATIO_3; // 0.45 (>6억 구간 = 종부세 과세영역과 일치)
  }
  return PROPERTY_CONST.FAIR_MARKET_RATIO_HOUSING; // 0.60
}

/**
 * 다주택 중과세율 적용 여부 판정 (2축):
 *   ≤2022: 조정대상지역 2주택(isMultiHouseInAdjustedArea) OR 3주택 이상
 *   2023~2027: 3주택 이상 (조정지역 무관)
 *   2028+: 주택 수 구분 없음 (§9①2호 단일 세율)
 *
 * @param taxableHouseCount 합산배제 제외 후 과세대상 주택 수
 */
export function isMultiHouseRate(
  assessmentYear: number,
  taxableHouseCount: number,
  isMultiHouseInAdjustedArea: boolean,
): boolean {
  if (assessmentYear <= 2022) {
    return taxableHouseCount >= 3 || isMultiHouseInAdjustedArea;
  }
  if (assessmentYear >= HOUSE_COUNT_RATE_ABOLISHED_YEAR) return false;
  return taxableHouseCount >= 3;
}
