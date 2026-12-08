/**
 * 재산평가 — 주식 평가 (상증법 §63)
 *
 * 상장주식 (§63 ①1호 가목):
 *   평가기준일 전후 2개월(총 4개월) 최종 시세 평균액
 *
 * 비상장주식 (§63 ①1호 다목 + 시행령 §54):
 *   1주당 가치 = (순손익가치 × 3 + 순자산가치 × 2) ÷ 5
 *   부동산과다보유법인: (순손익가치 × 2 + 순자산가치 × 3) ÷ 5
 *   최소값: 순자산가치 × 하한율 (§54① 단서 — 평가기준일 연혁: 2017.4.1. 전 없음·2018.3.31.까지 70%·그 뒤 80%, U-19)
 *   최댓값: 순자산가치 × 300% (상한 적용 여부는 실무 논란 → 상한 미적용 원칙)
 */

import { VALUATION } from "./legal-codes";
import { UNLISTED_STATUTORY_CAPITALIZATION_RATE } from "./legal-codes";
import { TaxCalculationError, TaxErrorCode } from "./tax-errors";
import { applyRate } from "./tax-utils";
import { decimalizeRatio } from "./tax-utils";
import { safeMultiplyThenDivide } from "./tax-utils";
import { truncateTowardZero } from "./tax-utils";
import {
  calcWeightedAvg3y,
  calcPerShareNetIncomeValue as calcPerShareNetIncomeValueV2,
} from "./property-valuation/weighted-avg";
import { calcGoodwill, type GoodwillInput } from "./property-valuation/goodwill";
import type {
  EstateItem,
  PropertyValuationResult,
  UnlistedStockData,
  UnlistedAssetValueOnlyReason,
} from "./types/inheritance-gift.types";
import type {
  UnlistedGoodwillResult,
  UnlistedNetAssetOnlyReason,
} from "./types/unlisted-stock-valuation.types";
import { hasSection54_4Proviso } from "./property-valuation/section-54-4-proviso-era";
import { resolveSection54_1FloorRate } from "./property-valuation/section-54-1-floor-era";
import { calcMaxShareholderPremium } from "./property-valuation/max-shareholder-premium";
import type { MaxShareholderPremiumResult } from "./property-valuation/max-shareholder-premium";
import { isCompanySizeRelevant } from "./property-valuation/max-shareholder-premium-era";
import { maxShareholderPremiumEraNotices } from "./property-valuation/max-shareholder-premium-era";
import { SECTION_53_8_2_FAIL_LABELS } from "./data/stock-premium-exclusion-labels";

// ============================================================
// 비상장주식 평가 가중치 상수 (시행령 §54)
// ============================================================

/** 일반법인: 순손익가치 60%, 순자산가치 40% */
const GENERAL_NET_INCOME_WEIGHT = 3;   // 3/5 = 60%
const GENERAL_NET_ASSET_WEIGHT  = 2;   // 2/5 = 40%

/** 부동산과다보유법인: 순손익가치 40%, 순자산가치 60% */
const REAL_ESTATE_HEAVY_INCOME_WEIGHT = 2; // 2/5 = 40%
const REAL_ESTATE_HEAVY_ASSET_WEIGHT  = 3; // 3/5 = 60%

// ============================================================
// 상장주식 평가 (§63 ①1호 가목) — property-valuation/listed-stock.ts로 분리, 경로 보존 re-export
// ============================================================

export { evaluateListedStockValue, evaluateListedStock } from "./property-valuation/listed-stock";

// ============================================================
// 비상장주식 평가 (§63 ①1호 다목 + 시행령 §54)
// ============================================================

/**
 * §56① 회사 전체 최근 3년 순손익액 가중평균 (legacy fallback 전용).
 *
 * 산식: (직전1년×3 + 직전2년×2 + 직전3년×1) ÷ 6
 * 결과 음수 → 0 (§56① 단서).
 *
 * ★ floor 하지 않음 — legacy fallback(weightedNetIncome 단일값 입력) 경로에서만 사용.
 *   3년치(netIncomeY1~Y3) 입력 시에는 §56① 3단계 절사(per-share floor → 가중평균 → ÷환원율)
 *   를 calcUnlistedStockPerShareValue 내부에서 직접 수행하므로 이 함수는 불필요.
 *   resolveWeightedNetIncome의 has3y 경로에서도 더 이상 호출되지 않음.
 *
 * @param y1 직전 1사업연도 순손익액 (회사 전체, 가중치 ×3). 결손 연도 음수 허용.
 * @param y2 직전 2사업연도 순손익액 (가중치 ×2)
 * @param y3 직전 3사업연도 순손익액 (가중치 ×1)
 */
export function calcCompanyWeightedNetIncome3Y(y1: number, y2: number, y3: number): number {
  const weighted = (y1 * 3 + y2 * 2 + y3 * 1) / 6;
  return weighted < 0 ? 0 : weighted; // §56① 단서: 음수 → 0 (floor 없음)
}

/**
 * 유효 가중평균 순손익 해소 (single source of truth).
 *
 * 3년치(netIncomeY1~Y3) 중 하나라도 입력된 경우 → calcCompanyWeightedNetIncome3Y로 계산.
 * 모두 undefined → legacy weightedNetIncome fallback (저장된 구버전 데이터 하위호환).
 */
export function resolveWeightedNetIncome(data: UnlistedStockData): number {
  const has3y =
    data.netIncomeY1 != null ||
    data.netIncomeY2 != null ||
    data.netIncomeY3 != null;
  if (has3y) {
    return calcCompanyWeightedNetIncome3Y(
      data.netIncomeY1 ?? 0,
      data.netIncomeY2 ?? 0,
      data.netIncomeY3 ?? 0,
    );
  }
  return data.weightedNetIncome ?? 0; // legacy
}

/**
 * 1주당 순손익가치 계산
 * = 가중평균순손익 ÷ 자본환원율
 */
export function calcPerShareNetIncomeValue(
  weightedNetIncome: number,
  capitalizationRate: number,
): number {
  if (capitalizationRate <= 0) return 0;
  // 음수 순손익 방어 (적자법인 → 0 처리)
  if (weightedNetIncome <= 0) return 0;
  return Math.floor(weightedNetIncome / capitalizationRate);
}

/**
 * 1주당 순자산가치 계산
 * = 총 순자산가치 ÷ 총 발행주식 수
 *
 * 시행령 §55① 후단: 순자산가액이 0원 이하인 경우 0원으로 한다.
 * `netAssetValue`는 영업권을 합산한 «뒤»의 순자산가액이어야 한다(§55③ — Q-1).
 */
export function calcPerShareNetAssetValue(
  netAssetValue: number,
  totalShares: number,
): number {
  if (totalShares <= 0) return 0;
  const guarded = Math.max(0, netAssetValue);  // §55① 후단 가드
  return Math.floor(guarded / totalShares);
}

// ============================================================
// 영업권(§59②) 가산 헬퍼 (간편평가 V1) — calcGoodwill 재사용
// ============================================================

/**
 * V1 §54④ 사유 → goodwill 모듈의 §55③ 배제 사유 enum 매핑.
 * §55③ 배제는 1·2호(§54④ 1·2·3호)만 — stock_80(5호)·remaining_3y(6호)는 배제 대상 아님(undefined).
 */
function mapToNetAssetOnlyReason(
  r: UnlistedAssetValueOnlyReason | undefined,
): UnlistedNetAssetOnlyReason | undefined {
  if (!r) return undefined;
  const map: Record<UnlistedAssetValueOnlyReason, UnlistedNetAssetOnlyReason | undefined> = {
    liquidation: "liquidation",
    lt3y: "lt3y",
    real_estate_80: "real_estate_80",
    stock_80: undefined,    // §55③ 배제 대상 아님 → 영업권 정상 가산
    remaining_3y: undefined, // §55③ 배제 대상 아님 → 영업권 정상 가산
  };
  return map[r];
}

/**
 * §55③ 3호 — 직전 3개 사업연도 순손익액이 모두 0 이하(계속결손법인) 도출.
 * 3년치(netIncomeY1~Y3) 모두 입력되었을 때만 판정 — 일부 미입력은 false(유보).
 * ★ 수치상 가중평균 ≤0 → 영업권은 이미 0이므로, 이 판정은 excludedByLaw 라벨 부여 목적.
 */
function deriveContinuousLoss(data: UnlistedStockData): boolean {
  const has3y =
    data.netIncomeY1 != null && data.netIncomeY2 != null && data.netIncomeY3 != null;
  if (!has3y) return false;
  return (
    (data.netIncomeY1 ?? 0) <= 0 &&
    (data.netIncomeY2 ?? 0) <= 0 &&
    (data.netIncomeY3 ?? 0) <= 0
  );
}

/**
 * 영업권 산식용 회사 전체 3년 가중평균 순손익액 (§59③ 준용 §56①).
 * = max(0, floor((Y1×3 + Y2×2 + Y3×1) / 6)) — V2 companyWeighted3y와 동일 산식.
 * ★ 순손익가치용 1주당 가중평균(calcWeightedAvg3y)과는 법적 근거가 달라 별도 헬퍼로 분리.
 */
function resolveWeightedNetIncome3yForGoodwill(data: UnlistedStockData): number {
  const has3y =
    data.netIncomeY1 != null || data.netIncomeY2 != null || data.netIncomeY3 != null;
  if (has3y) {
    const raw =
      ((data.netIncomeY1 ?? 0) * 3 +
        (data.netIncomeY2 ?? 0) * 2 +
        (data.netIncomeY3 ?? 0) * 1) /
      6;
    return Math.max(0, Math.floor(raw));
  }
  return Math.max(0, Math.floor(data.weightedNetIncome ?? 0)); // legacy fallback
}

/**
 * 비상장주식 1주당 평가액 계산 (시행령 §54)
 *
 * @param data 비상장주식 평가 데이터
 * @param isRealEstateHeavy 부동산과다보유법인 여부 (순자산가치 비중 증가)
 */
export function calcUnlistedStockPerShareValue(
  data: UnlistedStockData,
  isRealEstateHeavy: boolean,
  /** 평가기준일(상속개시일·증여일) — §54④ 단서 연혁 게이트(U-03). 미전달 시 현행 단서 적용. */
  evaluationDate?: Date,
): {
  perShareIncomeValue: number;
  perShareAssetValue: number;
  perShareWeightedValue: number;
  perShareMinValue: number;
  /** §54① 단서 하한율 — 평가기준일 연혁(0·0.7·0.8). 날짜 미전달 시 0.8 (U-19) */
  perShareMinRate: 0 | 0.7 | 0.8;
  perShareFinalValue: number;
  /** 영업권 평가 결과 (§59②) — 산출근거·§55③ 배제 사유 echo */
  goodwill: UnlistedGoodwillResult;
  /** 영업권 포함 후 회사 전체 순자산가액 (㉰ = max(0, netAssetValue + goodwillFinal) — §55① 후단·§55③) */
  netAssetWithGoodwill: number;
} {
  // 환원율은 상증칙 §17 법정 연 10% 고정 — 저장된 data.capitalizationRate는 읽지 않는다(지우지도 않는다 · U-51)
  const capRate = UNLISTED_STATUTORY_CAPITALIZATION_RATE;

  // 1주당 순손익가치 — 시행령 §54①·§56① (KoreanLaw 검증 mst=283637)
  //
  // has3y 경로 (netIncomeY1~Y3 중 하나라도 입력): §56① 3단계 절사
  //   사. trunc(회사순손익_i / 주식수)    ← 연도별 1주당 절사(결손도 0 쪽 끝수 버림)
  //   아. floor((사1×3 + 사2×2 + 사3×1) / 6)  ← calcWeightedAvg3y (음수 → 0)
  //   차. floor(아 / 환원율)             ← calcPerShareNetIncomeValueV2
  //
  // legacy 경로 (3년치 모두 미입력, weightedNetIncome 단일값만):
  //   = floor(weightedNetIncome / (totalShares × capRate))  ← 단일 floor 유지
  const has3y =
    data.netIncomeY1 != null ||
    data.netIncomeY2 != null ||
    data.netIncomeY3 != null;

  let perShareIncomeValue: number;
  if (has3y && data.totalShares > 0) {
    // §56① 3단계: 사. 연도별 1주당 절사(결손도 0 쪽 끝수 버림) → 아. 가중평균 → 차. ÷환원율
    const ps: [number, number, number] = [
      truncateTowardZero((data.netIncomeY1 ?? 0) / data.totalShares),
      truncateTowardZero((data.netIncomeY2 ?? 0) / data.totalShares),
      truncateTowardZero((data.netIncomeY3 ?? 0) / data.totalShares),
    ];
    const weighted = calcWeightedAvg3y(ps);       // 아. (floor·음수 0)
    perShareIncomeValue = calcPerShareNetIncomeValueV2(weighted, capRate); // 차.
  } else {
    // legacy fallback: resolveWeightedNetIncome → 단일 floor
    // 분모 totalShares × capRate(0.1 등)를 부동소수로 곱하면 정확한 정수 몫이 1원 모자랐다(U-49 · 3주 × 0.1 → 9 vs 10).
    // 환원율을 정수 분수 n/10^k로 바꿔 floor(순손익 × 10^k ÷ (주식수 × n))로 계산한다 — 단일 floor 의미는 그대로다.
    const resolvedNetIncome = resolveWeightedNetIncome(data);
    const capRateDec = decimalizeRatio(capRate);
    perShareIncomeValue =
      data.totalShares > 0 && resolvedNetIncome > 0 && capRate > 0
        ? capRateDec
          ? safeMultiplyThenDivide(resolvedNetIncome, 10 ** capRateDec.k, data.totalShares * Number(capRateDec.n))
          : Math.floor(resolvedNetIncome / (data.totalShares * capRate))
        : 0;
  }
  // §55③: 영업권(§59②) 평가 후 순자산 가산
  //   가. 회사 전체 3년 가중평균 순손익 / 다. 자기자본(영업권 포함 전 순자산, 0 가드)
  //   §55③ 배제(1·2·3호)는 calcGoodwill 내부에서 처리 → goodwillFinal 0
  const goodwillInput: GoodwillInput = {
    weightedAvg3y: resolveWeightedNetIncome3yForGoodwill(data),
    selfCapital: Math.max(0, data.netAssetValue), // 자기자본 0 가드 — 종전 값 유지(Q-1과 별개 논점)
    // rate 생략 → 상증규 §19① 법정 10% 기본값
    // intangibleDeduction 미전달 → V1 범위 제외(기본 0)
    netAssetOnlyReason: mapToNetAssetOnlyReason(data.assetValueOnlyReason),
    isContinuousLossLastThreeYears: deriveContinuousLoss(data),
  };
  const goodwill = calcGoodwill(goodwillInput);
  // §55① 후단 0원 하한은 §55③에 따라 영업권 합산 «뒤»에 건다(Q-1)
  const netAssetWithGoodwill = Math.max(0, data.netAssetValue + goodwill.goodwillFinal);

  const perShareAssetValue = calcPerShareNetAssetValue(
    netAssetWithGoodwill,
    data.totalShares,
  );

  // 가중 평균 산식
  const [iw, aw] = isRealEstateHeavy
    ? [REAL_ESTATE_HEAVY_INCOME_WEIGHT, REAL_ESTATE_HEAVY_ASSET_WEIGHT]
    : [GENERAL_NET_INCOME_WEIGHT, GENERAL_NET_ASSET_WEIGHT];

  // 분자 합산 후 나눗셈 (정밀도 유지)
  const totalWeight = iw + aw; // 항상 5
  const perShareWeightedValue = Math.floor(
    (perShareIncomeValue * iw + perShareAssetValue * aw) / totalWeight,
  );

  // 최소값: 순자산가치 × 하한율 (§54① 단서 — 평가기준일 연혁 · U-19). 하한율 0이면 하한 없음(0).
  const perShareMinRate = resolveSection54_1FloorRate(evaluationDate);
  const perShareMinValue = applyRate(perShareAssetValue, perShareMinRate);

  // §54④ 순자산가치만 적용 분기 — 1호·2호·6호 무조건, 3호·5호 단서
  let perShareFinalValue: number;
  if (data.assetValueOnlyReason) {
    switch (data.assetValueOnlyReason) {
      // 1호·2호·6호: 무조건 1주당 순자산가치 적용
      case "liquidation":     // §54④ 1호
      case "lt3y":            // §54④ 2호 (사업개시 3년 미만·휴업·폐업)
      case "remaining_3y":    // §54④ 6호 (잔여 존속기한 3년 이내)
        perShareFinalValue = perShareAssetValue;
        break;
      // 3호·5호: 가중평균 < 1주당 순자산가치인 경우만 순자산가치 적용 (단서 — 평가기준일 2026.2.27. 이후)
      //   그 전 평가기준일은 단서 신설 전이라 무조건 순자산가치 (부칙 <제36131호> 제11조 · U-03)
      case "real_estate_80":  // §54④ 3호 (부동산 80%)
      case "stock_80":        // §54④ 5호 (주식 80%)
        perShareFinalValue =
          !hasSection54_4Proviso(evaluationDate) || perShareWeightedValue < perShareAssetValue
            ? perShareAssetValue
            : perShareWeightedValue;
        break;
    }
  } else {
    // 기본 §54① 본칙: max(가중평균, 1주당 순자산가치 × 하한율)
    perShareFinalValue = Math.max(perShareWeightedValue, perShareMinValue);
  }

  return {
    perShareIncomeValue,
    perShareAssetValue,
    perShareWeightedValue,
    perShareMinValue,
    perShareMinRate,
    perShareFinalValue,
    goodwill,
    netAssetWithGoodwill,
  };
}

/** 3년 순손익 모두 0 이하인데 §53⑧1호를 고르지 않아 할증한 경우의 고지 (U-26) */
export const SIMPLE_PREMIUM_CONTINUOUS_LOSS_CHECK_NOTICE =
  `확인 필요: 3년 순손익액이 모두 0 이하입니다. ${VALUATION.PREMIUM_EXCLUSION_CONTINUOUS_LOSS}(「법인세법」 제14조제2항에 따른 결손금이 3년 이내 사업연도부터 계속 있는 경우)는 순손익액이 아니라 법인세법상 결손금으로 판정하므로 할증을 자동으로 빼지 않았습니다. 해당하면 배제 사유에서 1호를 고르세요.`;

/** 간편평가(V1) 항목 평가 결과 — 1주당 §54 평가 + §63③ 최대주주 할증 (U-26) */
export interface UnlistedSimpleStockValuation {
  perShare: ReturnType<typeof calcUnlistedStockPerShareValue>;
  /** §63③ 할증 판정 — V2와 같은 calcMaxShareholderPremium 결과 */
  premium: MaxShareholderPremiumResult;
  /** 보고용 1주당 평가액 (최대주주등이면 할증 후 ⑧, 아니면 ⑥) */
  perShareForReporting: number;
  /** 보유주식 평가액 = 보고용 1주당 × 보유주식수 */
  totalValue: number;
  /** 할증 관련 고지 — §53⑧2호 요건 미충족 사유·중견기업/100분의 30 연혁 (V2 warnings와 같은 문구) */
  premiumNotices: string[];
}

/**
 * 간편평가(V1) 비상장주식 평가 — 실제 세액 경로(computeStockValuation)·간편 미리보기·사이드바·결과 평가조서가
 * 같은 함수를 쓴다(single source · U-26).
 *
 * §63③ 할증은 item 수준 키(isMaxShareholder·companySize·premiumExclusionReason·section53_8_2 — 상장주식과 같은 키)로
 * V2와 같은 `calcMaxShareholderPremium`을 부른다. §53⑧1호(「법인세법」 §14② 결손금 3년 계속)는 V2처럼
 * 사용자 선언(배제 사유 「§53⑧1호」 선택)으로만 본다 — 순손익액(§56④ 차감 후)은 법인세법 결손금이 아니므로
 * `deriveContinuousLoss`(§55③3호 영업권 판정용)로 자동 배제하지 않고, 3년 순손익이 모두 0 이하이면 「확인 필요」만 고지한다.
 * 기업 규모 미입력 최대주주는 할증하지 않는다(⑧·⑫가 입력을 요구 — 상장 `resolveListedPremiumRate`와 같음).
 */
export function evaluateUnlistedSimpleStock(
  item: EstateItem,
  /** 평가기준일(상속개시일·증여일) — §54① 하한율·§54④ 단서·§53⑧2호·중견기업 연혁 */
  evaluationDate?: Date,
): UnlistedSimpleStockValuation | null {
  const data = item.unlistedStockData;
  if (!data) return null;
  const perShare = calcUnlistedStockPerShareValue(data, data.isRealEstateHeavy ?? false, evaluationDate);
  const applyPremium = !!item.isMaxShareholder && (!!item.companySize || !isCompanySizeRelevant(evaluationDate));
  const premium = calcMaxShareholderPremium({
    finalPerShareValue: perShare.perShareFinalValue,
    isMaxShareholder: applyPremium,
    companySize: item.companySize ?? "large",
    isMaxShareholderOver50: item.isMaxShareholderOver50,
    // §53⑧1호는 explicitExclusionReason("continuous_loss_3y")으로만 — 자동 판정 없음
    isContinuousLossLastThreeYears: false,
    explicitExclusionReason: item.premiumExclusionReason,
    section53_8_2: item.section53_8_2,
    valuationDate: evaluationDate,
  });
  const premiumNotices: string[] = [];
  if (premium.section53_8_2FailReason) {
    premiumNotices.push(SECTION_53_8_2_FAIL_LABELS[premium.section53_8_2FailReason]);
  }
  if (applyPremium) {
    premiumNotices.push(
      ...maxShareholderPremiumEraNotices({
        companySize: item.companySize,
        premiumRate: premium.premiumRate,
        exclusionReason: premium.exclusionReason,
        valuationDate: evaluationDate,
        isOver50: item.isMaxShareholderOver50,
        reasonIgnored: premium.reasonIgnored,
        smeExcludedBy: premium.smeExcludedBy,
      }),
    );
    if (premium.premiumRate > 0 && deriveContinuousLoss(data)) {
      premiumNotices.push(SIMPLE_PREMIUM_CONTINUOUS_LOSS_CHECK_NOTICE);
    }
  }
  const perShareForReporting = applyPremium ? premium.premiumPerShare : premium.perShareValueNonMaxShareholder;
  return {
    perShare,
    premium,
    perShareForReporting,
    totalValue: perShareForReporting * data.ownedShares,
    premiumNotices,
  };
}

export function evaluateUnlistedStock(
  item: EstateItem,
  isRealEstateHeavy = false,
): PropertyValuationResult {
  if (item.category !== "unlisted_stock") {
    throw new TaxCalculationError(
      TaxErrorCode.INVALID_INPUT,
      "evaluateUnlistedStock: 비상장주식 자산이 아닙니다.",
    );
  }

  const data = item.unlistedStockData;
  if (!data) {
    throw new TaxCalculationError(
      TaxErrorCode.UNLISTED_STOCK_DATA_MISSING,
      "비상장주식 평가: unlistedStockData가 필요합니다. (순손익·순자산·주식 수)",
    );
  }

  if (data.totalShares <= 0) {
    throw new TaxCalculationError(
      TaxErrorCode.INVALID_INPUT,
      "비상장주식 평가: 총 발행주식 수는 0보다 커야 합니다.",
    );
  }

  const {
    perShareIncomeValue,
    perShareAssetValue,
    perShareWeightedValue,
    perShareMinValue,
    perShareFinalValue,
    goodwill,
  } = calcUnlistedStockPerShareValue(data, isRealEstateHeavy);

  const totalValue = perShareFinalValue * data.ownedShares;

  const [iWeight, aWeight] = isRealEstateHeavy
    ? [REAL_ESTATE_HEAVY_INCOME_WEIGHT, REAL_ESTATE_HEAVY_ASSET_WEIGHT]
    : [GENERAL_NET_INCOME_WEIGHT, GENERAL_NET_ASSET_WEIGHT];

  const warnings: string[] = [];
  // 적자법인 판정: 3년치 우선 → legacy fallback (resolveWeightedNetIncome 기준)
  if (resolveWeightedNetIncome(data) <= 0) {
    warnings.push("적자법인 — 순손익가치 0 적용, 순자산가치 80% 최소값 기준");
  }
  if (perShareFinalValue === perShareMinValue && perShareWeightedValue < perShareMinValue) {
    warnings.push("가중평균 < 순자산가치 80% — 최소값 적용");
  }
  if (isRealEstateHeavy) {
    warnings.push("부동산과다보유법인 — 가중치 순손익 40%·순자산 60% 적용");
  }

  return {
    estateItemId: item.id,
    method: "standard_price", // §63①1호나목 보충적 평가 (장부가액 아님)
    valuatedAmount: totalValue,
    breakdown: [
      {
        label: "1주당 순손익가치",
        amount: perShareIncomeValue,
        lawRef: VALUATION.UNLISTED_FORMULA,
        note: `가중평균순손익 ÷ 자본환원율 ${UNLISTED_STATUTORY_CAPITALIZATION_RATE * 100}% (${VALUATION.UNLISTED_RATE})`,
      },
      ...(goodwill.goodwillFinal > 0
        ? [
            {
              label: "영업권 (§59②)",
              amount: goodwill.goodwillFinal,
              lawRef: VALUATION.GOODWILL_FORMULA,
              note: `3년 가중평균 순손익 ${goodwill.weightedAvg3y.toLocaleString("ko-KR")} × 50% − 자기자본 ${goodwill.selfCapital.toLocaleString("ko-KR")} × 10% → 초과이익 ${goodwill.annualExcessProfit.toLocaleString("ko-KR")} × 5년 연금현가`,
            },
          ]
        : []),
      {
        label:
          goodwill.goodwillFinal > 0
            ? "1주당 순자산가치 (영업권 포함)"
            : "1주당 순자산가치",
        amount: perShareAssetValue,
        lawRef: VALUATION.UNLISTED_FORMULA,
      },
      {
        label: `1주당 가중평균 (순손익${iWeight}/5 + 순자산${aWeight}/5)`,
        amount: perShareWeightedValue,
        lawRef: VALUATION.UNLISTED_STOCK,
      },
      {
        label: "1주당 최소값 (순자산가치 × 80%)",
        amount: perShareMinValue,
      },
      {
        label: "1주당 최종 평가액",
        amount: perShareFinalValue,
      },
      {
        label: `보유 주식 수: ${data.ownedShares}주`,
        amount: data.ownedShares,
        note: "주",
      },
      {
        label: "비상장주식 총 평가액",
        amount: totalValue,
        lawRef: VALUATION.UNLISTED_STOCK,
      },
    ],
    warnings,
  };
}
