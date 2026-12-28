/**
 * 취득세 결과 조립부 — `calcAcquisitionTaxOnce`의 계산이 끝난 뒤 계산 과정(steps)·상세 결과·반환 객체를 만든다.
 *
 * 800줄 정책 분리(2026-12-21, PR-0) — 동작 불변. 계산 로직은 `acquisition-tax.ts`에 그대로 두고
 * 이미 확정된 값만 받아 결과 객체로 모은다(순수 함수 · DB 호출 없음).
 */

import { buildSurchargeDetail } from "./acquisition-tax-helpers";
import { buildMainTaxSteps, buildDetailResults, resolveResultRateType, toHouseCountDetailResult } from "./acquisition-tax-steps";
import { dropUnselectedWarnings, markUnselected, type AppliedReduction } from "./acquisition-reduction-unselected";
import { describeBurdenedSurcharge, type BurdenedGiftComputation } from "./acquisition-tax-burdened";
import { withOutrankedPre17473Exception, type resolveTransitional17473, type resolvePre17473Rate } from "./acquisition-surcharge/transitional-17473";
import { FAMILY_SALE_SPLIT_LABEL } from "./acquisition-family-sale";
import type { selectAcquisitionReduction } from "./acquisition-reduction-select";
import type { determineAcquisitionTiming } from "./acquisition-timing";
import type { resolveHousingRateEra } from "./acquisition-housing-rate-era";
import type { AcquisitionTaxResult, AcquisitionCalculationStep, BurdenedGiftBreakdown } from "./types/acquisition.types";
import type { HouseCountResult } from "./house-count/types";

type StepsArg = Parameters<typeof buildMainTaxSteps>[0];
type DetailArg = Parameters<typeof buildDetailResults>[0];

export interface AcquisitionResultContext
  extends Pick<
    StepsArg,
    | "input" | "effectiveInput" | "taxBaseResult" | "taxBase" | "basicRateDecision" | "corpSurchargeResult"
    | "surchargeDecision" | "specialRateResult" | "shareRateBasis" | "houseLand" | "finalRate" | "acquisitionTax"
    | "ruralSpecialTax" | "additional" | "totalTax" | "surchargeTypeForEdu"
  >,
    Pick<DetailArg, "specialRateType" | "selfCultivResult"> {
  targetDate: string;
  steps: AcquisitionCalculationStep[];
  warnings: string[];
  legalBasis: string[];
  reduction: ReturnType<typeof selectAcquisitionReduction>;
  timingResult: ReturnType<typeof determineAcquisitionTiming>;
  housingRateEra: ReturnType<typeof resolveHousingRateEra>;
  transitional17473: ReturnType<typeof resolveTransitional17473>;
  pre17473: ReturnType<typeof resolvePre17473Rate> | undefined;
  resolvedHouseCount: number;
  houseCountDetail: HouseCountResult | undefined;
  deemedDetailResult: AcquisitionTaxResult["deemedDetail"];
  burdenedGiftBreakdown: BurdenedGiftBreakdown | undefined;
  burdenedParts: BurdenedGiftComputation["parts"] | undefined;
  burdenedLuxury: BurdenedGiftComputation["luxury"];
  burdenedCorp: BurdenedGiftComputation["corp"];
  /** 농특세 서민주택 판정 echo(`resolveNatHousingScope`) — 감면 비율 적용 여부는 여기서 채운다 */
  natHousingEcho?: AcquisitionTaxResult["natHousingScope"];
  /** 배우자·직계존비속 매매(§7⑪)의 처리 */
  familySaleOutcome?: AcquisitionTaxResult["familySaleOutcome"];
}

export function assembleAcquisitionResult(ctx: AcquisitionResultContext): AcquisitionTaxResult {
  const {
    input, effectiveInput, targetDate, steps, warnings, legalBasis, taxBaseResult, taxBase, basicRateDecision,
    corpSurchargeResult, surchargeDecision, specialRateResult, specialRateType, selfCultivResult, shareRateBasis, houseLand,
    finalRate, acquisitionTax, ruralSpecialTax, additional, totalTax, surchargeTypeForEdu, reduction, timingResult,
    housingRateEra, transitional17473, pre17473, resolvedHouseCount, houseCountDetail, deemedDetailResult,
    burdenedGiftBreakdown, burdenedParts, burdenedLuxury, burdenedCorp, natHousingEcho, familySaleOutcome,
  } = ctx;
  const { reductionAmount, reductionType, bestReduction, reductionSurtax, totalTaxAfterReduction, stacked } = reduction;
  // ── 계산 과정 정리 · P2 상세 결과 구성 (결과 UI 상세 표시용 — acquisition-tax-steps.ts) ──
  steps.push(...buildMainTaxSteps({
    input, effectiveInput, taxBaseResult, taxBase, basicRateDecision, corpSurchargeResult, surchargeDecision,
    specialRateResult, shareRateBasis, houseLand, finalRate, acquisitionTax, ruralSpecialTax, additional, totalTax,
    surchargeTypeForEdu, reductionAmount, reductionType, bestReduction, totalTaxAfterReduction,
    reductionSurtax, selfCultivationShare: bestReduction.eligibleAreaShare, stacked,
    burdened: burdenedGiftBreakdown && burdenedParts ? { breakdown: burdenedGiftBreakdown, parts: burdenedParts } : undefined,
    natHousing: natHousingEcho,
  }));
  // V-3: 부담부증여는 유상분(§13의2①)·무상분(§13의2②)을 따로 중과 판정한다 — 분리 전 단일 판정
  // (`surchargeDecision`)은 전체를 무상취득으로 보아 「중과 아님」이 된다. 부분 중 하나라도 중과면 최상위에 싣는다.
  const burdenedSurchargeReason = describeBurdenedSurcharge(burdenedGiftBreakdown, pre17473 !== undefined, burdenedLuxury, burdenedCorp, familySaleOutcome ? FAMILY_SALE_SPLIT_LABEL : undefined);

  const { specialRateDetail, corpSurchargeDetail: wholeCorpSurchargeDetail, selfCultivationReductionDetail } = buildDetailResults({
    input, specialRateType, specialRateResult, basicRateDecision, corpSurchargeResult, selfCultivResult,
  });
  // 부담부증여 분리 계산이면 법인 중과 카드(세율 하나 — 「기본세율 → 중과세율」)를 싣지 않는다: 유상분·무상분
  //   표준세율이 달라 중과세율도 둘이다(V-3 — 세율 하나를 전제로 한 카드는 숨긴다). 부분별 세율은 중과 사유·계산 과정에 있다.
  const corpSurchargeDetail = burdenedGiftBreakdown ? undefined : wholeCorpSurchargeDetail;
  // §180 본문 큰 1건에서 진 감면의 상세는 「미적용」(AR-08) — 1차 감면 경쟁(§73·§74·§92)의 진 쪽은 선택 단계가 이미 표시
  const applied: AppliedReduction = {
    types: [reductionAmount > 0 ? reductionType : undefined, stacked?.reduction.type],
    winner: stacked ? { type: stacked.reduction.type, amount: stacked.reduction.amount } : reductionType ? { type: reductionType, amount: reductionAmount } : undefined,
    firstHomeLift: reduction.firstHomeLifted,
    primary: reduction.primaryType,
    primaryRemaining: reduction.primaryRemaining,
  };

  return {
    propertyType: input.propertyType,
    acquisitionCause: input.acquisitionCause,
    acquisitionValue: taxBase,
    ...(shareRateBasis !== undefined ? { housingShareRateBasis: shareRateBasis } : {}),
    ...(houseLand?.rateBasis !== undefined ? { isHouseLandRateBasis: true } : {}),

    taxBase,
    taxBaseMethod: taxBaseResult.method,

    appliedRate: finalRate,
    rateType: resolveResultRateType({ input, basicRateDecision, corpSurchargeResult, surchargeDecision }),
    isSurcharged: corpSurchargeResult.isSurcharged || surchargeDecision.isSurcharged || !!burdenedSurchargeReason,
    surchargeReason: burdenedLuxury || burdenedCorp
      ? burdenedSurchargeReason
      : corpSurchargeResult.isSurcharged
      ? corpSurchargeResult.reason
      : surchargeDecision.surchargeReason ?? burdenedSurchargeReason,

    acquisitionTax,
    ruralSpecialTax,
    localEducationTax: additional.localEducationTax,
    totalTax,

    reductionType,
    reductionAmount,
    localEducationTaxReduction: reductionSurtax.localEducationTaxReduction || undefined,
    ruralSpecialTaxOnReduction: reductionSurtax.ruralSpecialTaxOnReduction || undefined,
    ruralSpecialTaxReduction: reductionSurtax.ruralSpecialTaxReduction || undefined,
    totalTaxAfterReduction,

    // P1 중과 판정 상세 결과
    surchargeDetail: buildSurchargeDetail(withOutrankedPre17473Exception(surchargeDecision, pre17473?.exception, corpSurchargeResult, finalRate), resolvedHouseCount),

    // P2 상세 결과
    specialRateDetail,
    corpSurchargeDetail,
    selfCultivationReductionDetail: markUnselected(selfCultivationReductionDetail, "self_cultivation", applied),
    privateRentalDetail: markUnselected(reduction.privateRentalDetail, "private_rental", applied),
    replacementDetail: markUnselected(reduction.replacementDetail, "replacement", applied),
    urbanRedevDetail: markUnselected(reduction.urbanRedevDetail, "urban_redev", applied),
    agriFacilityDetail: markUnselected(reduction.agriFacilityDetail, "agri_facility", applied),
    returnFarmerDetail: markUnselected(reduction.returnFarmerDetail, "return_farmer", applied),
    seominHouseDetail: markUnselected(reduction.seominHouseDetail, "seomin_house", applied),
    veteranLoanDetail: markUnselected(reduction.veteranLoanDetail, "veteran_loan", applied),
    popDeclineDetail: markUnselected(reduction.popDeclineDetail, "population_decline", applied),
    unsoldAptDetail: markUnselected(reduction.unsoldAptDetail, "unsold_apt", applied),
    ruralHousingDetail: markUnselected(reduction.ruralHousingDetail, "rural_housing", applied),
    vacantHouseDetail: markUnselected(reduction.vacantHouseDetail, "vacant_house", applied),
    knowledgeCenterDetail: markUnselected(reduction.knowledgeCenterDetail, "knowledge_center", applied),
    startupDetail: markUnselected(reduction.startupDetail, "startup", applied),
    factoryRelocDetail: markUnselected(reduction.factoryRelocDetail, "factory_relocation", applied),
    calamityDetail: reduction.calamityDetail,
    stackedReduction: stacked?.reduction,

    // 농특세 서민주택 판정 echo — 산식은 바뀌지 않고 화면·PDF가 읽기만 한다
    ...(natHousingEcho
      ? { natHousingScope: natHousingEcho.mode === "partial" ? { ...natHousingEcho, reductionShareApplied: reductionSurtax.natHousingShareApplied === true } : natHousingEcho }
      : {}),

    // 간주취득 판정 상세
    deemedDetail: deemedDetailResult,

    // P3 주택 수 자동 산정 결과
    houseCountDetail: toHouseCountDetailResult(houseCountDetail),

    burdenedGiftBreakdown,
    ...(familySaleOutcome ? { familySaleOutcome } : {}),
    pre17473Regime: pre17473 ? transitional17473.regime : undefined,
    housingRateEra: housingRateEra.era,

    installmentFilingSchedule: timingResult.filingSchedule,

    acquisitionDate: timingResult.acquisitionDate,
    filingDeadline: timingResult.filingDeadline,

    isExempt: false,

    steps,

    appliedLawDate: targetDate,
    // 중복 제거 · §180에서 진 감면의 판정 고지(「○○ 적용 — … 추징」)는 뺀다(AR-08 후속)
    warnings: dropUnselectedWarnings([...new Set(warnings)], applied, reduction.sourceWarnings, {
      self_cultivation: selfCultivationReductionDetail, private_rental: reduction.privateRentalDetail, replacement: reduction.replacementDetail,
      urban_redev: reduction.urbanRedevDetail, agri_facility: reduction.agriFacilityDetail, return_farmer: reduction.returnFarmerDetail,
      seomin_house: reduction.seominHouseDetail, veteran_loan: reduction.veteranLoanDetail,
      population_decline: reduction.popDeclineDetail, unsold_apt: reduction.unsoldAptDetail,
      rural_housing: reduction.ruralHousingDetail, vacant_house: reduction.vacantHouseDetail,
      knowledge_center: reduction.knowledgeCenterDetail, startup: reduction.startupDetail, factory_relocation: reduction.factoryRelocDetail,
    }),
    legalBasis: [...new Set(legalBasis)],
  };
}
