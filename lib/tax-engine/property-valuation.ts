/**
 * 재산평가 — 부동산·금융·임대차 (상증법 §60~§66)
 *
 * 평가 원칙 (§60):
 *   1순위: 시가 (매매·감정·수용·경매 — 평가기간 내)
 *   2순위: 유사매매사례가액 (시행령 §49①5호)
 *   3순위: 보충적 평가 (개별공시지가·기준시가)
 *
 * 이 모듈은 Pure Function — DB 호출 없음, 순수 계산만 수행.
 */

import { VALUATION } from "./legal-codes";
import { TaxCalculationError, TaxErrorCode } from "./tax-errors";
import { safeMultiplyThenDivide } from "./tax-utils";
import { coerceOptionalDate } from "./tax-utils";
import type {
  EstateItem,
  PropertyValuationResult,
  ValuationMethod,
  CalculationStep,
} from "./types/inheritance-gift.types";
import { evaluateUnlistedStockV2 } from "./property-valuation/unlisted-orchestrator";
import {
  evaluateReceivable,
  resolveReceivableRecoveryYears,
} from "./property-valuation-receivable";
import { evaluateConvertibleBond } from "./property-valuation-convertible-bond";
import { evaluateTrustBenefit } from "./property-valuation-trust-benefit";
import { evaluatePeriodicPayment } from "./property-valuation-periodic";
import { section54_1FloorPercentLabel } from "./property-valuation/section-54-1-floor-era";
import { resolveStockMarketValuePremium } from "./property-valuation/stock-market-value-premium";

export { evaluateReceivable, resolveReceivableRecoveryYears, evaluateConvertibleBond };
export { evaluateTrustBenefit, evaluatePeriodicPayment };
// listed_stock / V1 간편 비상장(unlistedStockData) 평가 단일 진실.
// resolve-estate-item-value.ts는 property-valuation.ts를 import하지 않으므로 순환 없음(단방향).
import {
  computeSecuredClaim,
  computeStockValuationDetail,
  resolveEstateItemValue,
  resolveUnlistedDisplayMode,
} from "./valuation/resolve-estate-item-value";

// ============================================================
// 분리 모듈 re-export — 기존 import 경로 보존 (800줄 정책 분할, 2026-07-28)
//   평가 로직은 무변경. 임대차·지상권·무체재산권 / 현금·금융·가상자산만 파일을 옮겼다.
// ============================================================
import {
  evaluateSuperficies,
  evaluateIntangibleIp,
} from "./property-valuation-special-rights";
import {
  capitalizeAnnualRent,
  rentalConversionNoRateNotice,
  rentalConversionRatePercent,
} from "./valuation/rental-conversion-rate";
import {
  evaluateCash,
  evaluateFinancial,
  evaluateCryptoAsset,
} from "./property-valuation-financial";

export {
  convertLeaseToValue,
  LEASE_CONVERSION_RATE,
  resolveSuperficiesTenureYears,
  evaluateSuperficies,
  resolveIntangibleRemainingYears,
  evaluateIntangibleIp,
} from "./property-valuation-special-rights";
export {
  evaluateCash,
  evaluateFinancial,
  evaluateCryptoAsset,
  computeCryptoUnitPrice,
  computeCryptoValuatedAmount,
  computeCryptoValuationWindow,
  injectCryptoUnitPriceIfTimeseries,
  computeSavingsAccrual,
  injectSavingsAccrualIfAuto,
} from "./property-valuation-financial";

// ============================================================
// 공통 평가 우선순위 선택
// ============================================================

/**
 * 평가방식 단일 도출 (§60·시행령 §49②④) — 입력 금액에서 평가방법 파생.
 * 우선순위: 시가(매매·수용·경매) > 감정가 > 유사매매사례가액 > 보충적 평가.
 *   - market·appraised(해당 재산 직접 시가)는 §49①상 동순위이나, 본 엔진은 매매 우선 tie-break(D-4).
 *     §49② "평가기준일에 가장 가까운 날" 규칙은 평가일 입력 부재로 미반영(설계 동결 한계).
 *   - similar_sales(유사매매사례)는 §49④ "시가로 본다"이나 §49② 단서로 해당 재산 시가 있으면 배제
 *     → if-chain상 market/appraised에서 먼저 return되어 자연 후순위.
 * UI 평가방식 라디오 삭제(2026-06-08) 후 valuationMethod·부표2코드·감정수수료 판정의 단일 진실.
 */
export function resolveValuationMethod(item: EstateItem): ValuationMethod {
  if (item.marketValue != null && item.marketValue > 0) return "market_value";
  if (item.appraisedValue != null && item.appraisedValue > 0) return "appraisal";
  if (item.similarSalesValue != null && item.similarSalesValue > 0) return "similar_sales";
  if (item.standardPrice != null && item.standardPrice > 0) return "standard_price";
  return "standard_price";
}

/**
 * 시가 우선 원칙으로 평가액 및 방법 결정 (§60) — resolveValuationMethod 단일 진실 사용.
 */
function resolveValuationAmount(item: EstateItem): {
  amount: number;
  method: ValuationMethod;
} {
  const method = resolveValuationMethod(item);
  const amount =
    method === "market_value"
      ? (item.marketValue ?? 0)
      : method === "appraisal"
        ? (item.appraisedValue ?? 0)
        : method === "similar_sales"
          ? (item.similarSalesValue ?? 0)
          : (item.standardPrice ?? 0);
  return { amount, method };
}

/**
 * §61⑤·시행령 §50⑦·시행규칙 §15의2 — 임대 부동산 임대료환산가액.
 * 환산가액 = (월 임대료 × 12 ÷ 율) + 임대보증금. 율은 평가기준일별 12%·18%(`rental-conversion-rate.ts`).
 * 월세 미입력 또는 율이 없는 시기(1999.5.6. 이전)는 0(미적용).
 * convertLeaseToValue(보증금 자본환원 별도 용도)와 다른 산식 — 혼동 금지.
 */
function calcRentalConversionValue(item: EstateItem, ratePercent: RentalRatePercent): number {
  const monthly = item.monthlyRent ?? 0;
  if (monthly <= 0 || ratePercent === null) return 0;
  return capitalizeAnnualRent(monthly * 12, ratePercent) + (item.leaseDeposit ?? 0);
}

type RentalRatePercent = ReturnType<typeof rentalConversionRatePercent>;

/** 율이 없는 시기(1999.5.6. 이전)에 보충평가 + 월세 입력 → 환산을 하지 않은 근거 안내(시기별 문구) */
function rentalNoRateWarnings(item: EstateItem, method: ValuationMethod, valuationDate?: string): string[] {
  if (method !== "standard_price" || (item.monthlyRent ?? 0) <= 0) return [];
  const notice = rentalConversionNoRateNotice(valuationDate);
  return notice ? [notice] : [];
}

/**
 * §61⑤·시행령 §50⑧1호·사전법령해석재산2020-(2021.06.04, 교재 인용·미검증) —
 * 구분등기 안 된 1동 건물이 일부만 임대 중일 때 미임대(공실)분 기준시가.
 *   미임대분 기준시가 = 미임대분 건물 기준시가(직접입력)
 *                     + 미임대분 토지 기준시가(= 전체 부수토지 기준시가 × 미임대건물면적 / 전체건물면적)
 * 토지는 면적 직접 안분(round 비율 곱 금지 — feedback_safemul_decimal_apportion_precision).
 * 면적 미입력(0) 시 0 반환 → 임대료환산 단일 비교 동작 보존(완전 하위호환).
 * export: UI 자동계산 박스가 동일 산식을 단일 진실로 재사용(single-source-engine-helper).
 */
export function calcVacantPortionStandardPrice(item: EstateItem): number {
  const vacantArea = item.vacantBuildingArea ?? 0;
  const totalArea = item.totalBuildingArea ?? 0;
  if (vacantArea <= 0 || totalArea <= 0) return 0;
  const vacantBuildingStd = item.vacantBuildingStandardPrice ?? 0;
  const totalLandStd = item.appurtenantLandStandardPrice ?? 0;
  // 곱 2^53 초과 시 몫을 double로 나누면 1원 과소, 면적이 소수면 safeMultiply가 면적을 절사했다 →
  //   정수면 BigInt, 소수면 double 단일 floor(2026-12-14)
  const vacantLandStd = safeMultiplyThenDivide(totalLandStd, vacantArea, totalArea);
  return vacantBuildingStd + vacantLandStd;
}

/**
 * §66·시행령 §63 — 저당권 등이 설정된 재산 평가 특례.
 * §60 평가액(보충평가 시 §61⑤ 임대료환산가액과 MAX) 과 "그 재산이 담보하는 채권액"
 * (§63② — 저당[신용보증액 차감] + 전세/임대보증금 합산) 중 **큰 금액**(MAX). 차감이 아니라 하한.
 *   - ㉱ 임대료환산: method==="standard_price"(보충평가) 케이스만 (§61⑤은 §61①~④ 보충평가와 비교).
 *   - ㉲ 신용보증 차감: 저당분(§66 1호)에서만, 음수 가드 (시행령 §63②).
 * 담보채무 자체는 별도로 §14 부채로 공제한다.
 */
function applyCollateralFloor(
  amount: number,
  item: EstateItem,
  method: ValuationMethod,
  ratePercent: RentalRatePercent,
): { valuatedAmount: number; securedClaim: number; raised: boolean; rentalRaised: boolean } {
  // ㉱ 임대료환산가액 — 보충평가 케이스만 (§61⑤). 1동 일부 임대 시 임대분 환산 + 미임대분 기준시가.
  let baseAmount = amount;
  let rentalRaised = false;
  if (method === "standard_price") {
    const rentalValue = calcRentalConversionValue(item, ratePercent);
    if (rentalValue > 0) {
      // 임대보증금 평가특례액 = 임대분 환산가액 + 미임대분 기준시가(미임대 미입력 시 0 = 종전 동작).
      const specialValue = rentalValue + calcVacantPortionStandardPrice(item);
      if (specialValue > amount) {
        baseAmount = specialValue;
        rentalRaised = true;
      }
    }
  }
  // ㉲ 신용보증 차감 — 저당분(§66 1호)만, 음수 가드 (§63②). computeSecuredClaim 단일 진실.
  const securedClaim = computeSecuredClaim(item);
  const valuatedAmount = Math.max(baseAmount, securedClaim);
  return { valuatedAmount, securedClaim, raised: valuatedAmount > baseAmount, rentalRaised };
}

/** §61⑤ 임대료환산·§63② 신용보증 차감 breakdown 행 (4 평가 함수 공통, raised 행 앞에 삽입) */
function extraCollateralRows(
  item: EstateItem,
  rentalRaised: boolean,
  ratePercent: RentalRatePercent,
): CalculationStep[] {
  const rows: CalculationStep[] = [];
  if (rentalRaised && ratePercent !== null) {
    const rentalValue = calcRentalConversionValue(item, ratePercent);
    // 율은 평가기준일마다 다르다(상증칙 §15의2) — 어느 율로 나눴는지 행에 밝힌다.
    const note =
      ratePercent === 18
        ? `1년간 임대료 ÷ 18% + 임대보증금 — 2009.4.22. 이전 상속·증여분(${VALUATION.RENTAL_CONVERSION_RATE_RULE} 종전 규정 · §61⑤는 당시 제7항)`
        : `1년간 임대료 ÷ 12% + 임대보증금 (${VALUATION.RENTAL_CONVERSION_RATE_RULE})`;
    const vacantArea = item.vacantBuildingArea ?? 0;
    const totalArea = item.totalBuildingArea ?? 0;
    const hasVacant = vacantArea > 0 && totalArea > 0;
    if (hasVacant) {
      // 1동 일부 임대 — 임대분 환산 + 미임대분(건물·토지) 분해 표시 (§61⑤)
      const vacantBuildingStd = item.vacantBuildingStandardPrice ?? 0;
      const vacantLandStd = safeMultiplyThenDivide(item.appurtenantLandStandardPrice ?? 0, vacantArea, totalArea);
      rows.push({ label: "§61⑤ 임대료환산가액 (임대분)", amount: rentalValue, lawRef: VALUATION.RENTAL_CONVERSION, note });
      if (vacantBuildingStd > 0) {
        rows.push({ label: "미임대분 건물 기준시가", amount: vacantBuildingStd, lawRef: VALUATION.RENTAL_CONVERSION });
      }
      if (vacantLandStd > 0) {
        rows.push({ label: "미임대분 토지 기준시가 (면적안분)", amount: vacantLandStd, lawRef: VALUATION.RENTAL_CONVERSION });
      }
      rows.push({
        label: "임대보증금 평가특례 합계",
        amount: rentalValue + vacantBuildingStd + vacantLandStd,
        lawRef: VALUATION.RENTAL_CONVERSION,
      });
    } else {
      // 환산가액 자체를 보인다 — 최종 평가액은 §66 담보채권액 하한이 더 크면 그 값이라
      // 이 행에 넣으면 환산가액이 담보채권액으로 둔갑한다(교재 저당권 사례: 환산 5억 → 5.2억 표시).
      rows.push({ label: "§61⑤ 임대료환산가액 적용", amount: rentalValue, lawRef: VALUATION.RENTAL_CONVERSION, note });
    }
  }
  const cg = item.creditGuaranteeAmount ?? 0;
  if (cg > 0) {
    rows.push({ label: "§63② 신용보증기관 보증액 차감", amount: -cg, lawRef: VALUATION.COLLATERAL_SPECIAL });
  }
  return rows;
}

/**
 * 담보채무는 평가에서 차감하지 않으므로 채무공제(§14) 입력을 안내 (Phase 1 — 자동반영 전).
 * 주의: §14(부채 명세 공제)는 **상속세 전용** 개념이다. 증여세에는 §14 부채명세 공제가 없으므로
 * (채무는 부담부증여 §47① 인수채무로만 차감) 증여 엔진에서는 이 경고를 필터링한다(gift-tax.ts).
 */
export const COLLATERAL_DEBT_NOTICE =
  "저당권 등 담보채무는 평가액에서 차감되지 않습니다 — 채무로서 부채 명세(§14)에 입력해야 과세가액에서 공제됩니다.";

/**
 * 담보채무 안내는 「§14 자동 공제」(deductSecuredClaimAsDebt)가 꺼져 있을 때만 낸다.
 * 켜져 있으면 `deriveCollateralDebts`가 같은 담보채무를 이미 §14 채무로 뺀다 — 그때 「부채 명세에 입력해야 공제」라고
 * 하면 그 말을 따른 입력이 같은 채무를 두 번 뺀다(2026-12-18 실측: 저당 1.5억 · 토글 ON + 채무 1.5억 입력 → 과세가액 차감 3억).
 */
function collateralDebtNotice(item: EstateItem, securedClaim: number): string[] {
  return securedClaim > 0 && item.deductSecuredClaimAsDebt !== true ? [COLLATERAL_DEBT_NOTICE] : [];
}

// ============================================================
// 토지 평가 (§61 ① — 개별공시지가)
// ============================================================

export function evaluateLand(
  item: EstateItem,
  /** 평가기준일(상속개시일·증여일) — §61⑤ 임대료 환산 율(12%·18%) 판정. 없으면 현행 12%. */
  valuationDate?: string,
): PropertyValuationResult {
  const rentalRate = rentalConversionRatePercent(valuationDate);
  if (item.category !== "real_estate_land") {
    throw new TaxCalculationError(
      TaxErrorCode.INVALID_INPUT,
      "evaluateLand: 토지 자산이 아닙니다.",
    );
  }

  const { amount, method } = resolveValuationAmount(item);
  const { valuatedAmount, securedClaim, raised, rentalRaised } = applyCollateralFloor(amount, item, method, rentalRate);

  return {
    estateItemId: item.id,
    method,
    valuatedAmount,
    breakdown: [
      { label: "토지 평가액", amount, lawRef: VALUATION.REAL_ESTATE_SUPP },
      ...extraCollateralRows(item, rentalRaised, rentalRate),
      ...(raised
        ? [{ label: "§66 담보채권액 하한 적용", amount: valuatedAmount, lawRef: VALUATION.COLLATERAL_SPECIAL }]
        : []),
      { label: "평가액", amount: valuatedAmount },
    ],
    warnings: [
      ...(method === "standard_price" ? ["개별공시지가 기준 보충적 평가 적용 — 시가 확인 권장"] : []),
      ...collateralDebtNotice(item, securedClaim),
      ...rentalNoRateWarnings(item, method, valuationDate),
    ],
  };
}

// ============================================================
// 아파트 평가 (§61 ① — 공동주택 기준시가 / 시가 우선)
// ============================================================

export function evaluateApartment(
  item: EstateItem,
  /** 평가기준일(상속개시일·증여일) — §61⑤ 임대료 환산 율(12%·18%) 판정. 없으면 현행 12%. */
  valuationDate?: string,
): PropertyValuationResult {
  const rentalRate = rentalConversionRatePercent(valuationDate);
  if (item.category !== "real_estate_apartment") {
    throw new TaxCalculationError(
      TaxErrorCode.INVALID_INPUT,
      "evaluateApartment: 아파트 자산이 아닙니다.",
    );
  }

  const { amount, method } = resolveValuationAmount(item);
  const { valuatedAmount, securedClaim, raised, rentalRaised } = applyCollateralFloor(amount, item, method, rentalRate);

  const warnings: string[] = [];
  if (method === "standard_price") {
    warnings.push("공동주택 기준시가 보충적 평가 — 실거래가 확인 권장");
  }
  warnings.push(...collateralDebtNotice(item, securedClaim));
  warnings.push(...rentalNoRateWarnings(item, method, valuationDate));

  return {
    estateItemId: item.id,
    method,
    valuatedAmount,
    breakdown: [
      { label: "아파트 평가액", amount, lawRef: VALUATION.PRINCIPLE },
      ...extraCollateralRows(item, rentalRaised, rentalRate),
      ...(raised
        ? [{ label: "§66·§63② 담보채권액(저당+임대보증금) 하한 적용", amount: valuatedAmount, lawRef: VALUATION.COLLATERAL_SPECIAL }]
        : []),
      { label: "평가액", amount: valuatedAmount },
    ],
    warnings,
  };
}

// ============================================================
// 단독주택·다가구 평가 (§61 ① — 개별주택가격 / 시가 우선)
// ============================================================

export function evaluateDetachedHouse(
  item: EstateItem,
  /** 평가기준일(상속개시일·증여일) — §61⑤ 임대료 환산 율(12%·18%) 판정. 없으면 현행 12%. */
  valuationDate?: string,
): PropertyValuationResult {
  const rentalRate = rentalConversionRatePercent(valuationDate);
  if (item.category !== "real_estate_building") {
    throw new TaxCalculationError(
      TaxErrorCode.INVALID_INPUT,
      "evaluateDetachedHouse: 건물(단독주택) 자산이 아닙니다.",
    );
  }

  const { amount: baseAmount, method } = resolveValuationAmount(item);
  // §61①2호+1호 경로 B — 일괄고시(§61①3호) 대상 아닌 일반 상업용 건물의 보충평가:
  // 건물 기준시가(baseAmount) + 부수토지 개별공시지가(appurtenantLandStandardPrice) 합산.
  // 보충평가(standard_price)일 때만 가산. 시가·감정·매매사례는 통합액에 부수토지 포함되므로 무시.
  const landAddon =
    method === "standard_price" ? (item.appurtenantLandStandardPrice ?? 0) : 0;
  const amount = baseAmount + landAddon;
  const { valuatedAmount, securedClaim, raised, rentalRaised } = applyCollateralFloor(amount, item, method, rentalRate);

  return {
    estateItemId: item.id,
    method,
    valuatedAmount,
    breakdown: [
      ...(landAddon > 0
        ? [
            { label: "건물 기준시가", amount: baseAmount, lawRef: VALUATION.REAL_ESTATE_SUPP },
            { label: "부수토지 개별공시지가", amount: landAddon, lawRef: VALUATION.REAL_ESTATE_SUPP },
          ]
        : [{ label: "단독주택 평가액", amount, lawRef: VALUATION.REAL_ESTATE_SUPP }]),
      ...extraCollateralRows(item, rentalRaised, rentalRate),
      ...(raised
        ? [{ label: "§66·§63② 담보채권액(저당+임대보증금) 하한 적용", amount: valuatedAmount, lawRef: VALUATION.COLLATERAL_SPECIAL }]
        : []),
      { label: "평가액", amount: valuatedAmount },
    ],
    warnings: [
      ...(method === "standard_price" ? ["개별주택가격 보충적 평가 — 시가 확인 권장"] : []),
      ...collateralDebtNotice(item, securedClaim),
      ...rentalNoRateWarnings(item, method, valuationDate),
    ],
  };
}

// ============================================================
// 상업용 건물 평가 (§61 ① — 건물 기준시가)
// ============================================================

export function evaluateBuilding(
  item: EstateItem,
  /** 평가기준일(상속개시일·증여일) — §61⑤ 임대료 환산 율(12%·18%) 판정. 없으면 현행 12%. */
  valuationDate?: string,
): PropertyValuationResult {
  const rentalRate = rentalConversionRatePercent(valuationDate);
  if (item.category !== "real_estate_building") {
    throw new TaxCalculationError(
      TaxErrorCode.INVALID_INPUT,
      "evaluateBuilding: 건물 자산이 아닙니다.",
    );
  }
  const { amount, method } = resolveValuationAmount(item);
  const { valuatedAmount, securedClaim, raised, rentalRaised } = applyCollateralFloor(amount, item, method, rentalRate);

  return {
    estateItemId: item.id,
    method,
    valuatedAmount,
    breakdown: [
      { label: "건물 평가액", amount, lawRef: VALUATION.REAL_ESTATE_SUPP },
      ...extraCollateralRows(item, rentalRaised, rentalRate),
      ...(raised
        ? [{ label: "§66 담보채권액 하한 적용", amount: valuatedAmount, lawRef: VALUATION.COLLATERAL_SPECIAL }]
        : []),
      { label: "평가액", amount: valuatedAmount },
    ],
    warnings: [
      ...(method === "standard_price" ? ["건물 기준시가 보충적 평가 — 감정평가 고려 권장"] : []),
      ...collateralDebtNotice(item, securedClaim),
      ...rentalNoRateWarnings(item, method, valuationDate),
    ],
  };
}

// ============================================================
// 전세보증금 반환채권 평가 (§61 — 상속세 전용)
// 임차인(피상속인)이 임대인에게 맡긴 전세보증금 = 반환받을 채권
// 평가액 = 전세보증금 액면가 (시가 = 액면)
// 주의: §61의 "보증금 ÷ 12%" 공식은 임대료 수익을 자본화하는 공식으로
//       전세권(권리) 평가가 아니라 임대수익 재산 평가에 적용되는 것임.
// ============================================================

export function evaluateRentalConversion(item: EstateItem): PropertyValuationResult {
  if (item.category !== "deposit") {
    throw new TaxCalculationError(
      TaxErrorCode.INVALID_INPUT,
      "evaluateRentalConversion: 전세보증금 반환채권 자산이 아닙니다.",
    );
  }
  if (!item.leaseDeposit || item.leaseDeposit <= 0) {
    throw new TaxCalculationError(
      TaxErrorCode.INVALID_INPUT,
      "evaluateRentalConversion: 전세보증금 금액이 필요합니다.",
    );
  }

  const amount = item.leaseDeposit;

  return {
    estateItemId: item.id,
    method: "market_value",
    valuatedAmount: amount,
    breakdown: [
      {
        label: "전세보증금 반환채권 (액면가)",
        amount,
        lawRef: VALUATION.PRINCIPLE,
        note: "임차인이 임대인에게 맡긴 전세보증금 — 반환받을 채권의 시가 = 액면",
      },
    ],
    warnings: [],
  };
}

// ============================================================
// 통합 평가 디스패처 — 자산 종류에 따라 적합한 함수 호출
// ============================================================

export function evaluateEstateItem(
  item: EstateItem,
  /** 평가기준일(상속개시일·증여일) — 부동산 §61⑤ 임대료 환산 율 판정에 쓴다. 없으면 현행. */
  valuationDate?: string,
): PropertyValuationResult {
  switch (item.category) {
    case "real_estate_land":
      return evaluateLand(item, valuationDate);
    case "real_estate_apartment":
      return evaluateApartment(item, valuationDate);
    case "real_estate_building":
      return evaluateDetachedHouse(item, valuationDate);
    case "cash":
      return evaluateCash(item);
    case "financial":
      return evaluateFinancial(item, valuationDate);
    case "deposit":
      return evaluateRentalConversion(item);
    case "superficies":
      return evaluateSuperficies(item);
    case "intangible_ip":
      return evaluateIntangibleIp(item);
    case "receivable":
      return evaluateReceivable(item);
    case "convertible_bond":
      return evaluateConvertibleBond(item);
    case "trust_benefit":
      return evaluateTrustBenefit(item);
    case "periodic_payment":
      return evaluatePeriodicPayment(item);
    case "crypto_asset":
      return evaluateCryptoAsset(item, valuationDate);
    case "listed_stock":
    case "unlisted_stock":
      throw new TaxCalculationError(
        TaxErrorCode.INVALID_INPUT,
        "주식 평가는 property-valuation-stock.ts를 사용하세요.",
      );
    default: {
      // other — §60 시가 우선순위(market→appraised→similar→standard) 적용.
      //   marketValue만 읽으면 감정가액·유사매매·기준시가만 입력된 기타재산이 0원 평가됨(§60②·상증령 §49①2호 위배).
      const { amount, method } = resolveValuationAmount(item);
      return {
        estateItemId: item.id,
        method,
        valuatedAmount: amount,
        breakdown: [
          { label: "기타재산 평가액", amount, lawRef: VALUATION.INTANGIBLE },
        ],
        // 증여이익 계산기 이관분(§33~§45의5 법정 산식 산정액)은 평가 방법을 고를 재산이 아니다 — 경고 없음.
        warnings: item.isStatutoryFormulaValue
          ? []
          : ["기타재산 — 유형에 맞는 평가 방법 세무사 확인 권장"],
      };
    }
  }
}

/**
 * 전체 상속·증여 재산 일괄 평가
 *
 * 모든 자산을 평가에 포함한다 (이전: listed_stock·V1 간편 비상장주식을 배제 → grossEstate 누락 버그).
 * 라우팅:
 *   - 비상장주식 V2 입력(unlistedStockValuationV2) → 상세 어댑터 (Phase 5-A).
 *   - listed_stock / V1 간편 비상장(unlistedStockData) → evaluateStockAsPropertyResult (computeStockValuation 단일 진실).
 *   - 그 외(부동산·금융·임대차 등) → evaluateEstateItem.
 * ⚠️ evaluateEstateItem은 listed_stock/unlisted_stock에 throw하므로 주식은 반드시 위 두 분기로 라우팅.
 */
export function evaluateAllEstateItems(
  items: EstateItem[],
  /**
   * 평가기준일(상속개시일·증여일) — 상장·간편 비상장 주식 보충평가(U-18)와 부동산 §61⑤ 임대료 환산 율(2009.4.22. 이전 18%)에 전달.
   * 없으면 §53⑧2호 전부매각 할증 배제가 missing_input으로 꺼지고 §54④ 단서 연혁 게이트가 현행으로 본다.
   */
  valuationDate?: string,
): PropertyValuationResult[] {
  return items.map((i) => {
    // V2 라우팅은 mode==="formal" + V2 객체 동시 충족 시에만 (2026-05-31 fix — dual-truth 차단).
    // 종전: V2 객체 존재만으로 라우팅 → simple mode에서 V2 객체 stale 잔류 시 V1 산식 무시되어
    // computeStockValuation(resolveUnlistedDisplayMode 통과·V1=500m)과 evaluateAllEstateItems(V2=400m)
    // 사이 dual-truth 발생. resolveUnlistedDisplayMode 단일 진실 통일로 3경로 정합.
    if (
      i.category === "unlisted_stock" &&
      resolveUnlistedDisplayMode(i) === "formal" &&
      i.unlistedStockValuationV2
    ) {
      return evaluateUnlistedStockV2AsPropertyResult(i, valuationDate);
    }
    if (i.category === "listed_stock" || i.category === "unlisted_stock") {
      return evaluateStockAsPropertyResult(i, valuationDate);
    }
    return evaluateEstateItem(i, valuationDate);
  });
}

/**
 * 엔진 권위 평가액(valuatedAmount) 단일 진실 헬퍼 (T2 — R1 dual-truth 제거).
 *
 * `resolveEstateItemValue`(§60 우선순위만)와 달리 §66 담보채권 하한(`max(평가, securedClaim)`)·
 * 주식 라우팅을 **엔진과 동일하게** 반영한다. 검증(`validateEstateItemAllocations`)·
 * 집계표 표시(source-summary)가 이 함수를 단일 진실로 사용해 합계열↔인별열 기준을 통일.
 *
 * ⚠️ `evaluateEstateItem`은 주식에 throw → 반드시 `evaluateAllEstateItems` 경유(주식 라우팅 포함).
 */
export function resolveEngineValuatedAmount(item: EstateItem, valuationDate?: string): number {
  return evaluateAllEstateItems([item], valuationDate)[0]?.valuatedAmount ?? 0;
}

/**
 * listed_stock / V1 간편 비상장(unlistedStockData) → PropertyValuationResult 어댑터.
 *
 * 평가액은 §60 단일 진실 resolveEstateItemValue에 위임 (1-A 수정):
 *   1순위: marketValue (시가 — 매매사례가·감정가·수용가·경매가)
 *   2순위: appraisedValue (감정가)
 *   3순위: standardPrice (기준시가)
 *   4순위: computeStockValuation (주식 보충평가 — §63 2개월 평균 또는 §54 순손익·순자산)
 *
 * 수정 전(Bug #1): computeStockValuation 단독 → 명시 시가·감정·기준시가 무시 → 법령 §60 위반.
 * 수정 후: resolveEstateItemValue → 4경로(엔진·validate·UI·문서상) 단일 진실 통일.
 *
 * 범위: 상장(listed_stock) + V1 간편 비상장(unlisted_stock, unlistedValuationMode="simple").
 * V2 비상장은 evaluateAllEstateItems(:373)에서 이미 별도 라우팅 — 본 함수 미호출.
 *
 * ⚠️ breakdown.method 보정:
 *   - marketValue 사용 시: "market_value"
 *   - appraisedValue 사용 시: "appraisal"
 *   - standardPrice 사용 시: "standard_price"
 *   - computeStockValuation fallback: 상장="market_value"(§60①1호 시가로 봄), 비상장="standard_price"(§63①1호나목 보충적 평가)
 */
function evaluateStockAsPropertyResult(item: EstateItem, valuationDate?: string): PropertyValuationResult {
  // §60 우선순위: 명시 평가액 → 주식 보충평가 fallback (평가기준일 전달 — U-18)
  const amount = resolveEstateItemValue(item, valuationDate);
  const isListed = item.category === "listed_stock";

  // method: 어느 경로로 평가했는지 정확히 반영
  let method: ValuationMethod;
  let label: string;
  // 보충평가로 평가했으면 그 엔진 함수의 고지를 싣는다 — 평가액(숫자)만 받아 상장 고지
  // (§63③ 할증·1997~1999 「평가기준일 전 3개월」 확인 필요 등)가 결과에서 사라졌다.
  // 간편평가(V1)는 §54①·④ 연혁(U-19) + §63③ 할증 고지 — 결과 화면 간편 평가조서와 같은 목록.
  let engineNotices: string[] = [];
  // 부표1 ⑥ 단가 echo — 보충평가(§63①1호가목)로 평가했을 때만 엔진이 쓴 종가평균(할증 전)
  let listedStockClosingAvg: number | undefined;
  // §60② 시가(시가·감정가액·매매사례가액) — 최대주주 할증·연혁 고지는 평가액과 같은 헬퍼(resolveEstateItemValue)
  const stockMv = resolveStockMarketValuePremium(item, valuationDate);
  const mvSuffix = stockMv && stockMv.percent > 0 ? ` (최대주주 할증 ${stockMv.percent}% 포함)` : "";
  if (stockMv) engineNotices = stockMv.notices;
  if (stockMv?.source === "market_value") {
    method = "market_value";
    label = (isListed ? "상장주식 시가 (명시)" : "비상장주식 시가 (명시)") + mvSuffix;
  } else if (stockMv?.source === "appraisal") {
    method = "appraisal";
    label = (isListed ? "상장주식 감정가액" : "비상장주식 감정가액") + mvSuffix;
  } else if (stockMv?.source === "similar_sales") {
    method = "similar_sales";
    label = (isListed ? "상장주식 매매사례가액" : "비상장주식 매매사례가액") + mvSuffix;
  } else {
    // 주식은 standardPrice(기준시가)를 쓰지 않는다 — §63①1호 보충평가(resolveEstateItemValue와 같은 순서)
    // 주식 보충평가 fallback (§63 2개월 평균 또는 §54 순손익·순자산)
    // 상장 §63①1호가목 평균액 = §60①1호 「시가로 본다」 / 비상장 §63①1호나목 순손익·순자산 = 보충적 평가(장부가액 아님)
    method = isListed ? "market_value" : "standard_price";
    label = isListed ? "상장주식 평가액" : "비상장주식 평가액(간편)";
    const detail = computeStockValuationDetail(item, valuationDate);
    engineNotices = detail.notices;
    listedStockClosingAvg = detail.listedStockClosingAvg;
  }

  return {
    estateItemId: item.id,
    method,
    valuatedAmount: amount,
    breakdown: [
      {
        label,
        amount,
        lawRef: isListed ? VALUATION.LISTED_STOCK : VALUATION.UNLISTED_FORMULA,
      },
    ],
    warnings: [
      ...(amount === 0
        ? ["주식 평가액 0 — 입력(주식 수·시세 또는 순손익·순자산가치)을 확인하세요."]
        : []),
      ...engineNotices,
    ],
    ...(listedStockClosingAvg !== undefined ? { listedStockClosingAvg } : {}),
  };
}

/**
 * V2 평가 결과 → PropertyValuationResult 어댑터 (Phase 5-A)
 *
 * Plan: docs/00-pm/inheritance-unlisted-stock-valuation-besshi-4-buppyo-3.plan.md
 * Engine: lib/tax-engine/property-valuation/unlisted-orchestrator.ts
 */
function evaluateUnlistedStockV2AsPropertyResult(
  item: EstateItem,
  valuationDate?: string,
): PropertyValuationResult {
  if (!item.unlistedStockValuationV2) {
    throw new TaxCalculationError(
      TaxErrorCode.INVALID_INPUT,
      "evaluateUnlistedStockV2AsPropertyResult: unlistedStockValuationV2 필요",
    );
  }
  // U-06 — 평가기준일 칸이 비면 상속개시일·증여일(computeStockValuation·④ injectUnlistedV2EvaluationDate와 같은 fallback, R-1)
  const raw = item.unlistedStockValuationV2;
  const fallbackDate = coerceOptionalDate(raw.evaluationDate) ? undefined : coerceOptionalDate(valuationDate);
  const v2 = evaluateUnlistedStockV2(fallbackDate ? { ...raw, evaluationDate: fallbackDate } : raw);
  return {
    estateItemId: item.id,
    method: "standard_price", // §63①1호나목 보충적 평가 (장부가액 아님)
    valuatedAmount: v2.totalValuation,
    breakdown: [
      {
        label: "1주당 순자산가치 ④",
        amount: v2.netAssetPerShare,
        lawRef: VALUATION.UNLISTED_FORMULA,
      },
      {
        label: "1주당 순손익가치 ⑤",
        amount: v2.netIncomePerShare,
        lawRef: VALUATION.UNLISTED_NET_INCOME_FORMULA,
      },
      {
        label: "1주당 평가액 ⑥",
        amount: v2.finalPerShareValue,
        lawRef: VALUATION.UNLISTED_FORMULA,
        note: v2.netAssetFloorApplied ? `${section54_1FloorPercentLabel(v2.netAssetFloorRate)} 하한 발동` : v2.netAssetOnlyBasis ? "§54④ 순자산가치" : "가중평균 본칙",
      },
      ...(v2.goodwillCalculation.goodwillFinal > 0
        ? [
            {
              label: "영업권 평가액",
              amount: v2.goodwillCalculation.goodwillFinal,
              lawRef: VALUATION.GOODWILL_FORMULA,
            },
          ]
        : []),
      ...(v2.premiumRate > 0
        ? [
            {
              label: `최대주주 할증평가 ×${100 + v2.premiumPercent}%`,
              amount: v2.premiumPerShare,
              lawRef: VALUATION.MAX_SHAREHOLDER_PREMIUM,
            },
          ]
        : []),
      {
        label: "보유 주식수",
        amount: item.unlistedStockValuationV2.ownedShares,
        note: "주",
      },
      {
        label: "비상장주식 V2 평가액",
        amount: v2.totalValuation,
        lawRef: VALUATION.UNLISTED_STOCK,
      },
    ],
    warnings: v2.warnings,
  };
}
