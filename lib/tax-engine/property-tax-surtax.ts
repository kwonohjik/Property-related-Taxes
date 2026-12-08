/**
 * 재산세 부가세 합산 (Pure Engine 헬퍼)
 *
 * property-tax.ts 에서 분리 (800줄 정책). 지방세법 §151(지방교육세)·§112(도시지역분)·
 * §146③1호(소방분 지역자원시설세 6구간 초과누진).
 */

import { applyRate } from "./tax-utils";
import { PROPERTY, PROPERTY_CONST } from "./legal-codes";
import { PROPERTY_INSTALLMENT_SPLIT_ERAS } from "./legal-codes";
import type { PropertyInstallmentSplitEra } from "./legal-codes";
import type {
  PropertyTaxInput,
  PropertySurtaxDetail,
  FireHazardClass,
  InstallmentInfo,
} from "./types/property.types";

/**
 * 화재위험 등급 → 소방분 중과 배율 (지방세법 §146③2호·2의2호, 시행령 §138).
 * 단일 진실 — UI·결과뷰는 이 헬퍼/배율을 import (dual-truth 차단).
 */
export function resolveFireHazardMultiplier(fireHazardClass?: FireHazardClass): number {
  switch (fireHazardClass) {
    case "large_fire_hazard":
      return PROPERTY_CONST.LARGE_FIRE_HAZARD_MULTIPLIER; // 3
    case "fire_hazard":
      return PROPERTY_CONST.FIRE_HAZARD_MULTIPLIER; // 2
    default:
      return 1; // none / undefined
  }
}

/** 소방분 지역자원시설세 초과누진 구간 */
interface ResourceTaxBracket {
  /** 구간 상한 (원). undefined = 최고 구간 */
  upTo?: number;
  /** 직전 구간까지의 누계세액 (법정 표 기재값) */
  base: number;
  /** 구간 초과금액에 적용하는 세율 분자 (10,000분의 N) */
  perTenThousand: number;
}

/**
 * 소방분 지역자원시설세 6구간 초과누진 (건축물 시가표준액 기준, 지방세법 §146③1호)
 *
 * 600만원 이하 4/10,000부터 6,400만원 초과 12/10,000까지.
 * base = 직전 구간 상한까지의 법정 누계세액 (예: 1,300만 초과 구간 5,900원).
 */
const REGIONAL_RESOURCE_BRACKETS: ResourceTaxBracket[] = [
  { upTo: 6_000_000,  base: 0,      perTenThousand: 4 },
  { upTo: 13_000_000, base: 2_400,  perTenThousand: 5 },
  { upTo: 26_000_000, base: 5_900,  perTenThousand: 6 },
  { upTo: 39_000_000, base: 13_700, perTenThousand: 8 },
  { upTo: 64_000_000, base: 24_100, perTenThousand: 10 },
  {                   base: 49_100, perTenThousand: 12 },
];

function calcRegionalResourceTax(standardPrice: number): number {
  let lowerBound = 0;
  for (const bracket of REGIONAL_RESOURCE_BRACKETS) {
    if (bracket.upTo === undefined || standardPrice <= bracket.upTo) {
      // "초과금액의 10,000분의 N" — 분수 정수 연산 (applyRate의 소수 곱은 1원 오차 발생)
      const excess = standardPrice - lowerBound;
      return bracket.base + Math.floor((excess * bracket.perTenThousand) / 10_000);
    }
    lowerBound = bracket.upTo;
  }
  /* istanbul ignore next — 마지막 구간 upTo가 undefined이므로 도달 불가 */
  return 0;
}

/**
 * 부가세 합산 계산 (지방세법 §151, §112, §146)
 *
 * @param determinedTax  확정 재산세 (세부담상한 적용 후)
 * @param taxBase        과세표준 (도시지역분 계산 기준)
 * @param publishedPrice 공시가격 (지역자원시설세 계산 기준 — 건축물)
 * @param objectType     물건 유형
 * @param isUrbanArea    도시지역 여부 (도시지역분 과세)
 * @param fireHazardClass 화재위험 등급 (building 전용 — 소방분 ×2/×3 중과, §146③2호·2의2호)
 * @param housingFireServiceTaxBase 주택 건물분 소방분 과세표준 (housing 전용 — 건물분 × FMR, §146④ 단서)
 * @param overrideUrbanTax 도시지역분 세부담상한 적용 후 값 (주택 부칙 §15 v2 · 비주택 §122 각각 상한). 전달 시 taxBase×0.14% 대신 사용
 * @returns { surtax, totalSurtax, legalBasis }
 */
export function calcSurtax(
  determinedTax: number,
  taxBase: number,
  publishedPrice: number,
  objectType: PropertyTaxInput["objectType"],
  isUrbanArea: boolean,
  fireHazardClass?: FireHazardClass,
  housingFireServiceTaxBase?: number,
  overrideUrbanTax?: number,
): {
  surtax: PropertySurtaxDetail;
  totalSurtax: number;
  legalBasis: string[];
} {
  // 지방교육세 = 재산세 × 20%
  const localEducationTax = applyRate(
    determinedTax,
    PROPERTY_CONST.LOCAL_EDUCATION_TAX_RATE,
  );

  // 도시지역분 = 과세표준 × 0.14% (도시지역 한정).
  //   세부담상한 적용 후 값(주택 부칙 §15 v2 · 비주택 §122 각각 상한)을 overrideUrbanTax로 주입받으면 그 값 사용.
  const urbanAreaTax = !isUrbanArea
    ? 0
    : overrideUrbanTax ?? applyRate(taxBase, PROPERTY_CONST.URBAN_AREA_TAX_RATE);

  // 지역자원시설세 — 건축물·선박(§146③1호 시가표준액)·주택(§146④ 단서 건물분) 분기
  //   §146④: 제3항 대상은 §104 2·3·5호 = 건축물·선박. 항공기는 비대상(0).
  const baseFireTax =
    objectType === "building" || objectType === "vessel"
      ? Math.max(0, calcRegionalResourceTax(publishedPrice))               // §146③1호: 건축물·선박 시가표준액 직접
      : objectType === "housing" && housingFireServiceTaxBase != null
        ? Math.max(0, calcRegionalResourceTax(housingFireServiceTaxBase))  // §146④ 단서: 주택 건물분 × FMR
        : 0;
  const fireHazardMultiplier =
    objectType === "building" ? resolveFireHazardMultiplier(fireHazardClass) : 1; // 화재위험 중과는 건축물만(§146③2호·2의2호) — 선박·주택 ×1
  const regionalResourceTax = baseFireTax * fireHazardMultiplier; // 정수 곱 — floor 불요

  const surtax: PropertySurtaxDetail = {
    localEducationTax,
    urbanAreaTax,
    regionalResourceTax,
    // building + 중과(×2/×3) 시에만 echo 노출 (none·비건축물은 undefined → 결과 카드 게이트)
    ...(objectType === "building" && fireHazardMultiplier > 1 && {
      regionalResourceTaxBeforeSurcharge: baseFireTax,
      fireHazardMultiplier,
    }),
    // 주택 소방분 산출 시 과세표준 echo (§146④ 단서)
    ...(objectType === "housing" && housingFireServiceTaxBase != null && {
      housingFireServiceTaxBase,
    }),
  };

  const totalSurtax = localEducationTax + urbanAreaTax + regionalResourceTax;

  const legalBasis: string[] = [PROPERTY.LOCAL_EDUCATION_TAX];
  if (isUrbanArea) legalBasis.push(PROPERTY.URBAN_AREA_TAX);
  if (objectType === "building" || objectType === "vessel")
    legalBasis.push(PROPERTY.REGIONAL_RESOURCE_TAX); // §146③1호 — 건축물·선박
  if (objectType === "building" && fireHazardMultiplier > 1)
    legalBasis.push(PROPERTY.FIRE_HAZARD_SURCHARGE);
  // 주택 소방분 산출 시 근거 push (§146④ 단서 — building의 §146과 구분)
  if (objectType === "housing" && housingFireServiceTaxBase != null)
    legalBasis.push(PROPERTY.REGIONAL_RESOURCE_TAX_HOUSING);

  return { surtax, totalSurtax, legalBasis };
}

// ============================================================
// 분납 계산 (주택 지방세법 §115①3호 · 비주택 §118·시행령 §116①) — property-tax.ts 에서 분리 (800줄 정책)
// ============================================================

/** 과세연도에 맞는 §118 분할납부 기준 구간 — 2011년 전은 근거 미확보라 undefined (조용한 현행 적용 금지) */
export function resolveInstallmentSplitEra(taxYear: number): PropertyInstallmentSplitEra | undefined {
  let found: PropertyInstallmentSplitEra | undefined;
  for (const era of PROPERTY_INSTALLMENT_SPLIT_ERAS) {
    if (taxYear >= era.fromYear) found = era;
  }
  return found;
}

/** 2011년 전 과세연도 — §118 분할납부 기준 근거 미확보 경고 (`splitEraUnverified` echo가 있을 때 호출처가 warnings에 싣는다) */
export const INSTALLMENT_ERA_UNVERIFIED_WARNING =
  "과세연도 기준 확인 필요: 2011년 전 과세연도의 재산세 분할납부(지방세법 §118) 기준은 확인하지 못해 분할납부 안내·금액을 싣지 않았습니다.";

export function installmentWarnings(installment: InstallmentInfo): string[] {
  return installment.splitEraUnverified ? [INSTALLMENT_ERA_UNVERIFIED_WARNING] : [];
}

export interface InstallmentContext {
  /** 도시지역분·지방교육세·지역자원시설세 합계 — 주택 7·9월 각 기분 실납부액(총 납부세액 ÷ 2) 산정용 */
  totalSurtax: number;
  /**
   * 분할납부 기준 세액(재산세액)에 포함하는 §112 도시지역분 — 세부담상한(§122)을 적용한 뒤의 값.
   * 주택은 경과조치(부칙 §15), 비주택(건축물·토지)은 본세와 각각 150%(§122 괄호 「각각의 세액」·시행령 §118 —
   * `property-tax-urban-cap.ts`). 직전 도시지역분 상당액이 없어 상한을 계산하지 못한 경우는 산출 그대로다.
   */
  urbanAreaTax: number;
  /** 주택 소방분 지역자원시설세(§146④ 단서) 산출액 — 주택 §147② 준용 안내 판정용(미전달·0 = 소방분 없음) */
  regionalResourceTax?: number;
  /** 과세연도(재산세 납세의무 성립일 6.1. 기준) — §118·시행령 §116① 연혁 구간 선택 */
  taxYear: number;
}

export function calcInstallment(
  determinedTax: number,
  objectType: PropertyTaxInput["objectType"],
  { totalSurtax, urbanAreaTax, regionalResourceTax, taxYear }: InstallmentContext,
): InstallmentInfo {
  const era = resolveInstallmentSplitEra(taxYear);

  if (objectType === "housing") {
    // 주택 20만원 초과(지방세법 §115①3호) 시 7·9월 1/2씩 분할 고지 — 도시지역분(§112)·지역자원시설세(§147)·
    // 지방교육세(§152)도 동일 납기로 함께 분할 고지된다 → 각 기분 실납부액 = 총 납부세액 ÷ 2.
    const installmentBase = determinedTax + totalSurtax;
    if (determinedTax <= PROPERTY_CONST.INSTALLMENT_THRESHOLD) {
      return { eligible: false, firstPayment: installmentBase, secondPayment: 0, basis: "housing" };
    }
    // 균등 분납: 홀수 원은 1차에 포함
    const secondPayment = Math.floor(installmentBase / 2);
    const firstPayment = installmentBase - secondPayment;
    // §118은 과세대상을 한정하지 않는다 — 각 기분 재산세액(본세 + 도시지역분, §112①)이 기준액을 넘으면 분할납부 안내만(금액 계산 없음 —
    // 판정 단위(기분별·연세액) 근거 미확보). 7·9월 1/2 금액은 그대로.
    const perInstallmentTax = determinedTax + urbanAreaTax;
    const perInstallmentFirst = perInstallmentTax - Math.floor(perInstallmentTax / 2);
    return {
      eligible: true,
      firstPayment,
      secondPayment,
      basis: "housing",
      ...(era
        ? perInstallmentFirst > era.threshold
          ? {
              housingSplitNotice: true as const,
              splitThreshold: era.threshold,
              splitPeriodText: era.periodText,
              // 주택 건물분 소방분(§146④ 단서)이 있고 2022년분부터면 §147② 준용 안내
              ...((regionalResourceTax ?? 0) > 0 &&
                taxYear >= PROPERTY_CONST.INSTALLMENT_FIRE_SERVICE_FROM_YEAR && { fireServiceSplitNotice: true as const }),
            }
          : // 각 기분 재산세액이 기준액 이하 — 같은 시·군·구 합산 안내용 echo(운영예규 법118-1 1.①). splitBase = 연 재산세액
            // (본세 + 도시지역분): 판정 단위(기분별·연세액)가 미확인이라 연세액이 기준액을 넘는 구간을 화면이 따로 밝힌다.
            { splitBase: perInstallmentTax, splitThreshold: era.threshold, splitPeriodText: era.periodText }
        : { splitEraUnverified: true as const }),
    };
  }

  // 비주택(토지·건축물 등) §118 분할납부 — 기준 세액은 재산세액 = 본세 + §112 도시지역분(§112① 「합산하여 산출한 세액을 재산세액으로 부과」,
  // 운영예규 법118-1 1.①). 지방교육세·지역자원시설세는 병기 고지되는 별도 세목이라 기준 세액에 넣지 않는다.
  const splitBase = determinedTax + urbanAreaTax;
  if (!era) {
    return { eligible: false, firstPayment: splitBase, secondPayment: 0, basis: "non_housing", splitEraUnverified: true };
  }
  // 법문 「납부세액이 N원을 초과하는 경우」 — 정확히 N원은 비대상
  if (splitBase <= era.threshold) {
    // 이 물건만으로는 비대상 — 같은 시·군·구 안의 다른 재산세 물건과 합산하면 대상이 될 수 있어(운영예규 법118-1 1.①) 안내용 echo만.
    // splitAmountRule·splitUpper는 싣지 않는다(화면의 분할 금액 분기 게이트).
    return {
      eligible: false,
      firstPayment: splitBase,
      secondPayment: 0,
      basis: "non_housing",
      splitBase,
      splitThreshold: era.threshold,
      splitPeriodText: era.periodText,
    };
  }
  // 분할납부세액 (지방세법 시행령 §116①):
  //   1호 납부할 세액이 구간 경계 이하 → 기준액을 초과하는 금액
  //   2호 구간 경계 초과 → 그 세액의 100분의 50 이하의 금액(최대 금액 — 원 미만 버림, 나머지는 납기 내 납부)
  const secondPayment =
    splitBase <= era.splitUpper ? splitBase - era.threshold : Math.floor(splitBase / 2);
  return {
    eligible: true,
    firstPayment: splitBase - secondPayment,
    secondPayment,
    basis: "non_housing",
    splitAmountRule: "decree_116_1_incl_urban",
    splitBase,
    splitUrbanAreaTax: urbanAreaTax,
    splitThreshold: era.threshold,
    splitUpper: era.splitUpper,
    splitPeriodText: era.periodText,
    // 소방분 지역자원시설세는 2022.1.1.~ 「재산세를 분할납부하는 경우에만」 §118 준용(§147②) — 건축물·선박분(주택 건물분은 위 주택 분기)
    ...((objectType === "building" || objectType === "vessel") &&
      taxYear >= PROPERTY_CONST.INSTALLMENT_FIRE_SERVICE_FROM_YEAR && { fireServiceSplitNotice: true as const }),
  };
}
