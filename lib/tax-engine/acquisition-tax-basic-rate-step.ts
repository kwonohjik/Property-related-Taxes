/**
 * 취득세 Step 5 — 기본세율 결정 (지분 주택 구간 가액 · §11①8호 연혁 · 공유물분할/합병·분할/부속토지 표준세율)
 *
 * `acquisition-tax.ts`에서 분리(800줄 정책). `warnings`·`legalBasis`에 이어 붙인다.
 */
import { nonRealtyNotices, isRealtyProperty } from "./acquisition-non-realty-rate";
import { resolveHousingRateEra } from "./acquisition-housing-rate-era";
import { decideTaxRate, housingShareRateBasis, housingShareRateBasisWarning, isNonprofitBusinessOperatorInput } from "./acquisition-tax-rate";
import type { determineTaxBase } from "./acquisition-tax-base";
import type { resolveMergerDivisionRate } from "./acquisition-merger-division";
import { ACQUISITION_MERGER } from "./legal-codes/acquisition-merger";
import type { resolveHouseLandRate } from "./acquisition-house-land-rate";
import { ACQUISITION_HOUSE_LAND } from "./legal-codes/acquisition-house-land";
import { ACQUISITION, ACQUISITION_CONST } from "./legal-codes";
import type { AcquisitionTaxInput } from "./types/acquisition.types";

interface BasicRateStepArgs {
  input: AcquisitionTaxInput;
  effectiveInput: AcquisitionTaxInput;
  taxBaseResult: ReturnType<typeof determineTaxBase>;
  taxBase: number;
  acquisitionDate: string;
  merger: ReturnType<typeof resolveMergerDivisionRate>;
  houseLand: ReturnType<typeof resolveHouseLandRate>;
  isFamilySaleSplit: boolean;
  warnings: string[];
  legalBasis: string[];
}

export function resolveBasicRateStep(args: BasicRateStepArgs) {
  const { input, effectiveInput, taxBaseResult, taxBase, acquisitionDate, merger, houseLand, isFamilySaleSplit, warnings, legalBasis } = args;
  const rateBookType = merger?.rate !== undefined || houseLand?.buildingOwner ? "building" : effectiveInput.propertyType;

  // ── Step 5: 기본세율 결정 ──
  // P1-6 적용 시 effectiveInput.acquisitionCause = "gift"로 fallback되어 일반 무상취득 흐름.
  // §11①8호 후단 — 지분 취득 주택은 전체 주택의 취득당시가액(지분 가액 ÷ 지분율)으로 세율 판정 (교재 대조 T6)
  const shareRateBasis = houseLand ? houseLand.rateBasis : housingShareRateBasis({
    propertyType: rateBookType,
    acquisitionCause: isFamilySaleSplit ? "purchase" : effectiveInput.acquisitionCause,
    taxBase,
    acquisitionOwnershipShare: input.acquisitionOwnershipShare,
    acquisitionDate: acquisitionDate,
  });
  if (shareRateBasis !== undefined && !houseLand) {
    warnings.push(housingShareRateBasisWarning(shareRateBasis, input.acquisitionOwnershipShare ?? 1, effectiveInput.acquisitionCause));
    legalBasis.push(ACQUISITION.HOUSING_SHARE_RATE_BASIS);
  }
  // §11①8호 연혁 — 2020.1.1. 전 취득·법률 제16855호 부칙 제14조면 6억 초과 9억 이하 2% (PR-3)
  const housingRateEra = resolveHousingRateEra({
    propertyType: rateBookType,
    acquisitionCause: effectiveInput.acquisitionCause,
    acquisitionDate: acquisitionDate,
    rateBasisValue: shareRateBasis ?? taxBase,
    saleContractDate: input.saleContractDate,
    isApartmentPresaleContract: input.isApartmentPresaleContract,
  });
  warnings.push(...housingRateEra.warnings);
  legalBasis.push(...housingRateEra.legalBasis);
  // §11①8호 후단(지분 → 전체가액 기준)은 2015.7.24. 이후 취득분부터 — 그 전 지분 취득은 지분 가액으로 판정
  const shareBasisIfInForce = housingShareRateBasis({
    propertyType: rateBookType,
    acquisitionCause: isFamilySaleSplit ? "purchase" : effectiveInput.acquisitionCause,
    taxBase,
    acquisitionOwnershipShare: input.acquisitionOwnershipShare,
  });
  if (shareBasisIfInForce !== undefined && shareRateBasis === undefined && !houseLand) {
    warnings.push(
      `취득일(${acquisitionDate})이 2015.7.24. 전입니다 — 지분 취득 주택을 전체 주택 가액으로 세율 판정하는 §11①8호 후단은 ${ACQUISITION.HOUSING_SHARE_BASIS_13427_APPLICATION}에 따라 그 뒤 취득분부터라 지분 가액으로 판정했습니다.`
    );
    legalBasis.push(ACQUISITION.HOUSING_SHARE_BASIS_13427_APPLICATION);
  }
  const decidedBasicRate = decideTaxRate({
    propertyType: rateBookType,
    acquisitionCause: effectiveInput.acquisitionCause,
    acquisitionValue: taxBase,
    rateBasisValue: shareRateBasis,
    pre16855HousingRate: housingRateEra.era !== undefined,
    nonprofitBusinessOperator: isNonprofitBusinessOperatorInput(input),
    nonRealtyKind: input.nonRealtyKind,
  });
  // 공유물·합유물 분할(§15①4호)의 표준세율은 §11①5호·6호 1천분의 23 — 매매 표준세율(4% 등)이 아니다(사용자 결정 2026-12-24).
  // 부담부증여 분리 경로·간주취득은 §15① 특례를 적용하지 않으므로 그대로 둔다. 주택도 5호다 — §11①8호는 「제7호나목에도 불구하고」라
  // 7호나목만 밀어내고 5호를 밀어내지 않는다. §13의2도 적용하지 않는다(`acquisition-surcharge/co-ownership-split.ts`).
  const isCoSplitStandardRate = input.specialRateType === "co_ownership_split"
    && !(effectiveInput.acquisitionCause === "burdened_gift" && taxBaseResult.breakdown)
    && !effectiveInput.acquisitionCause.startsWith("deemed_")
    && isRealtyProperty(effectiveInput.propertyType); // §11①은 부동산 세율 — 그 밖의 물건은 §12①
  const rawBasicRateDecision = isCoSplitStandardRate
    ? { ...decidedBasicRate, appliedRate: ACQUISITION_CONST.CO_OWNERSHIP_SPLIT_RATE, rateType: "basic" as const, legalBasis: ACQUISITION.RATE_CO_OWNERSHIP_SPLIT }
    : merger?.rate !== undefined
      ? { ...decidedBasicRate, appliedRate: merger.rate, rateType: "basic" as const, legalBasis: ACQUISITION_MERGER.STANDARD_RATE }
      : houseLand?.buildingOwner
        ? { ...decidedBasicRate, legalBasis: ACQUISITION_HOUSE_LAND.BUILDING_OWNER_EXCLUSION }
        : decidedBasicRate;
  const nonRealty = nonRealtyNotices({ propertyType: effectiveInput.propertyType, acquisitionCause: effectiveInput.acquisitionCause, nonRealtyKind: input.nonRealtyKind });
  warnings.push(...nonRealty.warnings);
  legalBasis.push(...nonRealty.legalBasis);
  if (isCoSplitStandardRate) legalBasis.push(ACQUISITION.RATE_CO_OWNERSHIP_SPLIT, ACQUISITION.RATE_JOINT_OWNERSHIP_SPLIT);
  if (rawBasicRateDecision.legalBasis === ACQUISITION.NONPROFIT_GRATUITOUS_RATE) {
    legalBasis.push(ACQUISITION.NONPROFIT_GRATUITOUS_RATE, ACQUISITION.NONPROFIT_BUSINESS_SCOPE);
  }

  return { shareRateBasis, housingRateEra, rawBasicRateDecision, isCoSplitStandardRate };
}
