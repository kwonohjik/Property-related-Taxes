/**
 * 취득세 세율 결정 모듈
 *
 * 지방세법 §11 — 취득세 기본세율
 * - 주택 유상취득: 6억 이하 1%, 6억~9억 선형보간, 9억 초과 3%
 * - 농지 유상취득: 3%
 * - 토지·건물: 4%
 * - 상속: 주택 2.8%, 농지 2.3%
 * - 증여: 3.5%
 * - 원시취득: 2.8%
 * + 농어촌특별세 + 지방교육세 계산
 *
 * calcTaxWithAdditional은 calcRuralSpecialTax·calcLocalEducationTax를 직접 호출한다
 * (농특세·지방교육세 산식은 이 파일 내 정의).
 */

import type { NatHousingScope } from "./acquisition-nat-housing-scope";
import { ACQUISITION, ACQUISITION_CONST } from "./legal-codes";
import { applyRate } from "./tax-utils";
import { round2 } from "./area-utils";
import { isPre16855MidBracket } from "./acquisition-housing-rate-era";
import { isHousingShareBasisInForce } from "./acquisition-housing-rate-era";
import { isEducationTaxObject, isLocalTaxCar, nonRealtyStandardRate } from "./acquisition-non-realty-rate";
import type {
  TaxRateDecision,
  PropertyObjectType,
  AcquisitionCause,
} from "./types/acquisition.types";

// ============================================================
// 주택 선형보간 세율 (지방세법 §11①8호 나목)
// ============================================================

/**
 * 주택 6억 초과 9억 이하 선형보간 세율
 * 공식: 취득세율 = (취득가액 × 2 / 300,000,000 - 3) / 100
 *
 * BigInt로 정밀 계산 (소수점 5자리 유지)
 */
export function linearInterpolationRate(acquisitionValue: number): number {
  if (acquisitionValue <= ACQUISITION_CONST.HOUSING_BRACKET_LOW) return 0.01;
  if (acquisitionValue >= ACQUISITION_CONST.HOUSING_BRACKET_HIGH) return 0.03;

  // (value × 2 - 3 × 300,000,000) / (100 × 300,000,000)
  const numerator = BigInt(acquisitionValue) * BigInt(2) - BigInt(900_000_000);
  const denominator = BigInt(30_000_000_000);

  // [R3-10] §11①8나: "소수점이하 다섯째자리에서 반올림하여 소수점 넷째자리까지 계산".
  //   → 4자리 확정세율. numerator × 10000 / denominator (반올림).
  const scaled = (numerator * BigInt(10_000) + denominator / BigInt(2)) / denominator;
  return Number(scaled) / 10_000;
}

/**
 * §11①8호 후단 — 지분으로 취득한 주택의 세율 판정용 「전체 주택의 취득당시가액」
 *
 * 법문: 취득 지분의 취득당시가액 × 전체 주택의 시가표준액 ÷ 취득 지분의 시가표준액.
 * 취득 지분의 시가표준액을 전체 시가표준액 × 지분율로 보아(지분 비례) 취득 지분의 취득당시가액 ÷ 지분율로 구한다
 * — 사용자 결정 2026-11-28(교재 대조 T6). 세율 판정에만 쓰고 과세표준은 지분 가액 그대로다(§11②).
 * 부담부증여는 채무액 부분(유상분)의 구간이 이 값이다 — 조심 2022지1413·2023지4991(지분 수증).
 *
 * @returns 지분 취득(0 < share < 1)인 주택 유상거래·부담부증여면 전체가액, 아니면 undefined
 */
export function housingShareRateBasis(input: {
  propertyType: PropertyObjectType;
  acquisitionCause: AcquisitionCause;
  taxBase: number;
  acquisitionOwnershipShare?: number;
  /** §20 취득일 — 후단은 2015.7.24. 이후 취득분부터(법률 제13427호 부칙 제2조). 없으면 현행 */
  acquisitionDate?: string;
}): number | undefined {
  const share = input.acquisitionOwnershipShare;
  if (input.propertyType !== "housing") return undefined;
  if (!isHousingShareBasisInForce(input.acquisitionDate)) return undefined;
  if (!["purchase", "exchange", "auction", "in_kind_investment", "burdened_gift"].includes(input.acquisitionCause)) return undefined;
  if (share === undefined || !(share > 0 && share < 1)) return undefined;
  return Math.floor(input.taxBase / share);
}

/** `housingShareRateBasis` 적용 안내 — 지분 비례 가정과 법문 계산식을 함께 알린다 */
export function housingShareRateBasisWarning(basis: number, share: number, acquisitionCause?: AcquisitionCause): string {
  const burdened = acquisitionCause === "burdened_gift"
    ? " 부담부증여는 이 값으로 채무액 부분(유상분)의 세율 구간을 정합니다(조세심판원 조심 2022지1413)."
    : "";
  return `지분 취득 주택 — 세율은 전체 주택의 취득당시가액 ${basis.toLocaleString("ko-KR")}원(지분 가액을 지분율 ${share}로 나눈 값)으로 판정하고 과세표준은 지분 가액입니다. 취득 지분의 시가표준액이 지분율에 비례하지 않으면 「취득 지분 가액에 전체 시가표준액을 곱하고 취득 지분 시가표준액으로 나눈 값」으로 다시 확인하세요 (지방세법 §11①8호 후단).${burdened}`;
}

/**
 * 선형보간 세율 구간에서의 취득세액
 *
 * [R3-10] §11①8나는 세율을 4자리로 확정(다섯째자리 반올림)한 뒤 과세표준에 곱한다.
 *   취득세 = floor(과세표준 × round4(세율)). 무한정밀 세율로 곱하면 4자리 확정세율과
 *   최대 ~45,000원 어긋난다(반올림 방향에 따라 과대·과소). rateScaled(=round4×10000)로
 *   정수 계산해 부동소수 오차 없이 원 미만 절사.
 */
export function calcLinearInterpolationTax(
  acquisitionValue: number,
  /** 세율 판정 기준 가액 — 지분 취득 주택의 전체가액(§11①8호 후단). 없으면 acquisitionValue */
  rateBasisValue: number = acquisitionValue
): number {
  if (rateBasisValue <= ACQUISITION_CONST.HOUSING_BRACKET_LOW) {
    return Math.floor(acquisitionValue * 0.01);
  }
  if (rateBasisValue >= ACQUISITION_CONST.HOUSING_BRACKET_HIGH) {
    return Math.floor(acquisitionValue * 0.03);
  }
  const basis = BigInt(rateBasisValue);
  // round4 세율 × 10000 (다섯째자리 반올림)
  const rateScaled = (basis * 2n - 900_000_000n) * 10_000n + 30_000_000_000n / 2n;
  const rate4 = rateScaled / 30_000_000_000n;
  const tax = (BigInt(acquisitionValue) * rate4) / 10_000n; // floor(과세표준 × round4세율)
  return Number(tax);
}

// ============================================================
// 기본세율 결정 (지방세법 §11)
// ============================================================

/**
 * §11①2호 단서 「대통령령으로 정하는 비영리사업자」(시행령 §22) 해당 여부.
 * 취득자가 비영리법인이고 사용자가 시행령 §22 해당을 선택한 경우만 — 다른 취득자의 남은 선택은 무시한다.
 */
export function isNonprofitBusinessOperatorInput(input: {
  acquiredBy?: string;
  isNonprofitBusinessOperator?: boolean;
}): boolean {
  return input.acquiredBy === "nonprofit" && input.isNonprofitBusinessOperator === true;
}

/**
 * 물건종류 × 취득원인 조합으로 기본세율 결정
 *
 * @returns 기본세율 (소수, 예: 0.03 = 3%)
 */
export function getBasicRate(
  propertyType: PropertyObjectType,
  acquisitionCause: AcquisitionCause,
  acquisitionValue: number,
  opts?: {
    /**
     * 종전 §11①8호(2020.1.1. 전 취득 · 법률 제16855호 부칙 제14조) — 6억 초과 9억 이하 2%.
     * 판정은 `acquisition-housing-rate-era.ts`.
     */
    pre16855HousingRate?: boolean;
    /**
     * 「지방세법 시행령」 §22 비영리사업자의 상속 외 무상취득 — 1천분의 28(§11①2호 단서).
     * 판정은 `isNonprofitBusinessOperatorInput`.
     */
    nonprofitBusinessOperator?: boolean;
    /** 차량·기계장비·선박·항공기의 종류(§12①1~4호) — 없으면 오류(`acquisition-non-realty-rate.ts`) */
    nonRealtyKind?: string;
  }
): {
  rate: number;
  isLinearInterpolation: boolean;
  legalBasis: string;
} {
  // ── 부동산 외 취득 (§12①) — 아래 §11 부동산 세율을 쓰지 않는다. 간주취득은 아래 §15② ──
  const nonRealty = nonRealtyStandardRate(propertyType, acquisitionCause, opts?.nonRealtyKind);
  if (nonRealty) return { ...nonRealty, isLinearInterpolation: false };

  // ── 상속 ──
  if (acquisitionCause === "inheritance") {
    // 지방세법 §11①1: 상속으로 인한 부동산 취득 — 가. 농지 2.3% / 나. 농지 외의 것 2.8%
    // (4%는 §11①7나 '그 밖의 원인'=유상 기타 전용이므로 상속 부동산에는 적용 불가)
    const rate =
      propertyType === "land_farmland"
        ? 0.023  // 농지 상속(§11①1가): 2.3% — inheritance_farmland 원인과 동일 세율
        : 0.028; // 농지 외 부동산 상속(§11①1나): 2.8% (주택·비농지 토지·건물)
    return { rate, isLinearInterpolation: false, legalBasis: ACQUISITION.BASIC_RATE };
  }
  if (acquisitionCause === "inheritance_farmland") {
    return { rate: 0.023, isLinearInterpolation: false, legalBasis: ACQUISITION.BASIC_RATE }; // 농지 상속 2.3%
  }

  // ── 증여·기부 (§11①2호 — 상속 외 무상취득) ──
  if (acquisitionCause === "gift" || acquisitionCause === "donation") {
    // 단서: 대통령령(시행령 §22)으로 정하는 비영리사업자의 취득은 1천분의 28
    if (opts?.nonprofitBusinessOperator) {
      return { rate: 0.028, isLinearInterpolation: false, legalBasis: ACQUISITION.NONPROFIT_GRATUITOUS_RATE };
    }
    return { rate: 0.035, isLinearInterpolation: false, legalBasis: ACQUISITION.BASIC_RATE }; // 3.5%
  }

  // ── 원시취득 ──
  if (["new_construction", "extension", "reconstruction", "reclamation"].includes(acquisitionCause)) {
    return { rate: 0.028, isLinearInterpolation: false, legalBasis: ACQUISITION.BASIC_RATE }; // 2.8%
  }

  // ── 간주취득 ──
  if (acquisitionCause === "deemed_renovation") {
    // 개수(改修)로 인한 취득: 지방세법 §15②1호 — 중과기준세율(2%) 적용.
    // §15② 단서(취득물건이 §13⑤ 해당 시 ×500%)는 지목변경·과점주주와 동일하게 적용된다.
    // (면적이 증가하는 개수는 §11③에 따라 그 증가분만 원시취득(2.8%)으로 보나,
    //  현행 UI는 면적 증가 여부를 입력받지 않으므로 개수 본칙 2%를 적용한다.)
    return { rate: 0.02, isLinearInterpolation: false, legalBasis: ACQUISITION.DEEMED_ACQUISITION }; // 2%
  }
  if (acquisitionCause === "deemed_land_category" || acquisitionCause === "deemed_major_shareholder") {
    /**
     * 지목변경(§7④) · 과점주주(§7⑤) — 「지방세법」 §15②2호·3호: **중과기준세율 2%**.
     *
     * 🔴 **종전 주석은 법령상 오기였다**(2026-09-12 정정). 「법인 보유 자산 종류별 표준세율
     *    적용이 원칙이나 … 임시 2% 적용」이라 적혀 있었으나, §15② 본문이
     *    「**중과기준세율을 적용**하여 계산한 금액을 그 세액으로 한다」이므로 §11·§12의
     *    표준세율은 간주취득에 **등장하지 않는다**. 2%는 임시값이 아니라 정답이다.
     *
     * 물건 종류가 필요한 곳은 표준세율이 아니라 **§15② 단서**다 —
     * 「취득**물건이** … §13⑤에 해당하는 경우에는 중과기준세율의 100분의 500」.
     * 과점주주는 법인이 여러 물건을 보유하므로 물건마다 갈리고, 그 구분 입력은
     * `acquisition-deemed.ts`의 `assetBuckets`가 받는다.
     * 근거·기각안: `docs/00-pm/acquisition-deemed-15-2-proviso.plan.md`
     */
    return {
      rate: ACQUISITION_CONST.HEAVY_TAX_BASE_RATE,
      isLinearInterpolation: false,
      legalBasis: ACQUISITION.DEEMED_RATE,
    };
  }

  // ── 유상취득 (매매·공매경매·교환·현물출자·부담부증여 유상분) ──
  // 물건별 세율 분기
  switch (propertyType) {
    case "housing": {
      // 종전 §11①8호 — 6억원 초과 9억원 이하 1천분의 20 (법률 제16855호 부칙 제3조·제14조)
      if (opts?.pre16855HousingRate && isPre16855MidBracket(acquisitionValue)) {
        return { rate: ACQUISITION_CONST.HOUSING_RATE_PRE_16855_MID, isLinearInterpolation: false, legalBasis: ACQUISITION.BASIC_RATE };
      }
      // 주택 6~9억 선형보간
      if (
        acquisitionValue > ACQUISITION_CONST.HOUSING_BRACKET_LOW &&
        acquisitionValue < ACQUISITION_CONST.HOUSING_BRACKET_HIGH
      ) {
        const rate = linearInterpolationRate(acquisitionValue);
        return { rate, isLinearInterpolation: true, legalBasis: ACQUISITION.LINEAR_RATE };
      }
      const rate = acquisitionValue <= ACQUISITION_CONST.HOUSING_BRACKET_LOW ? 0.01 : 0.03;
      return { rate, isLinearInterpolation: false, legalBasis: ACQUISITION.BASIC_RATE };
    }

    case "land_farmland":
      return { rate: 0.03, isLinearInterpolation: false, legalBasis: ACQUISITION.BASIC_RATE }; // 농지 3%

    default: // 토지·건물 4% (부동산 외는 위 §12①에서 반환)
      return { rate: 0.04, isLinearInterpolation: false, legalBasis: ACQUISITION.BASIC_RATE };
  }
}

// ============================================================
// 세율 결정 메인 함수
// ============================================================

interface RateDecisionInput {
  propertyType: PropertyObjectType;
  acquisitionCause: AcquisitionCause;
  acquisitionValue: number;   // 과세표준 (천원 미만 절사 완료)
  /** 세율 판정 기준 가액 — 지분 취득 주택의 전체가액(§11①8호 후단). 없으면 acquisitionValue */
  rateBasisValue?: number;
  isSurcharged?: boolean;
  surchargeRate?: number;
  /** 종전 §11①8호(6억 초과 9억 이하 2%) — `acquisition-housing-rate-era.ts` */
  pre16855HousingRate?: boolean;
  /** §11①2호 단서 비영리사업자(시행령 §22) — `isNonprofitBusinessOperatorInput` */
  nonprofitBusinessOperator?: boolean;
  nonRealtyKind?: string;
}

/**
 * 취득세 기본세율 결정 (중과세 제외)
 *
 * 중과세 판정은 acquisition-tax-surcharge.ts에서 별도 처리
 */
export function decideTaxRate(input: RateDecisionInput): TaxRateDecision {
  const { propertyType, acquisitionCause, acquisitionValue } = input;
  const warnings: string[] = [];

  if (input.isSurcharged && input.surchargeRate) {
    // 중과세율이 전달된 경우 (surcharge 모듈에서 호출)
    return {
      appliedRate: input.surchargeRate,
      rateType: "surcharge_regulated",
      isSurcharged: true,
      surchargeReason: "중과세율 적용",
      legalBasis: ACQUISITION.SURCHARGE,
      warnings,
    };
  }

  const { rate, isLinearInterpolation, legalBasis } = getBasicRate(
    propertyType,
    acquisitionCause,
    input.rateBasisValue ?? acquisitionValue,
    { pre16855HousingRate: input.pre16855HousingRate, nonprofitBusinessOperator: input.nonprofitBusinessOperator, nonRealtyKind: input.nonRealtyKind }
  );

  return {
    appliedRate: rate,
    rateType: isLinearInterpolation ? "linear_interpolation" : "basic",
    isSurcharged: false,
    legalBasis,
    warnings,
  };
}

// ============================================================
// 부가세 계산 (농어촌특별세 + 지방교육세)
// ============================================================

export interface AdditionalTaxInput {
  taxBase: number;         // 과세표준
  appliedRate: number;     // 취득세 세율 (예: 0.03) — 중과 반영된 최종 세율
  acquisitionTax: number;  // 취득세 본세 (최종 세율 기준)
  areaSqm?: number;        // 전용면적 ㎡ (농특세 85㎡ 이하 면제 판단)
  propertyType: PropertyObjectType;
  // [P4-1] 주택 유상거래 분기
  acquisitionCause?: string;
  isSurcharged?: boolean;
  // [P4-2] 중과세 교육세 매트릭스
  // [R3-05] section13_gamok = §13②③⑥⑦ 비주택 중과 → §151①1가 본문액×300%
  // [E-6] pre17473_four_house = 법률 제17473호 부칙 제6조 → 종전 §11④2호 4%(§11①8호 미적용 → §151①1 본문)
  //       corp_onerous_housing_namok = 법인 §11①8호 주택의 §13②·§13⑦(종전 §13② 괄호·§13⑦ 단서) →
  //       §151①1가 단서 → 나목. 그 단서는 2020.8.12. 이후 납세의무 성립분부터 — `corpOnerousHousingEduType`
  surchargeType?:
    | "multi_house_8" | "multi_house_12" | "luxury_solo" | "luxury_multi" | "corp_metro" | "gift_12" | "section13_gamok"
    | "pre17473_four_house" | "corp_onerous_housing_namok";
  // [P4-4] 농특세 읍·면 지역 100㎡ 분기
  isRuralRegion?: boolean;
  /**
   * [R3-01/R3-02] 표준세율(중과 전 §11·§12 세율). 부가세 산정의 기준.
   * - 농특세(§5①6호): "표준세율을 2%로 적용한 취득세액×10%" → 표준세율 성분만 2%로 치환.
   * - 지방교육세(§151①1 본문): (표준세율−2%)×20% [§11①8 주택 유상은 표준율 본세×50%×20%].
   * 미전달 시 appliedRate로 폴백(비중과에서는 동일).
   * §15① 세율특례도 특례 전 §11·§12 세율을 넘긴다 — §151①1호 본문의 기준이 §11·§12 세율이다.
   */
  basicRate?: number;
  /** §15① 세율특례 적용 여부 — 본세가 특례세율로 줄어 있어 표준세율 본세를 따로 산출한다 */
  isSpecialRate?: boolean;
  /** 표준세율이 §11①8호가 아닌 취득(공유물·합유물 분할 5호·6호, 법인 합병·분할 7호) — 주택이어도 8호 교육세 산식(본세 × 50%)이 아니라 본문 (표준세율 − 2%) × 20% */
  isCoOwnershipSplit?: boolean;
  /**
   * 농특세 서민주택 판정 — `partial`(일부만 서민주택)일 때만 6호를 서민주택이 아닌 부분 과세표준에만 매긴다.
   * 그 밖(legacy·none·all·undefined)은 면적만 보는 `isNationalHousingScale` 그대로(계획서 §5.3 — 의미를 바꾸지 않는다)
   */
  natHousingScope?: NatHousingScope;
  /** 차량·기계장비 종류 — 「지방세법」 §124 자동차면 농특세 비과세 · 지방교육세 없음 */
  nonRealtyKind?: string;
}

export interface AdditionalTaxResult {
  ruralSpecialTax: number;   // 농어촌특별세
  /**
   * 농특세법 §5①6호 과세표준 — 표준세율을 2%로 적용한 취득세액(감면 전 · 비과세 판정 전).
   * 생애최초 감면 뒤 6호 재산정용(`acquisition-reduction-surtax.ts`) · 부담부증여·간주취득 묶음 경로는 없음
   */
  ruralSpecialTaxBase?: number;
  localEducationTax: number; // 지방교육세
  ruralTaxBasis: string;     // 농특세 계산 근거
  eduTaxBasis: string;       // 지방교육세 계산 근거
  /** 이 부가세를 계산한 서민주택 scope(partial일 때만) — 감면분 9호·6호 감면이 같은 비율을 읽는다 */
  natHousingScope?: NatHousingScope;
}

/**
 * 법인이 §11①8호 주택(유상거래 주택)을 취득하며 §13②(종전 괄호)·§13⑦(단서)에 해당할 때의 지방교육세 유형.
 *
 * §151①1가 단서 「법인이 제11조제1항제8호에 따른 주택을 취득하는 경우에는 나목을 적용한다」는 법률 제17473호
 * (2020.8.12.)가 넣었고 같은 법 부칙 제2조로 그 뒤 납세의무 성립분부터다(부칙 제6조 경과조치는 §13②·§13의2만
 * 대상이라 §151은 취득일의 법이다). 그 전 취득은 단서 없는 가목 — 본문 계산방법(§11①8호 주택이면 표준세율 본세
 * × 50% × 20%)으로 산출한 지방교육세액 × 300%.
 */
export function corpOnerousHousingEduType(acquisitionDate: string): AdditionalTaxInput["surchargeType"] {
  return acquisitionDate < ACQUISITION_CONST.SURCHARGE_17473_FROM ? "section13_gamok" : "corp_onerous_housing_namok";
}

/** §11①7호나목(부동산 유상승계) 표준세율 4% — §13의2 중과의 표준세율 기준 */
export const SURCHARGE_BASE_STANDARD_RATE = 0.04;

/**
 * 농특세 산정 기준율(표준세율)을 중과 유형별로 결정 (농특세법 §5①6호).
 *
 * §5①6호: "「지방세법」 §11·§12의 표준세율을 100분의2로 적용하여 산출한 취득세액 × 10%".
 * → 표준세율 성분만 2%로 치환하고 중과분은 보존한다. 부가세 기준율 = 2% + 중과분,
 *   중과분 = 적용세율 − (해당 중과가 사용한 표준세율).
 */
function resolveRuralStandardRate(input: AdditionalTaxInput, basicRate: number): number {
  if (!input.isSurcharged) return input.appliedRate; // 비중과: 중과분 0 → 기준율 2% → 0.2%
  switch (input.surchargeType) {
    // §13⑤ 사치성 단독: 물건 자체의 표준세율을 기준으로 함 (표준 + 중과기준세율×400%)
    case "luxury_solo":
      return basicRate;
    // §13의2(①②③): 표준세율 = §11①7호나목 4% (다주택·증여·법인주택·사치성중복 전부)
    case "multi_house_8":
    case "multi_house_12":
    case "gift_12":
    case "luxury_multi":
    case "corp_metro":
      return SURCHARGE_BASE_STANDARD_RATE;
    // 기타 중과(법인 §13② 비주택 등): 물건 표준세율 기준 (현행 동작 유지 — 법인 정밀화는 R3-05 별도)
    default:
      return basicRate;
  }
}

/**
 * 농특세법 §4 9호·11호 「서민주택」 — 영 §4⑤ → 「주택법」 §2 6호 국민주택 규모(주거전용 85㎡ ·
 * 수도권 외 도시지역이 아닌 읍·면 100㎡ · 다가구주택은 가구당) 이하 주택. 면적 미입력이면 false(비과세 불성립).
 * 면적만 본다 — 부수토지 배율·다가구 가구 답은 `resolveNatHousingScope`(`acquisition-nat-housing-scope.ts`)가 얹는다.
 * 6호 농특세 비과세(§4 11호)와 감면분 농특세 비과세(§4 9호)가 같이 쓴다.
 * 면적은 `round2` 뒤 비교 — 같은 85㎡ 기준을 쓰는 감면 요건(§33의3④4호 등)과 한 계산 안에서 판정이 갈리지 않게(AF-22).
 */
export function isNationalHousingScale(input: {
  propertyType: string;
  areaSqm?: number;
  isRuralRegion?: boolean;
}): boolean {
  const exemptLimitSqm = input.isRuralRegion
    ? ACQUISITION_CONST.RURAL_RURAL_EXEMPT_AREA_SQM  // 100㎡
    : ACQUISITION_CONST.RURAL_EXEMPT_AREA_SQM;        // 85㎡
  return input.propertyType === "housing" && input.areaSqm !== undefined && round2(input.areaSqm) <= exemptLimitSqm;
}

/**
 * 농특세법 §5①6호 과세표준 — 「표준세율을 100분의 2로 적용하여 … 산출한 취득세액」(감면 전).
 * = 과세표준 × (2% + 중과분) · 산식 배경은 아래 `calcRuralSpecialTax` 주석.
 */
export function calcRuralSpecialTaxBase(input: AdditionalTaxInput): number {
  // [R3-02] 표준세율 2% 치환 + 중과분 보존. 10만분율(5자리) 정수 연산(선형보간 세율의
  // 0.5bps 초과분 보존 + 부동소수 오차 방지).
  const RATE_SCALE = 100_000;
  const basicRate = input.basicRate ?? input.appliedRate;
  const stdRate = resolveRuralStandardRate(input, basicRate); // 중과가 사용한 표준세율
  const appliedPts = Math.round(input.appliedRate * RATE_SCALE);
  const stdPts = Math.round(stdRate * RATE_SCALE);
  const surchargePts = Math.max(0, appliedPts - stdPts); // 중과분 (10만분율)
  const baseRatePts = Math.round(ACQUISITION_CONST.RURAL_STANDARD_RATE * RATE_SCALE); // 2% = 2,000
  const ruralRatePts = baseRatePts + surchargePts; // 농특세 기준율 = 2% + 중과분
  return Math.floor((input.taxBase * ruralRatePts) / RATE_SCALE); // 표준2% 치환 취득세액
}

/**
 * 농어촌특별세 계산 (농특세법 §5①6호·§5⑤)
 *
 * 농특세 = (표준세율을 2%로 적용하여 산출한 취득세액) × 10%
 *        = (2% + 중과분) × 과세표준 × 10%   [중과분 = 적용세율 − 기준표준세율]
 *   · 비중과: 과세표준 × 0.2% (표준율 1%·2.8%·3%·3.5% 무관하게 flat)
 *   · §13의2 8/12%(기준 4%): 0.6% / 1.0%
 *   · 사치성 단독(기준 = 물건 표준율): 항상 1.0%
 *
 * ── 간주취득(§15②)은 §5⑤이 별도 규정한다 (2026-09-12 확인) ──────────────────
 *
 * §5①6호는 「§11 및 §12의 **표준세율**을 100분의 2로 적용하여 산출한 취득세액」이 과세표준인데,
 * §15② 취득에는 그 표준세율이 등장하지 않는다(본문이 통째로 중과기준세율로 치환된다).
 * 그 공백을 메우는 것이 **§5⑤**(MST 285905):
 *
 * > ⑤ 제1항제6호에도 불구하고 「지방세법」 **제15조제2항에 해당하는 경우에는 같은 항에 따라
 * >   계산한 취득세액**을 제1항제6호의 과세표준으로 본다.
 *
 * ⇒ 간주취득 농특세 = **§15②로 계산한 취득세액 × 10%**.
 *
 * ⚠️ **아래 코드는 §5⑤ 전용 분기를 두지 않는다.** 간주취득에서는 `basicRate`가 곧
 *    중과기준세율(2%)이라 위 §5①6호 산식이 §5⑤과 **항등**이기 때문이다:
 *      `2% + (적용세율 − 2%) = 적용세율`
 *    2%·6%(§13①)·10%(§13⑤) 세 경우 모두 성립한다. 값이 맞는 것은 이 항등 덕이지
 *    §5⑤을 따로 구현해서가 아니므로, 한쪽이 바뀌면 조용히 어긋난다.
 *    ⇒ anchor `[AT-RST]`가 항등을 고정한다(역방향 짝 포함 — 비간주에는 성립하지 않는다).
 *
 * 면제(농특세법 §4):
 * - 전용면적 85㎡ 이하 주택 (전면 면제)
 * - [P4-4] 수도권 외 도시지역 외 읍·면 지역 100㎡ 이하 주택 (§4 11호 · 영 §4⑤ → 「주택법」 §2 6호)
 */
export function calcRuralSpecialTax(input: AdditionalTaxInput): number {
  // 일부만 서민주택(농특세령 §4⑤ — 배율 초과 부수토지·국민주택 규모 초과 가구): 서민주택이 아닌 부분 과세표준에만 과세
  if (input.natHousingScope?.mode === "partial") {
    return Math.floor(calcRuralSpecialTaxBase({ ...input, taxBase: input.natHousingScope.nonScaleTaxBase }) * ACQUISITION_CONST.RURAL_SURCHARGE_RATE);
  }
  // 「지방세법」 §124 자동차의 취득세 — 농특세법 §4 10호의2
  if (isLocalTaxCar(input.propertyType, input.nonRealtyKind)) return 0;
  // 주택 면제 기준 이하 — [P4-4] 읍·면 지역 100㎡
  if (isNationalHousingScale(input)) {
    return 0;
  }

  const ruralBase = calcRuralSpecialTaxBase(input); // 표준2% 치환 취득세액
  return Math.floor(ruralBase * ACQUISITION_CONST.RURAL_SURCHARGE_RATE); // × 10%
}

/**
 * 지방교육세 계산 (지방세법 §151①1)
 *
 * 본문: (표준세율 − 중과기준세율 2%) × 20% [§11①8 주택 유상은 표준율 본세 × 50% × 20%]
 * 가목: §13②③⑥⑦ → 본문액 × 300% (법인 §11①8 주택은 나목)
 * 나목: §13의2(①②③) → (§11①7나 4% − 2%) × 20% = 0.4% 고정
 *
 * [R3-01] 사치성재산(§13⑤)은 가목(§13②③⑥⑦)·나목(§13의2)에 없어 **본문**이 적용된다.
 *   → 중과분(8%p)을 교육세에 반영하지 않고 물건 표준세율 기준으로 산출. 종전 1.4%/1.8%
 *     하드코딩(중과분 반영)은 법 근거 없는 과다과세였다.
 */
export function calcLocalEducationTax(input: AdditionalTaxInput): number {
  const { taxBase, acquisitionTax, propertyType, acquisitionCause, isSurcharged, surchargeType } = input;
  const basicRate = input.basicRate ?? input.appliedRate; // 표준세율(중과 전)

  // [M3] §151①1 본문 괄호: §15②에 해당(개수·§7④ 지목변경·§7⑤ 과점주주 간주취득)은
  // 지방교육세 과세대상 제외 → 0원.
  const isDeemedAcquisition =
    acquisitionCause === "deemed_renovation" ||
    acquisitionCause === "deemed_land_category" ||
    acquisitionCause === "deemed_major_shareholder";
  if (isDeemedAcquisition) {
    return 0;
  }
  // §150 1호 — 차량(·§124 자동차인 기계장비)·입목·광업권·어업권·회원권은 지방교육세 납세의무가 없다
  if (!isEducationTaxObject(propertyType, input.nonRealtyKind)) return 0;

  // [R3-05] 가목 §13②③⑥⑦(대도시 법인 5년내·본점+대도시 중복·사치성+대도시법인) 비주택:
  //   본문 계산방법(표준세율−2%)×20%로 산출한 지방교육세액 × 300% (§151①1가).
  //   ★ 법인 §11①8 주택은 §151①1가 단서로 나목(0.4%) — 단서가 없던 2020.8.12. 전 취득만 이 값으로 오고
  //   (`corpOnerousHousingEduType`), 그때 본문은 §11①8호 괄호(표준세율 본세 × 50% × 20%)다.
  const isHousingOnerousCause = !input.isCoOwnershipSplit &&
    propertyType === "housing" && ["purchase", "exchange", "auction", "in_kind_investment"].includes(acquisitionCause ?? "");
  if (surchargeType === "section13_gamok" && isHousingOnerousCause) {
    return Math.floor(applyRate(taxBase, basicRate) * 0.5 * ACQUISITION_CONST.EDU_RATE) * 3;
  }
  if (surchargeType === "section13_gamok") {
    const RATE_SCALE = 100_000;
    const ratePoints = Math.round(basicRate * RATE_SCALE);
    const standardRatePoints = Math.round(ACQUISITION_CONST.RURAL_STANDARD_RATE * RATE_SCALE);
    const excessRatePoints = Math.max(0, ratePoints - standardRatePoints);
    const eduBase = Math.floor((taxBase * excessRatePoints) / RATE_SCALE); // (표준−2%)×과세표준
    const bonmun = Math.floor(eduBase * ACQUISITION_CONST.EDU_RATE); // 본문 × 20%
    return bonmun * 3; // 가목 × 300%
  }

  // [R3-01] 나목 §13의2(①②③): (§11①7나 4% − 2%) × 20% = 0.4% 고정.
  //   다주택 8/12%·증여 12%·법인주택 12%(§13의2①1호, §151①1가 단서로 나목)·
  //   사치성+다주택 중복 §13의2③(luxury_multi) 전부 해당.
  const isSection13of2 =
    surchargeType === "multi_house_8" ||
    surchargeType === "multi_house_12" ||
    surchargeType === "gift_12" ||
    surchargeType === "luxury_multi" ||
    surchargeType === "corp_metro" ||
    // 법인 §11①8호 주택의 §13②·§13⑦ — §151①1가 단서 「법인이 §11①8호 주택을 취득하는 경우에는 나목」
    surchargeType === "corp_onerous_housing_namok";
  if (isSection13of2) {
    return Math.floor(taxBase * ACQUISITION_CONST.RURAL_STANDARD_RATE * ACQUISITION_CONST.EDU_RATE); // 0.4%
  }

  // [R3-01] 본문(표준세율 기준) — 사치성 단독(§13⑤)·비중과·법인 §13② 비주택 등.
  //   ★ 사치성은 중과분을 교육세에 반영하지 않는다. 표준세율(basicRate)로 산출.
  // [E-6] 종전 §11④2호 4주택 이상은 §11①8호가 아니다 → 아래 본문 (표준세율 − 2%) × 20%
  const isHousingOnerous =
    propertyType === "housing" &&
    !input.isCoOwnershipSplit &&
    surchargeType !== "pre17473_four_house" &&
    ["purchase", "exchange", "auction", "in_kind_investment"].includes(acquisitionCause ?? "");

  if (isHousingOnerous) {
    // §151①1 본문 괄호: §11①8 표준세율(1~3%) 적용 취득세액 × 50% × 20%.
    // 사치성이면 표준본세 = taxBase×basicRate. 비중과면 acquisitionTax가 곧 표준본세
    // (6~9억 선형보간 BigInt 정밀도 보존).
    // §15① 특례(환매 주택)도 본세가 표준세율 본세가 아니므로 표준세율로 다시 산출한다.
    // applyRate — 6억~9억 선형보간 세율(소수 넷째 자리)을 double로 곱하면 1원 과소(623,250,000 × 1.16% → 7,229,699).
    const standardTax = isSurcharged || input.isSpecialRate ? applyRate(taxBase, basicRate) : acquisitionTax;
    return Math.floor(standardTax * 0.5 * ACQUISITION_CONST.EDU_RATE);
  }

  // 본문 그 외(상속·증여·원시·비주택 유상·사치성 비주택): (표준세율 − 2%) × 20%.
  // 부동소수 오차 방지: 10만분율 정수 연산.
  const RATE_SCALE = 100_000;
  const ratePoints = Math.round(basicRate * RATE_SCALE);
  const standardRatePoints = Math.round(ACQUISITION_CONST.RURAL_STANDARD_RATE * RATE_SCALE);
  const excessRatePoints = Math.max(0, ratePoints - standardRatePoints);
  const eduBaseAmount = Math.floor((taxBase * excessRatePoints) / RATE_SCALE); // (표준−2%)×과세표준
  return Math.floor(eduBaseAmount * ACQUISITION_CONST.EDU_RATE); // × 20%
}

/** 하위 호환 래퍼 — taxBase만 전달 시 구 동작 유지 */
export function calcLocalEducationTaxSimple(taxBase: number): number {
  return Math.floor(taxBase * ACQUISITION_CONST.RURAL_STANDARD_RATE * ACQUISITION_CONST.EDU_RATE);
}

/**
 * [C-3] 지방교육세 결과 표시 산식 문자열 — calcLocalEducationTax의 실제 분기(§151①1)에 대응.
 * (amount는 calcLocalEducationTax가 산출·정확, 이 함수는 표시 산식만 일치시킨다.)
 */
export function buildLocalEducationTaxFormula(
  surchargeType: AdditionalTaxInput["surchargeType"],
  propertyType: string,
  acquisitionCause: string,
  isCoOwnershipSplit = false
): string {
  const isHousingOnerousCause =
    propertyType === "housing" && !isCoOwnershipSplit &&
    ["purchase", "exchange", "auction", "in_kind_investment"].includes(acquisitionCause);
  if (surchargeType === "section13_gamok" && isHousingOnerousCause)
    return `취득세 본세(표준세율) × 50% × 20% × 300% (§151①1가: 2020.8.12. 전 취득 — 법인 §11①8호 주택을 나목으로 보내는 단서는 ${ACQUISITION.SURCHARGE_17473_GENERAL_APPLICATION}에 따라 그 뒤 취득분부터)`;
  if (surchargeType === "section13_gamok")
    return "본문 지방교육세액 × 300% (§151①1가: 법인 §13②③⑥⑦ 비주택)";
  if (surchargeType === "pre17473_four_house")
    return "과세표준 × (4% − 2%) × 20% (§151①1 본문: 종전 §11④2호 1세대 4주택 이상 — §11①8호 미적용)";
  if (surchargeType === "corp_onerous_housing_namok")
    return "과세표준 × (4% − 2%) × 20% = 과세표준 × 0.4% (§151①1가 단서 → 나목: 법인 §11①8호 주택)";
  if (
    surchargeType === "multi_house_8" ||
    surchargeType === "multi_house_12" ||
    surchargeType === "gift_12" ||
    surchargeType === "luxury_multi" ||
    surchargeType === "corp_metro"
  )
    return "과세표준 × (4% − 2%) × 20% = 과세표준 × 0.4% (§151①1나: §13의2)";
  if (isHousingOnerousCause)
    return "취득세 본세(표준세율) × 50% × 20% (§151①1 본문: §11①8 주택)";
  return "과세표준 × (표준세율 − 2%) × 20% (§151①1 본문)";
}

/**
 * 취득세 본세 + 부가세 통합 계산
 * [P4-1] acquisitionCause / isSurcharged 추가 — 주택 유상거래 교육세 분기
 * [P4-2] surchargeType 추가 — 사치성 교육세 매트릭스
 * [P4-4] isRuralRegion 추가 — 읍·면 지역 농특세 100㎡ 기준
 */
export function calcTaxWithAdditional(
  taxBase: number,
  appliedRate: number,
  acquisitionTax: number,
  propertyType: PropertyObjectType,
  areaSqm?: number,
  options?: {
    acquisitionCause?: string;
    isSurcharged?: boolean;
    surchargeType?: AdditionalTaxInput["surchargeType"];
    isRuralRegion?: boolean;
    basicRate?: number;
    isSpecialRate?: boolean;
    isCoOwnershipSplit?: boolean;
    natHousingScope?: NatHousingScope;
    nonRealtyKind?: string;
  }
): AdditionalTaxResult {
  const input: AdditionalTaxInput = {
    taxBase,
    appliedRate,
    acquisitionTax,
    areaSqm,
    propertyType,
    acquisitionCause: options?.acquisitionCause,
    isSurcharged: options?.isSurcharged,
    surchargeType: options?.surchargeType,
    isRuralRegion: options?.isRuralRegion,
    basicRate: options?.basicRate,
    isSpecialRate: options?.isSpecialRate,
    isCoOwnershipSplit: options?.isCoOwnershipSplit,
    natHousingScope: options?.natHousingScope,
    nonRealtyKind: options?.nonRealtyKind,
  };

  const ruralSpecialTax = calcRuralSpecialTax(input);
  const localEducationTax = calcLocalEducationTax(input);

  return {
    ruralSpecialTax,
    ruralSpecialTaxBase: calcRuralSpecialTaxBase(input),
    localEducationTax,
    ruralTaxBasis: ACQUISITION.RURAL_SPECIAL_TAX,
    eduTaxBasis: ACQUISITION.LOCAL_EDUCATION_TAX,
    ...(options?.natHousingScope?.mode === "partial" ? { natHousingScope: options.natHousingScope } : {}),
  };
}

// ============================================================
// 부담부증여 분리 세액 계산
// ============================================================

/**
 * 부담부증여: 유상 부분과 무상 부분 세액을 각각 계산
 *
 * 유상 부분(채무액) → 매매세율 적용
 * 무상 부분(초과분) → §11①2호 표준세율(3.5% · 비영리사업자 2.8%) 적용
 */
export function calcBurdenedGiftTax(
  onerousTaxBase: number,
  gratuitousTaxBase: number,
  propertyType: PropertyObjectType,
  acquisitionValue: number,
  surchargeRates?: {
    /** 유상분 §13의2① 다주택 중과세율 (해당 시). 없으면 매매 표준세율(6~9억 선형보간 포함) */
    onerousRate?: number;
    /** 무상분 §13의2② 증여 중과세율 (해당 시). 없으면 증여 3.5% */
    gratuitousRate?: number;
    /** 유상분 표준세율에 종전 §11①8호(6억 초과 9억 이하 2%) — 2020.1.1. 전 취득 */
    pre16855HousingRate?: boolean;
    /** 무상분 표준세율에 §11①2호 단서(비영리사업자 2.8%) — `isNonprofitBusinessOperatorInput` */
    nonprofitBusinessOperator?: boolean;
    nonRealtyKind?: string;
  }
): {
  onerousTax: number;
  gratuitousTax: number;
  onerousRate: number;
  gratuitousRate: number;
} {
  // 유상 부분: 다주택 중과세율이 있으면 그 세율(flat), 없으면 매매세율
  // (세율 구간 판정은 전체 취득가액 기준 — 지방세법 §11①8 취득당시가액 기준)
  let onerousTax: number;
  let onerousRate: number;
  if (surchargeRates?.onerousRate !== undefined) {
    onerousRate = surchargeRates.onerousRate;
    onerousTax = applyRate(onerousTaxBase, onerousRate);
  } else {
    const basic = getBasicRate(propertyType, "purchase", acquisitionValue, {
      pre16855HousingRate: surchargeRates?.pre16855HousingRate,
      nonRealtyKind: surchargeRates?.nonRealtyKind,
    });
    onerousRate = basic.rate;
    if (basic.isLinearInterpolation) {
      // [R3-10] 6~9억 선형보간: §11①8나 4자리 확정세율(다섯째자리 반올림) × 유상분.
      // isLinearInterpolation=true ⇒ 6억<acquisitionValue<9억 ⇒ (전체×2−9억)>3억>0 (음수 없음).
      const rateScaled =
        ((BigInt(acquisitionValue) * 2n - 900_000_000n) * 10_000n + 30_000_000_000n / 2n) /
        30_000_000_000n; // round4 세율 × 10000
      onerousTax = Number((BigInt(onerousTaxBase) * rateScaled) / 10_000n);
    } else {
      onerousTax = applyRate(onerousTaxBase, onerousRate);
    }
  }

  // 무상 부분: 증여 중과세율(§13의2②)이 있으면 그 세율, 없으면 §11①2호 표준세율(3.5% · 비영리사업자 2.8%)
  const gratuitousRate =
    surchargeRates?.gratuitousRate ??
    getBasicRate(propertyType, "gift", acquisitionValue, {
      nonprofitBusinessOperator: surchargeRates?.nonprofitBusinessOperator,
      nonRealtyKind: surchargeRates?.nonRealtyKind,
    }).rate;
  const gratuitousTax = applyRate(gratuitousTaxBase, gratuitousRate);

  return { onerousTax, gratuitousTax, onerousRate, gratuitousRate };
}
