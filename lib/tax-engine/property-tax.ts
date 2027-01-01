/**
 * 재산세 메인 통합 엔진 (Pure Engine)
 *
 * 2-레이어 아키텍처 Layer 2:
 *   DB 직접 호출 없음 — 세율 데이터는 매개변수로 전달
 *
 * 계산 순서:
 * 1. calcTaxBase()        — 공정시장가액비율 × 공시가격 (§110, 시행령 §109 — 2024·2025·2026 1세대1주택 43~45%)
 * 2. calcHousingTax()     — 주택 누진세율 4구간 / 1세대1주택 특례 (§111①1, §111③)
 * 3. calcBuildingTax()    — 건축물 일반 0.25% / 골프·오락 4% (§111①2)
 * 4. applyTaxCap()        — 세부담상한 150% (주택 미적용 — §122 단서)
 * 5. calcSurtax()         — 지방교육세 20% + 도시지역분 0.14% + 지역자원시설세 (§151, §112, §146③)
 * 6. calculatePropertyTax() — 메인 엔트리, 서브엔진 stub 포함
 *
 * ─── 종부세 연동 ───
 * export { PropertyTaxResult }
 *   taxBase       → 종부세 비율 안분 입력
 *   determinedTax → 종부세 재산세공제 입력
 */

import { applyRate, applyFairMarketRatio } from "./tax-utils";
import { calcSurtax, calcInstallment } from "./property-tax-surtax";
import { installmentWarnings } from "./property-tax-surtax";
import { applyJeonseFraudPropertyReduction } from "./property-jeonse-fraud-reduction";
import { chooseOneHouseSpecialOrReduction } from "./property-jeonse-fraud-reduction";
import { PROPERTY, PROPERTY_CONST } from "./legal-codes";
import { TaxCalculationError, TaxErrorCode } from "./tax-errors";
import { calculateLandSplitPropertyTax } from "./property-tax-land-split";
import { calculateSeparatedPropertyTax } from "./property-tax-separated";
import { resolveTaxpayer, selectTaxpayerOutcome } from "./property-taxpayer";
import type {
  PropertyTaxInput,
  PropertyTaxResult,
} from "./types/property.types";
import type { TaxRatesMap } from "@/lib/db/tax-rates";
import { getCurrentPropertyRateSet } from "./data/property-rate-history";
import type { PropertyRateSet } from "./data/property-rate-history";
import { resolveBasisTax } from "./property-tax-recompute";
import { resolvePropertyTaxBaseDate } from "./property-separate-requirements";
import { format } from "./utc-date";
import { buildCapEcho } from "./property-tax-cap-echo";
import { resolveNonHousingUrbanCap } from "./property-tax-urban-cap";
import { resolveUrbanAreaTaxScope } from "./property-tax-urban-cap";
import {
  computeHousingTransitionalStep3,
  applyTaxCap,
} from "./property-tax-housing-cap";
// 800줄 분리: applyTaxCap을 property-tax-housing-cap.ts로 이동 — 외부(테스트) import 하위호환 re-export
export { applyTaxCap } from "./property-tax-housing-cap";

// ============================================================
// DB 세율 조회 헬퍼 — 공정시장가액비율 (정부 매년 고시)
// ============================================================

/**
 * DB rates에서 공정시장가액비율 추출.
 * rates 미전달 또는 해당 키 없을 때는 내부 상수 fallback.
 */
function getFairMarketRatio(
  rates: TaxRatesMap | undefined,
  subCategory: "housing" | "land_building",
): number {
  if (!rates) return subCategory === "housing"
    ? PROPERTY_CONST.FAIR_MARKET_RATIO_HOUSING
    : PROPERTY_CONST.FAIR_MARKET_RATIO_LAND_BUILDING;

  const key = `property:fair_market_ratio:${subCategory}` as Parameters<TaxRatesMap["get"]>[0];
  const record = rates.get(key);
  const ratio = (record?.rateTable as Record<string, number> | undefined)?.ratio;

  return typeof ratio === "number"
    ? ratio
    : subCategory === "housing"
      ? PROPERTY_CONST.FAIR_MARKET_RATIO_HOUSING
      : PROPERTY_CONST.FAIR_MARKET_RATIO_LAND_BUILDING;
}

// ============================================================
// P1-04: calcTaxBase — 공정시장가액비율 적용 + 천원 절사
// ============================================================

/**
 * 재산세 과세표준 계산 (지방세법 §110, 시행령 §109)
 *
 * - 주택: 공시가격 × 60%
 *   · 2024·2025·2026년 과세 1세대1주택: 공시가격 구간별 43%(3억 이하)·44%(6억 이하)·45%(6억 초과)
 *     — 시행령 §109①2호 단서. 공시가격 9억 초과 주택 포함 (특례세율 §111의2와 별개). 2022는 단일 45%·2023은 60%
 * - 토지·건축물: 공시가격 × 70%
 * - 선박·항공기: 시가표준액 그대로 (§110② — 공정시장가액비율 미적용)
 * - 지방세법상 과세표준 절사 규정 없음 — 원 단위
 */
export function calcTaxBase(
  publishedPrice: number,
  objectType: PropertyTaxInput["objectType"],
  rates?: TaxRatesMap,
  opts?: { isOneHousehold?: boolean; taxYear?: number },
): { taxBase: number; fairMarketRatio: number; legalBasis: string } {
  if (publishedPrice < 0) {
    throw new TaxCalculationError(
      TaxErrorCode.INVALID_INPUT,
      "공시가격은 0원 이상이어야 합니다.",
    );
  }

  // 지방세법 §110② — 선박·항공기 과세표준 = 시가표준액(공정시장가액비율은 §110① 토지·건축물·주택만).
  //   2011.1.1. 시행본·구 지방세법 §187②도 같은 문언 — 시기 게이트 없음.
  if (objectType === "vessel" || objectType === "aircraft") {
    return { taxBase: publishedPrice, fairMarketRatio: 1, legalBasis: PROPERTY.VESSEL_AIRCRAFT_TAX_BASE };
  }

  const isHousing = objectType === "housing";

  // 시행령 §109①2호 단서 — 2022년 납세의무 성립 1세대1주택 단일 비율 45% (제32747호, 9억 초과 포함)
  if (
    isHousing &&
    opts?.isOneHousehold === true &&
    opts.taxYear === PROPERTY_CONST.ONE_HOUSE_FMR_2022_YEAR
  ) {
    const fairMarketRatio = PROPERTY_CONST.ONE_HOUSE_FMR_2022_RATIO;
    return {
      taxBase: applyFairMarketRatio(publishedPrice, fairMarketRatio),
      fairMarketRatio,
      legalBasis: PROPERTY.FAIR_MARKET_RATIO_ONE_HOUSE,
    };
  }

  // 시행령 §109①2호 단서 — 2024·2025·2026년 납세의무 성립 1세대1주택 구간별 비율 (43/44/45%, 법령 명시값, DB보다 우선)
  if (
    isHousing &&
    opts?.isOneHousehold === true &&
    opts.taxYear != null &&
    PROPERTY_CONST.ONE_HOUSE_FMR_BRACKET_YEARS.includes(opts.taxYear)
  ) {
    const fairMarketRatio =
      publishedPrice <= PROPERTY_CONST.ONE_HOUSE_FMR_BRACKET_1
        ? PROPERTY_CONST.ONE_HOUSE_FMR_RATIO_1
        : publishedPrice <= PROPERTY_CONST.ONE_HOUSE_FMR_BRACKET_2
          ? PROPERTY_CONST.ONE_HOUSE_FMR_RATIO_2
          : PROPERTY_CONST.ONE_HOUSE_FMR_RATIO_3;
    return {
      taxBase: applyFairMarketRatio(publishedPrice, fairMarketRatio),
      fairMarketRatio,
      legalBasis: PROPERTY.FAIR_MARKET_RATIO_ONE_HOUSE,
    };
  }

  // DB rates 우선, fallback → 내부 상수 (정부 매년 고시 대응)
  const fairMarketRatio = getFairMarketRatio(
    rates,
    isHousing ? "housing" : "land_building",
  );

  const legalBasis = isHousing
    ? PROPERTY.FAIR_MARKET_RATIO_HOUSING
    : PROPERTY.FAIR_MARKET_RATIO_LAND;

  const taxBase = applyFairMarketRatio(publishedPrice, fairMarketRatio);

  return { taxBase, fairMarketRatio, legalBasis };
}

// ============================================================
// P1-04b: applyHousingTaxBaseCap — 주택 과세표준상한제 (§110③)
// ============================================================

/**
 * 주택 과세표준상한제 (지방세법 §110③, 시행령 §109의2)
 *
 * 과세표준상한액 = 직전연도 과세표준 상당액 + (당해 과세표준 × 과세표준상한율 5%)
 *   · 직전연도 과세표준 상당액 = 직전 시가표준액 × 당해 공정시장가액비율 (시행령 §109의2①)
 *   · 직전 시가표준액 없으면 당해 과세표준 동치 → 상한 미작동 (시행령 §109의2① 단서)
 * 주택의 당해 과세표준이 상한액보다 크면 상한액으로 한다.
 *
 * @param taxBase                 당해연도 과세표준 (calcTaxBase 산정값)
 * @param fairMarketRatio         당해 공정시장가액비율 (calcTaxBase 반환값 — 동일 비율 재사용)
 * @param priorYearPublishedPrice 직전연도 시가표준액 (미입력/음수 시 상한 미작동)
 */
export function applyHousingTaxBaseCap(
  taxBase: number,
  fairMarketRatio: number,
  priorYearPublishedPrice?: number,
): {
  cappedTaxBase: number;
  taxBaseBeforeCap: number;
  taxBaseCapApplied: boolean;
  taxBaseCapLimit: number;
  priorYearTaxBaseEquivalent: number;
  taxBaseCapRate: number;
} {
  const priorYearTaxBaseEquivalent =
    priorYearPublishedPrice != null && priorYearPublishedPrice >= 0
      ? applyRate(priorYearPublishedPrice, fairMarketRatio)
      : taxBase; // 직전 미입력 → 당해값 동치 (상한 미작동)

  const capIncrement = applyRate(taxBase, PROPERTY_CONST.TAX_BASE_CAP_RATE);
  const taxBaseCapLimit = priorYearTaxBaseEquivalent + capIncrement;
  const cappedTaxBase = Math.min(taxBase, taxBaseCapLimit);

  return {
    cappedTaxBase,
    taxBaseBeforeCap: taxBase,
    taxBaseCapApplied: cappedTaxBase < taxBase,
    taxBaseCapLimit,
    priorYearTaxBaseEquivalent,
    taxBaseCapRate: PROPERTY_CONST.TAX_BASE_CAP_RATE,
  };
}

// ============================================================
// P1-05: calcHousingTax — 주택 누진세율 (일반 / 1세대1주택 특례)
// ============================================================

/** 주택 세율 구간 */
interface HousingBracket {
  max?: number;
  rate: number;
  deduction: number;
}

/** 일반 주택 세율 4구간 (지방세법 §111①1) */
const HOUSING_GENERAL_BRACKETS: HousingBracket[] = [
  { max: 60_000_000,   rate: 0.001,  deduction: 0 },
  { max: 150_000_000,  rate: 0.0015, deduction: 30_000 },
  { max: 300_000_000,  rate: 0.0025, deduction: 180_000 },
  {                    rate: 0.004,  deduction: 630_000 },
];

/** 1세대1주택 특례 세율 4구간 (지방세법 §111③, 공시가격 9억 이하) */
const HOUSING_SPECIAL_BRACKETS: HousingBracket[] = [
  { max: 60_000_000,   rate: 0.0005, deduction: 0 },
  { max: 150_000_000,  rate: 0.001,  deduction: 30_000 },
  { max: 300_000_000,  rate: 0.002,  deduction: 180_000 },
  {                    rate: 0.0035, deduction: 630_000 },
];

function calcProgressiveHousingTax(taxBase: number, brackets: HousingBracket[]): number {
  for (const bracket of brackets) {
    if (bracket.max === undefined || taxBase <= bracket.max) {
      return applyRate(taxBase, bracket.rate) - bracket.deduction;
    }
  }
  const last = brackets[brackets.length - 1];
  return applyRate(taxBase, last.rate) - last.deduction;
}

/**
 * 주택 일반 표준세율 적용 구간(세율·누진공제) 조회 — 종부세 카드 산식 표시용(single-source).
 * 종부세 §4의3 재산세 안분은 표준세율(일반) 기준이므로 일반 구간만 노출한다.
 * UI는 이 헬퍼로 "과표 × 세율 − 누진공제" 라벨을 표시(dual-truth 차단 — 세율 하드코딩 금지).
 */
export function getHousingStandardRateBracket(
  taxBase: number,
): { rate: number; deduction: number } {
  for (const bracket of HOUSING_GENERAL_BRACKETS) {
    if (bracket.max === undefined || taxBase <= bracket.max) {
      return { rate: bracket.rate, deduction: bracket.deduction };
    }
  }
  const last = HOUSING_GENERAL_BRACKETS[HOUSING_GENERAL_BRACKETS.length - 1];
  return { rate: last.rate, deduction: last.deduction };
}

/**
 * 1세대 1주택 특례세율(지방세법 §111의2) 적용 구간(세율·누진공제) 조회 — 종부세 직전연도 재산세상당액 산식 표시용(single-source).
 * `getHousingStandardRateBracket`과 짝 — UI가 구간을 다시 계산하지 않도록 엔진 echo의 근거 표를 공유한다.
 */
export function getHousingSpecialRateBracket(
  taxBase: number,
): { rate: number; deduction: number } {
  for (const bracket of HOUSING_SPECIAL_BRACKETS) {
    if (bracket.max === undefined || taxBase <= bracket.max) {
      return { rate: bracket.rate, deduction: bracket.deduction };
    }
  }
  const last = HOUSING_SPECIAL_BRACKETS[HOUSING_SPECIAL_BRACKETS.length - 1];
  return { rate: last.rate, deduction: last.deduction };
}

/**
 * 1세대 1주택 세율 특례(지방세법 §111의2)가 적용되는 납세의무 성립연도인가 — 단일 소스.
 *
 * 재산세 납세의무는 과세기준일(6.1.)에 성립(지방세기본법 §34①8호)하므로 `taxYear` = 과세기준일의 연도.
 * 범위는 `PROPERTY_CONST.ONE_HOUSE_SPECIAL_FIRST_YEAR`~`LAST_YEAR`(법률 제17769호 부칙 제1조·제2조).
 * 재산세 계산기(`calculatePropertyTax`)·종부세 당해 재산세·종부세 직전연도 재산세상당액이 모두 이 술어를 쓴다
 * (직전연도 경로는 과세연도 − 1을 넘긴다).
 */
export function isOneHouseSpecialRateYear(taxYear: number): boolean {
  return (
    taxYear >= PROPERTY_CONST.ONE_HOUSE_SPECIAL_FIRST_YEAR &&
    taxYear <= PROPERTY_CONST.ONE_HOUSE_SPECIAL_LAST_YEAR
  );
}

/**
 * §111의2 특례 유효기간이 끝난 연도(2027~)에 1세대 1주택 9억 이하 주택을 계산할 때의 고지 — 해당 없으면 null.
 * 현행법은 부칙 제2조에 따라 2029년 성립분까지만 적용한다(이후 입법 연장 여부는 이 엔진이 알 수 없다).
 */
export function oneHouseSpecialLapsedWarning(
  taxYear: number,
  publishedPrice: number,
): string | null {
  if (taxYear <= PROPERTY_CONST.ONE_HOUSE_SPECIAL_LAST_YEAR) return null;
  if (publishedPrice > PROPERTY_CONST.ONE_HOUSE_SPECIAL_THRESHOLD) return null;
  return (
    `1세대 1주택 세율 특례(${PROPERTY.ONE_HOUSE_SPECIAL})는 ${PROPERTY_CONST.ONE_HOUSE_SPECIAL_LAST_YEAR}년 과세기준일까지 ` +
    `성립한 납세의무에만 적용됩니다(${PROPERTY.ONE_HOUSE_SPECIAL_VALIDITY}). ` +
    `${taxYear}년분은 표준세율(${PROPERTY.TAX_RATE})로 계산했습니다 — 이후 연장 여부 확인 필요.`
  );
}

/**
 * 1세대 1주택 공정시장가액비율 특례(영 §109①2호 단서)가 아직 정해지지 않은 연도의 고지 — 해당 없으면 null.
 * 그 연도가 `ONE_HOUSE_FMR_BRACKET_YEARS`에 들어가면 저절로 사라진다.
 */
export function oneHouseFmrNotice(taxYear: number): string | null {
  const years = PROPERTY_CONST.ONE_HOUSE_FMR_BRACKET_YEARS;
  const lastYear = years[years.length - 1];
  if (taxYear <= lastYear) return null;
  return (
    `1세대 1주택의 공정시장가액비율 43~45%(${PROPERTY.FAIR_MARKET_RATIO_ONE_HOUSE})는 ${lastYear}년분까지만 정해져 있어 ` +
    `본칙 ${PROPERTY_CONST.FAIR_MARKET_RATIO_HOUSING * 100}%로 계산했습니다. ${taxYear}년분 특례가 정해지면 재산세가 달라질 수 있습니다 — 확인 필요.`
  );
}

/**
 * 주택 재산세 산출세액 계산
 *
 * @param taxBase      과세표준 (원)
 * @param publishedPrice 공시가격 — 특례 적용 여부 판정에 사용
 * @param isOneHousehold 1세대1주택 특례 신청 여부
 * @returns { tax, appliedRate, oneHouseSpecialApplied, legalBasis }
 */
export function calcHousingTax(
  taxBase: number,
  publishedPrice: number,
  isOneHousehold: boolean,
): {
  tax: number;
  appliedRate: number;
  oneHouseSpecialApplied: boolean;
  legalBasis: string;
} {
  // 특례 적용 조건: 1세대1주택 + 공시가격 9억 이하
  const canApplySpecial =
    isOneHousehold &&
    publishedPrice <= PROPERTY_CONST.ONE_HOUSE_SPECIAL_THRESHOLD;

  const brackets = canApplySpecial
    ? HOUSING_SPECIAL_BRACKETS
    : HOUSING_GENERAL_BRACKETS;

  const tax = calcProgressiveHousingTax(taxBase, brackets);

  // 적용 세율: 해당 과세표준 구간의 marginal rate
  let appliedRate = brackets[brackets.length - 1].rate;
  for (const bracket of brackets) {
    if (bracket.max === undefined || taxBase <= bracket.max) {
      appliedRate = bracket.rate;
      break;
    }
  }

  const legalBasis = canApplySpecial
    ? PROPERTY.ONE_HOUSE_SPECIAL
    : PROPERTY.TAX_RATE;

  return { tax, appliedRate, oneHouseSpecialApplied: canApplySpecial, legalBasis };
}

// ============================================================
// P1-06: calcBuildingTax — 건축물 세율
// ============================================================

/**
 * 건축물 재산세 산출세액 계산 (지방세법 §111①2)
 *
 * - 일반: 0.25%
 * - 골프장·고급오락장: 4%
 * - 공장 (도시지역 내): 0.5%
 */
export function calcBuildingTax(
  taxBase: number,
  buildingType: PropertyTaxInput["buildingType"] = "general",
  rateSet: PropertyRateSet = getCurrentPropertyRateSet(),
): {
  tax: number;
  appliedRate: number;
  legalBasis: string;
} {
  let rate: number;
  let legalBasis: string;

  switch (buildingType) {
    case "golf_course":
    case "luxury":
      rate = rateSet.buildingLuxury;
      legalBasis = PROPERTY.BUILDING_LUXURY_RATE;
      break;
    case "factory":
      rate = rateSet.buildingFactory;
      legalBasis = PROPERTY.BUILDING_FACTORY_RATE;
      break;
    default:
      rate = rateSet.buildingGeneral;
      legalBasis = PROPERTY.BUILDING_GENERAL_RATE;
  }

  const tax = applyRate(taxBase, rate);
  return { tax, appliedRate: rate, legalBasis };
}

// ============================================================
// P1-08: calcSurtax — 부가세 합산 (property-tax-surtax.ts 로 분리)
// ============================================================

export { calcSurtax }; // property-tax-surtax.ts 에서 import — 하위 호환 re-export

// ============================================================
// P1-09: calculatePropertyTax — 메인 엔트리
// ============================================================

/**
 * 재산세 종합 계산 (Layer 2 Pure Engine)
 *
 * 서브엔진(과세대상 판정·토지분류·주택범위)은 Phase P2~P5에서 구현됩니다.
 * 현재는 objectType을 직접 입력받아 계산합니다.
 *
 * ─── 종부세 연동 ───
 * 반환값의 taxBase, determinedTax를 종부세 엔진에 전달합니다.
 *
 * @param input  재산세 계산 입력
 * @returns PropertyTaxResult (taxBase, determinedTax 포함)
 */
export function calculatePropertyTax(
  input: PropertyTaxInput,
  rates?: TaxRatesMap,
): PropertyTaxResult {
  // §111의2④ — 특례세율과 전세사기피해주택 경감이 겹치면 두 후보를 끝까지 계산해 하나만 고른다.
  return chooseOneHouseSpecialOrReduction(
    input,
    (candidate, standardRateOnly) => computePropertyTax(candidate, rates, standardRateOnly),
    // 직전 연도 세액 재계산(시행령 §118 3호) — 직전 공시가격 기준
    (priorYear, priorPrice) => {
      const { taxBase } = calcTaxBase(priorPrice, "housing", rates, { isOneHousehold: true, taxYear: priorYear });
      return {
        standardBaseTax: calcHousingTax(taxBase, priorPrice, false).tax,
        specialBaseTax: calcHousingTax(taxBase, priorPrice, isOneHouseSpecialRateYear(priorYear)).tax,
        urbanTax: applyRate(taxBase, PROPERTY_CONST.URBAN_AREA_TAX_RATE),
      };
    },
  );
}

/** 후보 1건 계산. `standardRateOnly` = 1세대 1주택이어도 특례세율 대신 표준세율(공정시장가액비율 특례는 유지). */
function computePropertyTax(
  input: PropertyTaxInput,
  rates: TaxRatesMap | undefined,
  standardRateOnly = false,
): PropertyTaxResult {
  const warnings: string[] = [];
  const legalBasis: string[] = [PROPERTY.TAX_BASE, PROPERTY.TAX_BASE_DATE];
  // 미입력 시 과세기준일 6월 1일(지방세법 §114) — 현재 연도 기준.
  //   taxYear는 연도만 사용하므로 FMR 등 계산은 불변, 표시·기준일만 정확화.
  //   올해 6.1.은 UTC 연도 기준 단일 소스(`resolvePropertyTaxBaseDate`) — 서버 시간대에 따라 연말·연초에 다른 해가 나오지 않게 한다.
  const targetDate =
    input.targetDate ?? format(resolvePropertyTaxBaseDate(), "yyyy-MM-dd");
  const taxYear = parseInt(targetDate.slice(0, 4), 10);

  // ── Step 0: 납세의무자 판정 (지방세법 §107) — taxpayerInfo 입력 시에만 (미입력 시 계산 100% 불변) ──
  const taxpayerResult = resolveTaxpayer(input);
  const coShares = input.taxpayerInfo?.coOwnershipShares;

  // ── Step 1: 과세표준 계산 (DB rates 전달 → 공정시장가액비율 DB 우선,
  //            2026 1세대1주택은 시행령 §109①2호 단서 구간별 비율 우선) ──
  const { taxBase, fairMarketRatio, legalBasis: taxBaseLegal } =
    calcTaxBase(input.publishedPrice, input.objectType, rates, {
      isOneHousehold: input.isOneHousehold,
      taxYear,
    });
  legalBasis.push(taxBaseLegal);

  // ── Step 1.5: 주택 과세표준상한제 (지방세법 §110③) — housing 전용 ──
  //   세율 과표·도시지역분·결과 taxBase·종부세 export 모두 effectiveTaxBase(상한 적용 후)로 일관.
  //   단, 9억 특례 판정용 publishedPrice는 원본 유지(calcHousingTax 2번째 인자).
  let effectiveTaxBase = taxBase;
  let taxBaseCap: ReturnType<typeof applyHousingTaxBaseCap> | undefined;
  if (input.objectType === "housing") {
    taxBaseCap = applyHousingTaxBaseCap(
      taxBase,
      fairMarketRatio,
      input.priorYearPublishedPrice,
    );
    effectiveTaxBase = taxBaseCap.cappedTaxBase;
    if (taxBaseCap.taxBaseCapApplied) legalBasis.push(PROPERTY.TAX_BASE_CAP);
  }

  // ── Step 2: 세율 적용 ──
  let calculatedTax: number;
  let appliedRate: number;
  let oneHouseSpecialApplied = false;

  switch (input.objectType) {
    case "housing": {
      // §111의2 특례세율은 납세의무 성립연도가 유효기간(2021~2029) 안일 때만 — 밖이면 표준세율(부칙 제2조)
      const oneHouseInYear =
        !standardRateOnly && (input.isOneHousehold ?? false) && isOneHouseSpecialRateYear(taxYear);
      if (input.isOneHousehold) {
        const lapsed = oneHouseSpecialLapsedWarning(taxYear, input.publishedPrice);
        if (lapsed) warnings.push(lapsed);
        const fmrNotice = oneHouseFmrNotice(taxYear);
        if (fmrNotice) warnings.push(fmrNotice);
      }
      const housingResult = calcHousingTax(effectiveTaxBase, input.publishedPrice, oneHouseInYear);
      calculatedTax = housingResult.tax;
      appliedRate = housingResult.appliedRate;
      oneHouseSpecialApplied = housingResult.oneHouseSpecialApplied;
      legalBasis.push(housingResult.legalBasis);
      break;
    }

    case "building": {
      if (!input.buildingType) {
        warnings.push(
          "건축물 유형이 입력되지 않아 일반 세율(0.25%)을 적용합니다.",
        );
      }
      const buildingResult = calcBuildingTax(taxBase, input.buildingType);
      calculatedTax = buildingResult.tax;
      appliedRate = buildingResult.appliedRate;
      legalBasis.push(buildingResult.legalBasis);
      break;
    }

    case "land": {
      // ── P3·P4 연결: 별도합산(§106①2호)·종합합산(§106①1호) — 분류별 합산 과세(PSA-E4: 이관분 세액 포함) ──
      if (input.landTaxType === "separate_aggregate" || input.landTaxType === "comprehensive_aggregate") {
        return calculateLandSplitPropertyTax({
          input, targetDate, taxYear, fairMarketRatio, legalBasis, warnings,
          taxpayerResult, coShares,
        });
      }

      // ── P5 연결: 분리과세대상 (지방세법 §106①3호) — `property-tax-separated.ts`로 분리(800줄 정책) ──
      if (input.landTaxType === "separated") {
        return calculateSeparatedPropertyTax({
          input, targetDate, taxYear, fairMarketRatio, legalBasis, warnings,
          taxpayerResult, coShares,
        });
      }

      throw new TaxCalculationError(
        TaxErrorCode.INVALID_INPUT,
        "토지 재산세 계산 시 landTaxType을 지정해야 합니다: " +
        "'comprehensive_aggregate'(종합합산) | 'separate_aggregate'(별도합산) | 'separated'(분리과세)",
      );
    }

    case "vessel": {
      // 선박: 고급선박(§13⑤5호) 5% / 일반선박 0.3% (지방세법 §111①4호 — 역사 세율표)
      const rs = getCurrentPropertyRateSet();
      const isLuxury = input.vesselType === "luxury";
      const vesselRate = isLuxury ? rs.vesselLuxury : rs.vesselAircraft;
      calculatedTax = applyRate(taxBase, vesselRate);
      appliedRate = vesselRate;
      legalBasis.push(isLuxury ? PROPERTY.VESSEL_LUXURY_RATE : PROPERTY.VESSEL_GENERAL_RATE);
      break;
    }
    case "aircraft": {
      // 항공기: 시가표준액 × 0.3% (지방세법 §111①5호 — 역사 세율표)
      const aircraftRate = getCurrentPropertyRateSet().vesselAircraft;
      calculatedTax = applyRate(taxBase, aircraftRate);
      appliedRate = aircraftRate;
      legalBasis.push(PROPERTY.AIRCRAFT_RATE);
      break;
    }

    default: {
      throw new TaxCalculationError(
        TaxErrorCode.INVALID_INPUT,
        `지원하지 않는 물건 유형입니다: ${input.objectType}`,
      );
    }
  }

  // ── Step 3: 세부담상한 ──
  //   주택(2024~2028): 부칙 제15조 경과조치(종전 §122 105/110/130%) — 직전본세 입력 시에만.
  //     종부세 내부 calculatePropertyTax 호출(직전본세 미전달)은 미적용 → 종부세 회귀 0 (설계 C2).
  //   비주택·주택(2023↓·2029↑): 기존 applyTaxCap(주택 §122 단서 pass-through·비주택 150%).
  //   비주택 도시지역분(건축물): 본세와 각각 150%(§122 괄호 「각각의 세액」·시행령 §118) — property-tax-urban-cap.ts.
  const calculatedTaxBeforeCap = calculatedTax;
  let determinedTax: number;
  let taxCapRateResult: number;
  let capEcho: ReturnType<typeof buildCapEcho> = {};
  let housingTransitionalCap: PropertyTaxResult["housingTransitionalCap"];
  let nonHousingUrbanCap: PropertyTaxResult["nonHousingUrbanCap"];
  // [v2 §118 본문] 도시지역분 세부담상한 적용 후 값 — calcSurtax 주입용 (미적용 시 undefined → 산출 그대로)
  let overrideUrbanTax: number | undefined;

  if (
    input.objectType === "housing" &&
    taxYear >= PROPERTY_CONST.HOUSING_TAX_CAP_ABOLISHED_YEAR
  ) {
    // 본세(v1) + 도시지역분(v2 §118 본문) 세부담상한 경과조치 통합 — property-tax-housing-cap.ts.
    //   게이트(직전세액 입력 시에만)로 종부세 내부 호출(미전달)은 미적용 → 회귀 0.
    const step3 = computeHousingTransitionalStep3(
      input,
      calculatedTax,
      effectiveTaxBase,
      taxYear,
    );
    determinedTax = step3.determinedTax;
    taxCapRateResult = step3.taxCapRate;
    housingTransitionalCap = step3.housingTransitionalCap;
    overrideUrbanTax = step3.overrideUrbanTax;
    warnings.push(...step3.warnings);
    legalBasis.push(...step3.legalBasis);
    if (step3.taxCapBasisTax != null) {
      // 기존 결과뷰 세부담상한 블록 재사용(직전 부과세액·상한율 표시) — §118 단서 direct
      capEcho = { taxCapMode: "direct", taxCapBasisTax: step3.taxCapBasisTax };
    }
  } else {
    const basisMain = resolveBasisTax(input, taxYear - 1);
    const capResult = applyTaxCap(calculatedTax, input.objectType, basisMain);
    determinedTax = capResult.determinedTax;
    taxCapRateResult = capResult.taxCapRate;
    warnings.push(...capResult.warnings);
    legalBasis.push(capResult.legalBasis);
    capEcho = buildCapEcho(input, basisMain, taxYear - 1);
    const urbanCap = resolveNonHousingUrbanCap({
      input, taxYear, urbanTaxBase: effectiveTaxBase, recomputeAvailable: true, transferredFromSeparate: false,
    });
    overrideUrbanTax = urbanCap.overrideUrbanTax;
    nonHousingUrbanCap = urbanCap.echo;
    warnings.push(...urbanCap.warnings);
    legalBasis.push(...urbanCap.legalBasis);
  }

  // 주택 건물분 소방분 과세표준 = 건물분가액 × FMR (§146④ 단서).
  //   fairMarketRatio는 calcTaxBase(Step 1) 반환값 — §110③ 상한과 무관(ratio 자체 불변).
  const housingFireServiceTaxBase =
    input.objectType === "housing" && input.housingBuildingValue != null
      ? applyRate(input.housingBuildingValue, fairMarketRatio)
      : undefined;

  // ── Step 4: 부가세 합산 (도시지역분은 상한 적용 후 effectiveTaxBase 기준) ──
  //   도시지역분은 §112① 「토지등」만 — 선박·항공기 제외(고지)
  const urbanScope = resolveUrbanAreaTaxScope(input, taxYear);
  warnings.push(...urbanScope.warnings);
  let surtaxResult = calcSurtax(
    determinedTax,
    effectiveTaxBase,
    input.publishedPrice,
    input.objectType,
    urbanScope.applies,
    input.fireHazardClass, // 화재위험 중과 (building 외에는 calcSurtax 내부 게이트로 무영향)
    housingFireServiceTaxBase, // 주택 건물분 소방분 과세표준 (§146④ 단서)
    overrideUrbanTax, // 도시지역분 세부담상한 적용 후 값 (주택 부칙 §15 v2 · 비주택 §122 각각 상한) — 미적용 시 undefined
  );

  // ── Step 4.5: 전세사기피해주택 재산세 경감 (지방세특례제한법 §36의4②) — 세부담상한 뒤 · 부가세 재산정 ──
  //   경감 후 본세를 calcSurtax에 다시 넘기면 지방교육세가 감면 후 본세 기준이 된다(지방세법 §151①6호).
  //   토글 OFF·비주택이면 아무 것도 바꾸지 않아 기존 계산 100% 불변.
  const jeonseFraud = applyJeonseFraudPropertyReduction({
    objectType: input.objectType,
    taxYear,
    isVictimHouse: input.isJeonseFraudVictimHouse,
    exclusiveArea: input.jeonseFraudExclusiveArea,
    firstLiabilityYear: input.jeonseFraudFirstLiabilityYear,
    determinedTax,
    urbanAreaTax: surtaxResult.surtax.urbanAreaTax,
    urbanApplies: urbanScope.applies,
  });
  warnings.push(...jeonseFraud.warnings);
  legalBasis.push(...jeonseFraud.legalBasis);
  if (jeonseFraud.applied) {
    determinedTax = jeonseFraud.determinedTax;
    surtaxResult = calcSurtax(
      determinedTax,
      effectiveTaxBase,
      input.publishedPrice,
      input.objectType,
      urbanScope.applies,
      input.fireHazardClass,
      housingFireServiceTaxBase,
      urbanScope.applies ? jeonseFraud.urbanAreaTax : overrideUrbanTax,
    );
  }
  legalBasis.push(...surtaxResult.legalBasis);

  // ── Step 5: 분납 안내 ──
  //   비주택 분할납부(§118) 기준 세액 = 본세(상한 적용 후) + 도시지역분(§112①·운영예규 법118-1) · 과세연도별 기준(시행령 §116①).
  //   도시지역분은 §122 상한 적용 후 값(주택 경과조치·비주택 각각 상한 모두 overrideUrbanTax → surtax.urbanAreaTax)
  const installment = calcInstallment(determinedTax, input.objectType, {
    totalSurtax: surtaxResult.totalSurtax,
    urbanAreaTax: surtaxResult.surtax.urbanAreaTax,
    regionalResourceTax: surtaxResult.surtax.regionalResourceTax,
    taxYear,
  });
  warnings.push(...installmentWarnings(installment));

  // ── Step 6: 최종 합산 ──
  const totalPayable = determinedTax + surtaxResult.totalSurtax;

  return {
    publishedPrice: input.publishedPrice,
    fairMarketRatio,
    ...((input.objectType === "vessel" || input.objectType === "aircraft") && { fairMarketRatioNotApplied: true as const }),
    taxBase: effectiveTaxBase,
    ...(taxBaseCap && {
      taxBaseBeforeCap: taxBaseCap.taxBaseBeforeCap,
      taxBaseCapApplied: taxBaseCap.taxBaseCapApplied,
      taxBaseCapLimit: taxBaseCap.taxBaseCapLimit,
      priorYearTaxBaseEquivalent: taxBaseCap.priorYearTaxBaseEquivalent,
      taxBaseCapRate: taxBaseCap.taxBaseCapRate,
    }),
    appliedRate,
    calculatedTax,
    calculatedTaxBeforeCap,
    taxCapRate: taxCapRateResult,
    determinedTax,
    surtax: surtaxResult.surtax,
    totalSurtax: surtaxResult.totalSurtax,
    totalPayable,
    installment,
    oneHouseSpecialApplied,
    ...(jeonseFraud.echo && { jeonseFraudReduction: jeonseFraud.echo }),
    legalBasis: [...new Set(legalBasis)],
    warnings,
    targetDate,
    ...capEcho,
    ...(housingTransitionalCap && { housingTransitionalCap }),
    ...(nonHousingUrbanCap && { nonHousingUrbanCap }),
    ...selectTaxpayerOutcome(taxpayerResult, input, coShares, determinedTax, totalPayable),
  };
}
