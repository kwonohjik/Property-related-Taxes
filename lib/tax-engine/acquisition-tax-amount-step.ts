/**
 * 취득세 Step 7 — 본세 산출 (과점주주 물건별 · 부담부증여 유상/무상 · 선형보간 · 단일 세율)
 *
 * `acquisition-tax.ts`에서 분리(800줄 정책). `warnings`·`legalBasis`에 이어 붙인다.
 */
import { applyRate } from "./tax-utils";
import { computeDeemedBucketResult } from "./acquisition-deemed-bucket-tax";
import { withDeemedRateBasis, type runDeemedAcquisitionStep } from "./acquisition-tax-helpers";
import type { determineTaxBase } from "./acquisition-tax-base";
import { calcLinearInterpolationTax, isNonprofitBusinessOperatorInput, type AdditionalTaxResult } from "./acquisition-tax-rate";
import type { assessSurcharge } from "./acquisition-tax-surcharge";
import { computeBurdenedGiftResult, burdenedPartNotices, type BurdenedGiftComputation } from "./acquisition-tax-burdened";
import { FAMILY_SALE_SPLIT_LABEL } from "./acquisition-family-sale";
import type { resolveHouseLandRate } from "./acquisition-house-land-rate";
import type { resolveNatHousingScope } from "./acquisition-nat-housing-scope";
import type { resolvePre17473Rate } from "./acquisition-surcharge/transitional-17473";
import type { assessCorpSurcharge } from "./acquisition-corp-surcharge";
import type { applySpecialRate } from "./acquisition-tax-rate-special";
import type { decideTaxRate } from "./acquisition-tax-rate";
import { ACQUISITION } from "./legal-codes";
import type { AcquisitionTaxInput, BurdenedGiftBreakdown } from "./types/acquisition.types";

type DeemedDetail = Extract<ReturnType<typeof runDeemedAcquisitionStep>, { kind: "continue" }>["deemedDetail"];

interface MainTaxStepArgs {
  input: AcquisitionTaxInput;
  effectiveInput: AcquisitionTaxInput;
  taxBaseResult: ReturnType<typeof determineTaxBase>;
  taxBase: number;
  shareRateBasis: number | undefined;
  resolvedHouseCount: number;
  acquisitionDate: string;
  effectiveCorpMetro: boolean | undefined;
  natHousingScope: ReturnType<typeof resolveNatHousingScope>["scope"];
  isFamilySaleSplit: boolean;
  pre17473: ReturnType<typeof resolvePre17473Rate> | undefined;
  houseLand: ReturnType<typeof resolveHouseLandRate>;
  surchargeDecision: ReturnType<typeof assessSurcharge>;
  basicRateDecision: ReturnType<typeof decideTaxRate>;
  specialRateResult: ReturnType<typeof applySpecialRate>;
  corpSurchargeResult: ReturnType<typeof assessCorpSurcharge>;
  finalRate: number;
  deemedDetail: DeemedDetail;
  warnings: string[];
  legalBasis: string[];
}

export function computeMainTaxStep(args: MainTaxStepArgs) {
  const {
    input, effectiveInput, taxBaseResult, taxBase, shareRateBasis, resolvedHouseCount, acquisitionDate,
    effectiveCorpMetro, natHousingScope, isFamilySaleSplit, pre17473, houseLand, surchargeDecision,
    basicRateDecision, specialRateResult, corpSurchargeResult, finalRate, warnings, legalBasis,
  } = args;
  let deemedDetailResult = args.deemedDetail;

  // ── Step 7: 세액 계산 ──
  let acquisitionTax: number;
  let burdenedGiftBreakdown: BurdenedGiftBreakdown | undefined;
  // [M5] 부담부증여는 부가세도 유상/무상 분리 계산 → 여기에 담아 아래 additional 대체
  let burdenedAdditional: AdditionalTaxResult | undefined;
  // 부담부증여 부분별 사치성·법인 중과 — 있으면 최상위 중과 사유를 부분별 서술로 바꾼다
  let burdenedLuxury: BurdenedGiftComputation["luxury"];
  let burdenedCorp: BurdenedGiftComputation["corp"];
  let burdenedParts: BurdenedGiftComputation["parts"] | undefined;
  // 과점주주 §15② 단서 물건별 구분 — 부담부증여와 같은 「분리 계산 후 합산」 구조
  let deemedBucketAdditional: AdditionalTaxResult | undefined;
  const deemedBuckets = deemedDetailResult?.buckets;

  // P1-6 적용 시 effectiveInput.acquisitionCause === "gift"로 변환되어 분기 미진입.
  if (deemedBuckets && deemedBuckets.length > 0) {
    /**
     * 과점주주 물건별 구분 — §15② 단서가 「취득**물건이**」 기준이라 버킷마다 세율이 갈린다.
     * 단일 세율(`finalRate`) 경로로는 「전부 10%」 or 「전부 2%」밖에 없어 둘 다 틀린다.
     * ④(`acquisition-tax-api.ts`)가 버킷 모드에서 `isLuxuryProperty`를 strip 하므로
     * 최상위 사치성 중과와 이중 적용되지 않는다.
     */
    const bucketResult = computeDeemedBucketResult(deemedBuckets, effectiveInput.propertyType, {
      acquisitionCause: effectiveInput.acquisitionCause,
      areaSqm: input.areaSqm,
      isRuralRegion: input.isRuralRegion,
      acquisitionDate: acquisitionDate,
    });
    warnings.push(...bucketResult.warnings);
    acquisitionTax = bucketResult.acquisitionTax;
    deemedBucketAdditional = bucketResult.additional;
    deemedDetailResult = { ...deemedDetailResult!, buckets: bucketResult.buckets };
  } else if (effectiveInput.acquisitionCause === "burdened_gift" && taxBaseResult.breakdown) {
    // 부담부증여: 유상/무상 분리 계산 (§13의2 중과 + 부가세 분리는 헬퍼에 위임)
    const bgResult = computeBurdenedGiftResult(
      input,
      taxBaseResult.breakdown,
      shareRateBasis ?? taxBase, // 세율 구간 판정 가액 — 지분·부속토지만 취득이면 전체 주택 가액
      resolvedHouseCount,
      acquisitionDate,
      effectiveCorpMetro === true,
      natHousingScope,
      isFamilySaleSplit ? { pre17473: pre17473 !== undefined } : undefined,
      houseLand,
    );
    acquisitionTax = bgResult.acquisitionTax;
    burdenedGiftBreakdown = bgResult.breakdown;
    burdenedAdditional = bgResult.additional; // [M5] 유상/무상 분리 부가세
    burdenedLuxury = bgResult.luxury;
    burdenedCorp = bgResult.corp;
    burdenedParts = bgResult.parts;
    if (burdenedLuxury) {
      // 분리 전 단일 판정(전체를 한 세율로 본 사치성 사유)은 실제 부분별 세율과 다르다 → 부분별 사유로 교체
      const wholeReasonAt = surchargeDecision.surchargeReason ? warnings.indexOf(surchargeDecision.surchargeReason) : -1;
      if (wholeReasonAt >= 0) warnings.splice(wholeReasonAt, 1);
    }
    const notices = burdenedPartNotices(bgResult, isFamilySaleSplit ? FAMILY_SALE_SPLIT_LABEL : undefined);
    warnings.push(...notices.warnings);
    legalBasis.push(...notices.legalBasis);
    if (isNonprofitBusinessOperatorInput(input) && bgResult.breakdown.gratuitousRate === 0.028) {
      legalBasis.push(ACQUISITION.NONPROFIT_GRATUITOUS_RATE, ACQUISITION.NONPROFIT_BUSINESS_SCOPE);
    }
  } else if (
    basicRateDecision.rateType === "linear_interpolation" &&
    !surchargeDecision.isSurcharged &&
    !specialRateResult.isApplied &&
    !corpSurchargeResult.isSurcharged
  ) {
    // 선형보간 구간 세액 (BigInt 계산) — 세율특례·법인중과 미적용 시에만
    acquisitionTax = calcLinearInterpolationTax(taxBase, shareRateBasis);
  } else {
    // 일반 세액: 과세표준 × 세율 (원 미만 절사) — 선형보간 세율 ± 중과·특례 가감은 double로 정수 경계
    // 바로 아래에 떨어져(0.0233 + 0.04 = 0.06329999…) `Math.floor` 곱이 1원 과소였다.
    acquisitionTax = applyRate(taxBase, finalRate);
  }

  // 간주취득 세율 근거 확정 (「지방세법」 §15② 본문/단서 — 실제 산출 세율에서 역으로 읽는다)
  deemedDetailResult = withDeemedRateBasis(deemedDetailResult, deemedBuckets, finalRate);

  return {
    acquisitionTax, burdenedGiftBreakdown, burdenedAdditional, burdenedLuxury, burdenedCorp, burdenedParts,
    deemedBucketAdditional, deemedDetailResult,
  };
}
