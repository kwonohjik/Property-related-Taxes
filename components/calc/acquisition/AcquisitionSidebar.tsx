"use client";

/**
 * AcquisitionSidebar — 취득세 마법사 진행 사이드바 (P5UI-7)
 *
 * WizardSidebar 패턴 준수.
 * computeAcquisitionSummary(form) 순수 함수로 합계 계산.
 */

import { formMergerRate } from "@/lib/calc/acquisition-merger-fields";
import { formReportedPrice } from "@/lib/calc/acquisition-form-price";
import { usesMarketValueInput } from "@/lib/calc/acquisition-tax-base-fields";
import { formFamilySale } from "@/lib/calc/acquisition-family-sale-fields";
import { useMemo } from "react";
import { WizardSidebar } from "@/components/calc/shared/WizardSidebar";
import type { WizardSidebarStep, WizardSidebarSummaryItem } from "@/components/calc/shared/WizardSidebar";
import { parseAmount } from "@/components/calc/inputs/CurrencyInput";
import { linearInterpolationRate, getBasicRate } from "@/lib/tax-engine/acquisition-tax-rate";
import { isNonprofitBusinessOperatorInput } from "@/lib/tax-engine/acquisition-tax-rate";
import { isRealtyProperty, nonRealtyKindIssue } from "@/lib/tax-engine/acquisition-non-realty-rate";
import { ACQUISITION_NON_REALTY } from "@/lib/tax-engine/legal-codes";
import { isInheritedVehicleExemptForm } from "@/lib/calc/acquisition-inherited-vehicle-fields";
import { housingShareRateBasis } from "@/lib/tax-engine/acquisition-tax-rate";
import { SURCHARGE_RATES } from "@/lib/tax-engine/acquisition-surcharge/multi-house";
import { isCorporateHouseAcquirer } from "@/lib/tax-engine/acquisition-surcharge/multi-house";
import { resolveFormHouseCount } from "@/lib/calc/acquisition-tax-api";
import { buildAcquisitionTaxBody } from "@/lib/calc/acquisition-tax-api";
import { calcAcquisitionTax } from "@/lib/tax-engine/acquisition-tax";
import { formAcquisitionDate } from "@/lib/calc/acquisition-form-date";
import { resolveTransitional17473 } from "@/lib/tax-engine/acquisition-surcharge/transitional-17473";
import { isPre17473FourHouseRuleInForce } from "@/lib/tax-engine/acquisition-surcharge/transitional-17473";
import { isOnerousHousingCause } from "@/lib/tax-engine/acquisition-surcharge/transitional-17473";
import { isOnerousDivorceDivision } from "@/lib/tax-engine/acquisition-divorce-division";
import { burdenedGiftWholeSpecialRate } from "@/lib/tax-engine/acquisition-burdened-special-rate";
import { resolveHousingRateEra } from "@/lib/tax-engine/acquisition-housing-rate-era";
import { isPre16855MidBracket } from "@/lib/tax-engine/acquisition-housing-rate-era";
import { effectiveSaleContractDate } from "@/lib/calc/acquisition-sale-contract-transition";
import { isPre16855ContractDate } from "@/lib/calc/acquisition-sale-contract-transition";
import { ACQUISITION_CONST } from "@/lib/tax-engine/legal-codes";
import { ACQUISITION } from "@/lib/tax-engine/legal-codes";
import { isExemptFromSurcharge_LowValue } from "@/lib/tax-engine/acquisition-surcharge/exclusion";
import { assessUnsoldApt17hoExclusion } from "@/lib/tax-engine/acquisition-surcharge/exclusion";
import { assessAcquiredHouseExclusion } from "@/lib/tax-engine/acquisition-surcharge/acquired-house-exclusion";
import { isAcquiredHouseExclusionCause } from "@/lib/tax-engine/acquisition-surcharge/acquired-house-exclusion";
import type { PropertyObjectType, AcquisitionCause } from "@/lib/tax-engine/types/acquisition.types";
import type { AcquisitionTaxInput } from "@/lib/tax-engine/types/acquisition.types";
import type { FormState } from "./shared";
import { visibleStepIndices, stepLabel, isDeemedAcquisitionCause, validateStep } from "./shared";
import {
  deemedProvisoRate,
  provisoFromLuxuryFlag,
} from "@/lib/tax-engine/acquisition-deemed-proviso";
import { assessMajorShareholder } from "@/lib/tax-engine/acquisition-deemed";
import { reductionWholeHouseValue } from "@/lib/tax-engine/acquisition-reduction-whole-value";
import { houseLandBuildingOwnerVisible } from "@/lib/calc/acquisition-tax-base-fields";
import { houseLandRateVisible } from "@/lib/calc/acquisition-tax-base-fields";
import { formWholeHouseShare } from "@/lib/calc/acquisition-tax-base-fields";

// ============================================================
// 예상 세율 라벨 — 세율·임계는 전부 엔진 export 단일 진실
// (UI 자체 세율 매트릭스 재구현 금지 정책)
// ============================================================

function pct(rate: number): string {
  return `${(rate * 100).toFixed(3).replace(/\.?0+$/, "")}%`;
}

function pre17473AcquisitionDate(form: FormState): string | null {
  const acquisitionDate = formAcquisitionDate(form);
  if (!acquisitionDate) return null;
  const t = resolveTransitional17473({
    propertyType: form.propertyType,
    acquisitionCause: form.acquisitionCause,
    acquiredBy: form.acquiredBy,
    acquisitionDate,
  });
  return t.regime === "before_enforcement" ? acquisitionDate : null;
}

/** 2020.8.12. 전 취득 — §13의2 없이 종전 규정(개인 유상 4주택 이상 4%는 2020.1.1.~)만 미리 보인다 */
function estimatePre17473HousingRateLabel(form: FormState, acqValue: number, houseCount: number, acquisitionDate: string): string {
  if (
    form.acquiredBy === "individual" &&
    !specialStandardRateLabel(form) &&
    isOnerousHousingCause(form.acquisitionCause) &&
    isPre17473FourHouseRuleInForce(acquisitionDate) &&
    houseCount >= ACQUISITION_CONST.PRE_17473_FOUR_HOUSE_COUNT
  ) {
    return `${pct(ACQUISITION_CONST.PRE_17473_FOUR_HOUSE_RATE)} (2020.8.12. 전 — 종전 4주택 이상)`;
  }
  return `${estimateHousingRateLabel(acqValue, 1, false, false, isPre16855HousingRateForm(form, acqValue), false, specialStandardRateLabel(form))} (2020.8.12. 전 — §13의2 없음)`;
}

/** §11①8호 연혁(2020.1.1. 전 취득·법률 제16855호 부칙 제14조) — 엔진 `resolveHousingRateEra` 단일 진실 */
function isPre16855HousingRateForm(form: FormState, rateBasisValue: number): boolean {
  const acquisitionDate = formAcquisitionDate(form);
  if (!acquisitionDate) return false;
  return (
    resolveHousingRateEra({
      propertyType: form.propertyType,
      acquisitionCause: form.acquisitionCause,
      acquisitionDate,
      rateBasisValue,
      saleContractDate: effectiveSaleContractDate(form) || undefined,
      isApartmentPresaleContract: isPre16855ContractDate(form) && form.isApartmentPresaleContract,
    }).era !== undefined
  );
}

/**
 * 시행령 §28의2 중과 제외 주택 여부 — 엔진 판정 함수(1호 저가·17호 미분양·2~16·18·19호 선택)를 ④와 같은 입력으로 부른다.
 * 취득일을 모르면 판정하지 않는다(엔진은 오늘 날짜로 대신하지만 예상 세율은 입력 전 값을 단정하지 않는다).
 */
function isSection28_2Excluded(form: FormState, acqValue: number): boolean {
  if (!isAcquiredHouseExclusionCause(form.acquisitionCause)) return false;
  const date = formAcquisitionDate(form);
  if (!date) return false;
  const area = parseFloat(form.areaSqm);
  const areaSqm = Number.isFinite(area) && area > 0 ? area : undefined;
  const wholeStd = parseAmount(form.wholeHouseStandardValue) || undefined;
  if (wholeStd && isExemptFromSurcharge_LowValue(wholeStd, form.isMetropolitanRegion, form.isUrbanRegenerationArea, date)) {
    return true;
  }
  if (
    assessUnsoldApt17hoExclusion({
      isUnsoldApt: form.isHansiBenefitUnsoldApt,
      acquisitionCause: form.acquisitionCause,
      acquisitionDate: date,
      areaSqm,
      acquisitionValue: acqValue,
      isMetropolitanRegion: form.isMetropolitanRegion,
    }).excluded
  ) {
    return true;
  }
  if (!form.acquiredHouseExclusion) return false;
  return assessAcquiredHouseExclusion({
    code: form.acquiredHouseExclusion,
    acquisitionCause: form.acquisitionCause,
    acquisitionDate: date,
    areaSqm,
    isMetropolitanRegion: form.isMetropolitanRegion,
    wholeStdValue: wholeStd ?? (parseAmount(form.standardValue) || undefined),
    specialRateType: form.specialRateType || undefined,
  }).excluded;
}

/**
 * 공유물·합유물 분할(§15①4호) 표준세율 라벨 — 엔진과 같이 §11①5호·6호 1천분의 23(부담부증여·간주취득은 엔진도 바꾸지 않는다).
 * 매매 표준세율(4% 등)로 적으면 결과 화면(특례 전 세율 2.3%)과 갈린다.
 */
function specialStandardRateLabel(form: FormState): string | null {
  // 이혼 재산분할(§15①6호) — 유상 원인으로 입력해도 엔진과 같이 무상취득 표준세율
  const burdenedWhole = burdenedGiftWholeSpecialRate(form);
  if (isOnerousDivorceDivision(form.propertyType, form.acquisitionCause, form.specialRateType) || burdenedWhole === "divorce_division") {
    return `${pct(getBasicRate(form.propertyType as PropertyObjectType, "gift", 0).rate)} (재산분할 — 무상취득 표준세율)`;
  }
  // 법인 합병·분할(§11⑤) — 비주택과 중과 제외 주택에 쓴다(주택은 호출부가 법인 중과 라벨을 먼저 고른다)
  if (form.propertyType !== "housing" || isSection28_2Excluded(form, formReportedPrice(form))) {
    const mergerRate = formMergerRate(form);
    if (mergerRate !== null) return `${pct(mergerRate)} (합병·분할 표준세율)`;
  }
  if (form.specialRateType !== "co_ownership_split" || form.acquisitionCause === "burdened_gift" || isDeemedAcquisitionCause(form.acquisitionCause)) return null;
  return `${pct(ACQUISITION_CONST.CO_OWNERSHIP_SPLIT_RATE)} (공유물분할 표준세율)`;
}

/** 주택 유상취득 예상 세율 라벨 — 중과 임계·선형보간 모두 엔진 값 사용 */
function estimateHousingRateLabel(
  acqValue: number,
  houseCount: number,
  regulated: boolean,
  isCorp: boolean,
  pre16855 = false,
  surchargeExcluded = false,
  specialLabel: string | null = null,
  buildingOwnerLand = false,
): string {
  if (surchargeExcluded) {
    return `${estimateHousingRateLabel(acqValue, 1, false, false, pre16855, false, specialLabel, buildingOwnerLand)} (중과 제외 §28의2)`;
  }
  // 공유물분할·이혼 재산분할은 §13의2 주택 중과 대상이 아니다 — 법인·주택 수 라벨보다 먼저
  if (specialLabel) return specialLabel;
  if (isCorp) return `${pct(SURCHARGE_RATES.CORP)} (법인 중과)`;
  if (regulated && houseCount >= 3) return `${pct(SURCHARGE_RATES.MULTI_HOUSE_12)} (조정 3주택+)`;
  if (regulated && houseCount === 2) return `${pct(SURCHARGE_RATES.MULTI_HOUSE_8)} (조정 2주택)`;
  if (!regulated && houseCount >= 4) return `${pct(SURCHARGE_RATES.MULTI_HOUSE_12)} (비조정 4주택+)`;
  if (!regulated && houseCount >= 3) return `${pct(SURCHARGE_RATES.MULTI_HOUSE_8)} (비조정 3주택)`;
  if (buildingOwnerLand) return `${pct(getBasicRate("building", "purchase", acqValue).rate)} (부속토지 — 주택 세율 미적용 §11④)`;
  if (pre16855 && isPre16855MidBracket(acqValue)) {
    return `${pct(ACQUISITION_CONST.HOUSING_RATE_PRE_16855_MID)} (2020.1.1. 전 종전 세율)`;
  }
  const rate = linearInterpolationRate(acqValue);
  const isInterpolated =
    acqValue > ACQUISITION_CONST.HOUSING_BRACKET_LOW &&
    acqValue < ACQUISITION_CONST.HOUSING_BRACKET_HIGH;
  return isInterpolated ? `${pct(rate)} (선형보간)` : pct(rate);
}

const isBuildingOwnerLand = (form: FormState) =>
  form.isHouseLandOnly && form.isHouseLandBuildingOwner && houseLandBuildingOwnerVisible(form);

/** 주택 세율 판정 가액 — 지분 취득이면 전체가액(§11①8호 후단, 엔진 housingShareRateBasis 단일 진실) */
function housingRateBasisOf(form: FormState, acqValue: number): number {
  const wholeShare = formWholeHouseShare(form);
  // 부속토지만 유상취득 — 전체 주택 가액(엔진 resolveHouseLandRate와 같은 환산)
  if (typeof wholeShare === "object" && houseLandRateVisible(form)) return reductionWholeHouseValue(acqValue, wholeShare);
  return housingShareRateBasis({
    propertyType: form.propertyType as PropertyObjectType,
    acquisitionCause: form.acquisitionCause as AcquisitionCause,
    taxBase: acqValue,
    acquisitionOwnershipShare: parseFloat(form.acquisitionOwnershipShare),
    acquisitionDate: formAcquisitionDate(form) ?? undefined,
  }) ?? acqValue;
}

/** 비주택 예상 세율 라벨 — 엔진 getBasicRate 단일 진실 */
function estimateNonHousingRateLabel(form: FormState, acqValue: number): string | null {
  if (form.propertyType === "housing") return null;
  if (nonRealtyKindIssue(form)) return null; // 종류를 고르기 전에는 세율을 정할 수 없다
  if (isInheritedVehicleExemptForm(form)) return `비과세 (${ACQUISITION_NON_REALTY.NON_TAXABLE_INHERITED_VEHICLE})`;
  const special = isRealtyProperty(form.propertyType) ? specialStandardRateLabel(form) : null;
  if (special) return special;
  const { rate } = getBasicRate(
    form.propertyType as PropertyObjectType,
    form.acquisitionCause as AcquisitionCause,
    acqValue,
    { nonprofitBusinessOperator: isNonprofitBusinessOperatorInput(form), nonRealtyKind: form.nonRealtyKind },
  );
  return pct(rate);
}

/** 주택의 유상거래가 아닌 취득(증여·상속·원시취득·부담부증여) — 유상거래 예상 세율(1~3%)을 쓸 수 없다 */
const isNonOnerousHousing = (form: FormState) =>
  form.propertyType === "housing" && !!form.acquisitionCause && !isOnerousHousingCause(form.acquisitionCause);

/**
 * 결과와 같은 엔진·같은 요청(④)으로 낸 세율 — 중과 조합(§13⑥·공유물분할·§13의2와의 경합)과
 * 무상·원시취득 세율을 여기서 다시 구현하지 않는다. null = 아직 계산할 수 없음(가액 미입력 포함).
 */
function engineRateLabel(form: FormState): { label: string; isSurcharged: boolean } | null {
  try {
    const result = calcAcquisitionTax({ reportedPrice: 0, ...buildAcquisitionTaxBody(form) } as AcquisitionTaxInput);
    if (result.taxBase <= 0) return null;
    const { isSurcharged } = result;
    const split = result.burdenedGiftBreakdown;
    const rates =
      split?.onerousRate !== undefined && split.gratuitousRate !== undefined
        ? `유상 ${pct(split.onerousRate)} · 증여 ${pct(split.gratuitousRate)}`
        : pct(result.appliedRate);
    return { label: isSurcharged ? `${rates} (중과)` : rates, isSurcharged };
  } catch {
    return null;
  }
}

/**
 * §13 중과(①②⑤⑥⑦)가 걸리는 선택이 있을 때의 세율.
 * null = 중과 없음(화면에 없는 남은 값 포함)이거나 아직 계산할 수 없음 — 호출부의 예상값을 그대로 쓴다.
 */
function surcharge13RateLabel(form: FormState): string | null {
  const chosen =
    form.isLuxuryProperty || form.isCorpMetroSurcharge || form.isHeadquarterNewBuild ||
    form.isNonUrbanFactory || form.isWithin5YearsOfEstablishment;
  if (!chosen) return null;
  const engine = engineRateLabel(form);
  return engine?.isSurcharged ? engine.label : null;
}

/** 간주취득 세율 — 엔진 getBasicRate 단일 진실 (개수 2.8%·지목변경/과점주주 2%) */
/**
 * 간주취득 세율 — 「지방세법」 §15②: 본문 중과기준세율 2%, 단서(취득물건이 §13⑤) 10%.
 *
 * 🔴 종전에는 `getBasicRate(...)`만 불러 **사치성을 켜도 2%로 굳었다** — 결과 화면과 갈렸다.
 *    버킷 모드는 행마다 세율이 달라 여기서 단일 세율을 쓰지 않는다(호출부가 합계로 낸다).
 */
function deemedBasicRate(form: FormState): number {
  return deemedProvisoRate(provisoFromLuxuryFlag(form.isLuxuryProperty));
}

// ============================================================
// 합계 계산 순수 함수
// ============================================================

export interface AcquisitionSummary {
  acquisitionValue: number | null;
  standardValue: number | null;
  houseCountAfter: number | null;
  isRegulated: boolean;
  isCorporation: boolean;
  estimatedBaseRate: string | null;
  /** 간주취득 유형 라벨 */
  deemedType?: string;
  /** 간주취득 과세표준 미리보기 */
  deemedTaxBase?: number | null;
  /** 연부취득 여부 */
  isInstallment?: boolean;
  /** 연부 회차 수 */
  installmentCount?: number;
  /** 간주취득 세율 (§15② — 본문 2% / 단서 10%). 물건별 구분 모드에서는 undefined */
  deemedRate?: number;
  /** 물건별 구분(§15② 단서) 모드의 취득세 합계 — 행마다 세율이 달라 단일 세율이 없다 */
  deemedTax?: number;
}

/**
 * 현재까지 입력된 폼 데이터로 요약 정보 계산
 * 사이드바에 표시할 항목만 반환 (0·null은 제외)
 */
export function computeAcquisitionSummary(form: FormState): AcquisitionSummary {
  // ─── 간주취득 분기 ───
  const isDeemedMajor = form.acquisitionCause === "deemed_major_shareholder";
  const isDeemedLand  = form.acquisitionCause === "deemed_land_category";
  const isDeemedReno  = form.acquisitionCause === "deemed_renovation";

  if (isDeemedMajor) {
    if (form.deemedMajorIsListed) {
      return {
        acquisitionValue: null, standardValue: null, houseCountAfter: null,
        isRegulated: false, isCorporation: false,
        estimatedBaseRate: "비과세 (상장법인)",
        deemedType: "과점주주", deemedTaxBase: null,
      };
    }
    if (form.deemedMajorIsFoundingShare) {
      return {
        acquisitionValue: null, standardValue: null, houseCountAfter: null,
        isRegulated: false, isCorporation: false,
        estimatedBaseRate: "비과세 (설립 시 취득, §7⑤)",
        deemedType: "과점주주", deemedTaxBase: null,
      };
    }
    const corpVal = parseAmount(form.deemedMajorCorporateAssetValue ?? "") ?? 0;
    const prevR   = parseFloat(form.deemedMajorPrevShareRatio ?? "0") / 100;
    const newR    = parseFloat(form.deemedMajorNewShareRatio  ?? "0") / 100;
    /**
     * 🔴 과세 지분율은 **엔진 leaf**로 낸다. 종전 `Math.max(0, newR − prevR)`는 손으로 적은
     *    사본이라 §7⑤의 「**최초 과점주주는 취득 후 전체 지분율**」 규칙이 빠져 있었다
     *    (30%→60%이면 엔진 60% vs 사이드바 30% — 과세표준이 절반으로 표시됐다).
     */
    const taxableRatio = assessMajorShareholder({
      corporateAssetValue: corpVal,
      prevShareRatio: prevR,
      newShareRatio: newR,
      isListed: false,
      isFoundingShare: false,
    }).taxableRatio;

    // §15② 단서 물건별 구분 — 버킷 합계가 과세표준·세액이 된다(단일 세율 없음)
    if (form.deemedMajorUseBuckets) {
      const rows = form.deemedMajorAssetBuckets ?? [];
      let base = 0;
      let tax = 0;
      for (const r of rows) {
        const b = Math.floor((parseAmount(r.bookValue) ?? 0) * taxableRatio);
        base += b;
        tax += Math.floor(b * deemedProvisoRate(r.proviso));
      }
      return {
        acquisitionValue: null, standardValue: null, houseCountAfter: null,
        isRegulated: false, isCorporation: false,
        estimatedBaseRate: base > 0 ? `물건별 ${rows.length}건 (§15② 단서)` : null,
        deemedType: "과점주주",
        deemedTaxBase: base > 0 ? base : null,
        deemedTax: tax > 0 ? tax : undefined,
      };
    }

    const deemedBase = corpVal > 0 && taxableRatio > 0
      ? Math.floor(corpVal * taxableRatio)
      : null;
    const rate = deemedBasicRate(form);
    return {
      acquisitionValue: null, standardValue: null, houseCountAfter: null,
      isRegulated: false, isCorporation: false,
      estimatedBaseRate: deemedBase ? `${pct(rate)} (간주취득)` : null,
      deemedType: "과점주주", deemedTaxBase: deemedBase, deemedRate: rate,
    };
  }

  if (isDeemedLand) {
    const prevSv = parseAmount(form.deemedLandPrevStandardValue ?? "") ?? 0;
    const newSv  = parseAmount(form.deemedLandNewStandardValue  ?? "") ?? 0;
    // §10의6①1호 본칙(사실상취득가격)이 켜져 있으면 그 값이 과세표준이다 — 차액이 아니다.
    const actualPrice = parseAmount(form.deemedLandActualPrice ?? "") ?? 0;
    const deemedBase =
      form.deemedLandActualPriceKnown === true
        ? (actualPrice > 0 ? actualPrice : null)
        : (newSv > prevSv ? newSv - prevSv : null);
    const rate = deemedBasicRate(form);
    return {
      acquisitionValue: null, standardValue: null, houseCountAfter: null,
      isRegulated: false, isCorporation: false,
      estimatedBaseRate: deemedBase ? `${pct(rate)} (간주취득)` : null,
      deemedType: "지목변경", deemedTaxBase: deemedBase, deemedRate: rate,
    };
  }

  if (isDeemedReno) {
    const prevSv = parseAmount(form.deemedRenovationPrevStandardValue ?? "") ?? 0;
    const newSv  = parseAmount(form.deemedRenovationNewStandardValue  ?? "") ?? 0;
    const deemedBase = newSv > prevSv ? newSv - prevSv : null;
    // 개수도 §15②1호로 지목변경·과점주주와 동일한 중과기준세율 2%다
    // (2.8%는 **면적이 증가하는** 개수의 증가분에만 §11③으로 붙는다 — anchor AT-DEEMED-R01)
    const rate = deemedBasicRate(form);
    return {
      acquisitionValue: null, standardValue: null, houseCountAfter: null,
      isRegulated: false, isCorporation: false,
      estimatedBaseRate: deemedBase ? `${pct(rate)} (간주취득)` : null,
      deemedType: "건물 개수", deemedTaxBase: deemedBase, deemedRate: rate,
    };
  }

  // ─── 일반 취득 ───
  const isOriginal = ["new_construction", "extension", "reconstruction", "reclamation"].includes(form.acquisitionCause);
  const isBurdened = form.acquisitionCause === "burdened_gift";

  // ─── 연부취득 분기 ───
  if (
    form.acquisitionCause === "purchase" &&
    form.isInstallmentAcquisition &&
    Array.isArray(form.installments) &&
    form.installments.length > 0
  ) {
    const installmentTotal = form.installments.reduce(
      (s, p) => s + (parseAmount(p.amount) ?? 0), 0
    );
    const acqValue = installmentTotal > 0 ? installmentTotal : null;
    const stdValue = parseAmount(form.standardValue) || null;

    // 예상 세율 (주택 유상거래 기준) — 엔진 단일 진실
    let estimatedBaseRate: string | null = null;
    if (form.propertyType === "housing" && acqValue) {
      const houseCount = resolveFormHouseCount(form); // U4 — 보유 주택 목록이 있으면 자동 산정 값
      const preDate = pre17473AcquisitionDate(form);
      estimatedBaseRate = preDate
        ? estimatePre17473HousingRateLabel(form, housingRateBasisOf(form, acqValue), houseCount, preDate)
        : estimateHousingRateLabel(
            housingRateBasisOf(form, acqValue),
            houseCount,
            form.isRegulatedArea,
            isCorporateHouseAcquirer(form.acquiredBy),
            isPre16855HousingRateForm(form, housingRateBasisOf(form, acqValue)),
            isSection28_2Excluded(form, acqValue),
            specialStandardRateLabel(form),
            isBuildingOwnerLand(form),
          );
    } else {
      estimatedBaseRate = estimateNonHousingRateLabel(form, acqValue ?? 0);
    }

    estimatedBaseRate = surcharge13RateLabel(form) ?? estimatedBaseRate;

    return {
      acquisitionValue: acqValue,
      standardValue: stdValue,
      houseCountAfter: form.propertyType === "housing"
        ? resolveFormHouseCount(form)
        : null,
      isRegulated: form.isRegulatedArea,
      isCorporation: form.acquiredBy === "corporation",
      estimatedBaseRate,
      isInstallment: true,
      installmentCount: form.installments.length,
    };
  }

  let rawValue = 0;
  if (isBurdened) {
    rawValue = usesMarketValueInput(form) ? parseAmount(form.marketValue) : parseAmount(form.standardValue);
  } else if (isOriginal) {
    rawValue = parseAmount(form.constructionCost) ?? 0;
  } else {
    rawValue = parseAmount(form.reportedPrice) ?? 0;
  }

  const acqValue = rawValue > 0 ? rawValue : null;
  const stdValue = parseAmount(form.standardValue) || null;
  const hcnt = resolveFormHouseCount(form); // U4 — 보유 주택 목록이 있으면 자동 산정 값

  // 대략적인 세율 미리보기 (주택 유상거래 기준) — 엔진 단일 진실
  let estimatedBaseRate: string | null = null;
  if (form.propertyType === "housing" && acqValue) {
    const preDate = pre17473AcquisitionDate(form);
    estimatedBaseRate = preDate
      ? estimatePre17473HousingRateLabel(form, housingRateBasisOf(form, acqValue), hcnt ?? 1, preDate)
      : estimateHousingRateLabel(
          housingRateBasisOf(form, acqValue),
          hcnt ?? 1,
          form.isRegulatedArea,
          isCorporateHouseAcquirer(form.acquiredBy),
          isPre16855HousingRateForm(form, housingRateBasisOf(form, acqValue)),
          isSection28_2Excluded(form, acqValue),
          specialStandardRateLabel(form),
          isBuildingOwnerLand(form),
        );
  } else {
    estimatedBaseRate = estimateNonHousingRateLabel(form, acqValue ?? 0);
  }
  // 주택의 무상·원시취득과 부담부증여(물건 무관 — 유상분·증여분)는 위 예상값 대신 엔진 값 — 세율특례 라벨(재산분할 등)은 종전대로
  const keepsSpecialLabel = !!acqValue && specialStandardRateLabel(form) !== null;
  estimatedBaseRate = (isNonOnerousHousing(form) || isBurdened) && !keepsSpecialLabel
    ? (engineRateLabel(form)?.label ?? null)
    : (surcharge13RateLabel(form) ?? estimatedBaseRate);
  // 배우자·직계존비속 매매가 전부·일부 증여로 계산되면 유상거래 예상 세율을 보이지 않는다(§7⑪ — 증여와 같은 처리)
  const familySale = formFamilySale(form);
  if (familySale && familySale.outcome !== "onerous") estimatedBaseRate = null;

  return {
    acquisitionValue: acqValue,
    standardValue: stdValue,
    houseCountAfter: form.propertyType === "housing" ? hcnt : null,
    isRegulated: form.isRegulatedArea,
    isCorporation: form.acquiredBy === "corporation",
    estimatedBaseRate,
  };
}

// ============================================================
// 사이드바 컴포넌트
// ============================================================

interface Props {
  form: FormState;
  currentStep: number;
  /**
   * 사용자가 가 본 가장 먼 단계 — 오류 표식의 범위.
   * 미지정 시 `currentStep`으로 본다(사이드바를 직접 렌더하는 테스트 편의).
   */
  maxVisitedStep?: number;
  onStepClick: (step: number) => void;
}

export function AcquisitionSidebar({
  form,
  currentStep,
  maxVisitedStep,
  onStepClick,
}: Props) {
  const visitedUpTo = Math.max(maxVisitedStep ?? currentStep, currentStep);
  const summary = useMemo(() => computeAcquisitionSummary(form), [form]);

  /*
    🔑 표식 규약은 F-5에서 정한 것을 따른다 — rose `!` = **차단 오류**(`WizardSidebar.tsx`).
       종전에는 위치 기반(`done/active/todo`)만 써서 **오류 표식이 아예 없었다**. 그래서
       ⑥으로 점프하면 필수가 빈 ①까지 «✓ 완료»로 떴다(실측 `"✓취득 정보"`).

    🔑 **건너뛰는 단계는 목록에 없다** — `visibleStepIndices`(이동·검증과 같은 단일 소스).

    🔴 **가 본 적 있는 단계까지만** 붙인다(`i <= visitedUpTo`). 주식 마법사와 같은 규약이다.
       종전에는 무효한 단계를 전부 붙였는데, 빈 폼 무효 단계가 ① 하나뿐이고 그게 `active`라
       **노이즈가 우연히 0이었을 뿐**이다. 조건부 필수가 걸리는 순간 드러난다 — ①에서
       연부취득 토글을 켜거나 간주취득(과점주주)을 고르면 ②「물건 상세」가 **즉시 rose**가
       된다(실측 「최소 2회차 이상」·「장부상 총가액을 입력하세요」). 사용자는 ②를 본 적도 없다.
  */
  const steps: WizardSidebarStep[] = visibleStepIndices(form).map((i) => ({
    label: stepLabel(form, i),
    status:
      i === currentStep
        ? "active"
        : i > visitedUpTo
          ? "todo"
          : validateStep(i, form) !== null
            ? "attention"
            : i < currentStep
              ? "done"
              : "todo",
    onClick: () => onStepClick(i),
  }));

  const summaryItems: WizardSidebarSummaryItem[] = [];

  // 간주취득 사이드바 요약
  if (summary.deemedType) {
    summaryItems.push({ label: "간주취득 유형", value: summary.deemedType });

    if (summary.estimatedBaseRate?.startsWith("비과세")) {
      summaryItems.push({ label: "판정", value: summary.estimatedBaseRate, highlight: true });
    } else if (
      summary.deemedTaxBase !== null &&
      summary.deemedTaxBase !== undefined &&
      summary.deemedTaxBase > 0 &&
      (summary.deemedRate !== undefined || summary.deemedTax !== undefined)
    ) {
      summaryItems.push({ label: "과세표준 (차액)", value: summary.deemedTaxBase });
      summaryItems.push({
        // 물건별 구분 모드는 행마다 세율이 갈려 단일 세율을 못 적는다
        label: summary.deemedRate !== undefined
          ? `예상 취득세 (${pct(summary.deemedRate)})`
          : "예상 취득세 (물건별)",
        value: summary.deemedTax ?? Math.floor(summary.deemedTaxBase * (summary.deemedRate ?? 0)),
        highlight: true,
      });
    }
  } else if (summary.isInstallment && summary.installmentCount) {
    // 연부취득 사이드바 요약
    summaryItems.push({ label: "취득 방식", value: `연부취득 (${ACQUISITION.INSTALLMENT})` });
    summaryItems.push({ label: "회차 수", value: `${summary.installmentCount}회차` });
    if (summary.acquisitionValue) {
      summaryItems.push({ label: "회차 합계", value: summary.acquisitionValue });
    }
    if (summary.standardValue) {
      summaryItems.push({ label: "시가표준액", value: summary.standardValue });
    }
    if (summary.houseCountAfter !== null) {
      summaryItems.push({ label: "취득 후 주택 수", value: `${summary.houseCountAfter}주택` });
    }
    if (summary.estimatedBaseRate && currentStep >= 2) {
      summaryItems.push({
        label: "예상 세율",
        value: summary.estimatedBaseRate,
        highlight: true,
      });
    }
  } else {
    // 일반 취득 사이드바 요약
    if (summary.acquisitionValue) {
      const causeLabel = form.acquisitionCause === "burdened_gift"
        ? "시가 (부담부증여)"
        : ["new_construction", "extension", "reconstruction", "reclamation"].includes(form.acquisitionCause)
        ? "공사비"
        : "취득가액";
      summaryItems.push({
        label: causeLabel,
        value: summary.acquisitionValue,
      });
    }

    if (summary.standardValue) {
      summaryItems.push({ label: "시가표준액", value: summary.standardValue });
    }

    if (summary.houseCountAfter !== null) {
      summaryItems.push({ label: "취득 후 주택 수", value: `${summary.houseCountAfter}주택` });
    }

    if (summary.estimatedBaseRate && currentStep >= 2) {
      summaryItems.push({
        label: "예상 세율",
        value: summary.estimatedBaseRate,
        highlight: true,
      });
    }
  }

  return (
    <WizardSidebar
      title="취득세 계산"
      steps={steps}
      summary={summaryItems.length > 0 ? summaryItems : undefined}
    />
  );
}
