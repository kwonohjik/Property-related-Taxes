/**
 * 중과 판정과 그에 따르는 고지 — `transfer-tax.ts`에서 분리(800줄 정책 · 동작 무변경).
 * 장기보유특별공제(STEP 4) 앞에서 돈다. 결과는 장특 배제와 정상 반환의 echo가 읽는다.
 */
import { resolveSurchargeApplication, noRosterSurchargeFallbackNotice } from "./transfer-tax-surcharge-predicate";
import { appurtenantCardHouseSurcharge, appurtenantCardSurchargeNotice } from "./appurtenant-card-surcharge";
import { appurtenantCardLaterLandNotice } from "./appurtenant-card-holding-start";
import { crisisOriginNotice } from "./multi-house-surcharge-crisis-origin";
import {
  landOnlyBuildingOwnerOtherHousehold,
  landOnlyOtherHouseholdRateNotice,
  landOnlyMergeDateAppliedNotice,
  LAND_ONLY_OTHER_HOUSEHOLD_SURCHARGE_NOTICE,
} from "./land-only-owner-household";
import {
  landOnlyMergeDateAppurtenantCardNotice,
  landOnlyOtherHouseholdAppurtenantCardNotice,
  landOnlyOtherHouseholdAppurtenantCardRateNotice,
} from "./land-only-appurtenant-card-notice";
import { hasNoMergeRosterInputPath } from "./one-house/roster-input-path";
import { MIXED_EXPROPRIATION_SURCHARGED_NOTICE } from "./surcharge-expropriation-5ho";
import { surchargeDateNotices } from "./transfer-tax-surcharge-date-notices";
import { mergeRentalCarveoutSurchargeNotice } from "./one-house/merge-rental-carveout";
import { meetsOneHouseHoldingResidence } from "./transfer-tax-exemption";
import { burdenedGiftSurchargeSuspendedNotice } from "./burdened-gift-eligibility";
import type { runPreCalculationSteps, runSurchargeAndLandSteps } from "./transfer-tax-precalc";
import type { ParsedRates } from "./transfer-tax-helpers";
import type { TransferTaxInput } from "./types/transfer.types";

type SurchargeAndLand = ReturnType<typeof runSurchargeAndLandSteps>;

export function runSurchargeJudgmentStep(args: {
  input: TransferTaxInput;
  effectiveInput: TransferTaxInput;
  parsedRates: ParsedRates;
  multiHouseSurchargeResult: SurchargeAndLand["multiHouseSurchargeResult"];
  expropriation5ho: SurchargeAndLand["surchargeExclusionByReduction"]["expropriation5ho"];
  transferBurdenedGiftBreakdown: ReturnType<typeof runPreCalculationSteps>["transferBurdenedGiftBreakdown"];
  warnings: string[];
}) {
  const { input, effectiveInput, parsedRates, multiHouseSurchargeResult, expropriation5ho, transferBurdenedGiftBreakdown, warnings } = args;
  // 중과세 여부 판단 (장기보유공제·세액 결정에 공통 사용)
  // houses[] 제공 시: determineMultiHouseSurcharge 결과 사용
  // 미제공 시: householdHousingCount + isRegulatedArea 플래그 기반 (하위 호환)
  // 입력 참조는 effectiveInput으로 통일 — 최종 파생 입력(carryover·부담부·NBL·상업용 반영).
  // 현재 8필드(propertyType·지역·주택수·1주택·거주·기본공제)는 파생 STEP이 불변이라 동치이나,
  // 향후 파생 STEP이 주택수·지역을 바꿔도 silent 오류가 없도록 effectiveInput 고정.
  // 술어는 `transfer-tax-surcharge-predicate.ts` **단일 소스**다 — 종전에는 이 자리와
  // `calcTax`(rate-calc)에 같은 판정이 복제돼 있었고, 두 복제본 모두 `redevelopment_apt`를
  // 빠뜨려 재개발 신축주택에 중과가 통째로 미적용됐다(§104⑦·영 §167의3①12의2).
  const surchargeArgs = {
    propertyType: effectiveInput.propertyType,
    isRegulatedArea: effectiveInput.isRegulatedArea,
    householdHousingCount: effectiveInput.householdHousingCount,
    presaleRights: effectiveInput.presaleRights, // fallback 전용 — 명부 없이 보낸 권리를 주택 수에 더한다
    undatedRightCount: effectiveInput.undatedRightCount, // SR1225-36 — 개수만 받은 권리(fallback 전용)
    transferDate: input.transferDate,
    // 리터럴이라 반사실 플래그·소유 사실·fallback 사실을 명시 전달한다 — 빠지면 장특 축만 중과로 남는다(MH-P9).
    forceNoMultiHouseSurcharge: effectiveInput.forceNoMultiHouseSurcharge,
    selfOwns: effectiveInput.selfOwns,
    buildingOwnerSameHousehold: effectiveInput.buildingOwnerSameHousehold,
    oneHouseUnitRole: effectiveInput.oneHouseUnitRole,
    appurtenantHouseVerdict: effectiveInput.appurtenantHouseVerdict,
    acquisitionDate: effectiveInput.acquisitionDate, surchargeExcludedByReduction: effectiveInput.surchargeExcludedByReduction, // fallback 전용 — US-08 위기취득 · US-38 감면주택
    // fallback 전용 — 위기 취득 특례의 취득 경위 배제(집행기준 104-0-10): 같은 세대원 증여·상속 사실. 빠지면 경위가 없는 것으로 읽혀 특례가 남는다.
    acquisitionCause: effectiveInput.acquisitionCause, decedentSameHouseholdBeforeInheritance: effectiveInput.decedentSameHouseholdBeforeInheritance, giftHouseholdBasis: effectiveInput.giftHouseholdBasis, giftDonorHouseholdAtGift: effectiveInput.giftDonorHouseholdAtGift,
    // MHS2612-MS-20 — 재개발 완공APT는 `:183`이 먼저 반환해 닿지 않는다. 3중 패턴을 눈에 보이게 두 칸을 방어적으로 더한다(빠지면 본문 취득일로 센다).
    redevelopment: effectiveInput.redevelopment, carryoverHoldingStartDate: effectiveInput.carryoverHoldingStartDate,
    filedFrom2027: effectiveInput.filedFrom2027, surchargeReliefHouse: effectiveInput.surchargeReliefHouse, // §104⑧ 완화 대상 답
  };
  const surchargeApplication = resolveSurchargeApplication(surchargeArgs, multiHouseSurchargeResult, parsedRates.surchargeSpecialRules);
  const { isSurchargeCase, isSuspended: suspendedResult } = surchargeApplication;
  // 토지만 본인 × 다른 세대 — 그 조건을 뺀 판정이 중과였을 때만 배제 사실을 고지한다.
  if (landOnlyBuildingOwnerOtherHousehold(effectiveInput) && resolveSurchargeApplication({ ...surchargeArgs, selfOwns: undefined }, multiHouseSurchargeResult, parsedRates.surchargeSpecialRules).isSurchargeApplied) warnings.push(LAND_ONLY_OTHER_HOUSEHOLD_SURCHARGE_NOTICE);
  for (const n of [landOnlyOtherHouseholdRateNotice(effectiveInput), landOnlyMergeDateAppliedNotice(effectiveInput), landOnlyOtherHouseholdAppurtenantCardNotice(effectiveInput), landOnlyMergeDateAppurtenantCardNotice(effectiveInput), landOnlyOtherHouseholdAppurtenantCardRateNotice(effectiveInput), appurtenantCardSurchargeNotice(effectiveInput), appurtenantCardLaterLandNotice(effectiveInput)]) if (n) warnings.push(n);
  // 명부 없이 원시 플래그로 중과를 건 경우 — 다른 주택이 각 호에 해당하면 결론이 바뀔 수 있다(확인 필요).
  const surchargeFallbackNotice = noRosterSurchargeFallbackNotice({
    houses: effectiveInput.houses, rosterInputUnavailable: hasNoMergeRosterInputPath(effectiveInput), rosterOnPrimaryAsset: effectiveInput.rosterOnPrimaryAsset, // SR1225-79
    householdHousingCount: effectiveInput.householdHousingCount,
    presaleRights: effectiveInput.presaleRights,
    undatedRightCount: effectiveInput.undatedRightCount, // SR1225-36
    acquisitionCause: effectiveInput.acquisitionCause, acquisitionDate: effectiveInput.acquisitionDate, transferDate: effectiveInput.transferDate, // SR1225-88
    multiHouseSurchargeResult,
    // 부수토지 카드는 짝 주택의 판정을 따른 것이라 «목록 없이 원시 플래그로 걸었다»는 고지는 주 카드 몫이다(같은 문안 중복 방지).
    isSurchargeApplied: isSurchargeCase && !suspendedResult && !appurtenantCardHouseSurcharge(effectiveInput),
  });
  if (surchargeFallbackNotice) warnings.push(surchargeFallbackNotice);
  // SR1225-60 — §77 혼합 보상이라 5호로 잇지 않은 채 중과가 남았다(명부 유무 공통 · 부수토지 카드는 주 카드 몫)
  if (expropriation5ho === "mixed" && isSurchargeCase && !suspendedResult && !appurtenantCardHouseSurcharge(effectiveInput)) warnings.push(MIXED_EXPROPRIATION_SURCHARGED_NOTICE);
  // 위기 취득 특례의 취득 경위 배제(집행기준 104-0-9·10) — 정밀 경로는 `determineMultiHouseSurcharge`가 이미 같은 문장을 `warnings`에 실었다(여기서 다시 싣지 않는다).
  if (!multiHouseSurchargeResult && surchargeApplication.crisisOriginBar && surchargeApplication.isRateSurchargeApplied) {
    warnings.push(crisisOriginNotice(surchargeApplication.crisisOriginBar));
  }
  warnings.push(...surchargeDateNotices(effectiveInput, { isSurchargeCase, isSuspended: suspendedResult })); // SR1225-51 · 94 — 토지 · 건물 날짜 · 원조합원 블록(세액 불변)
  if (effectiveInput.mergeRentalCarveout && surchargeApplication.isRateSurchargeApplied) {
    warnings.push(
      mergeRentalCarveoutSurchargeNotice(
        effectiveInput,
        multiHouseSurchargeResult?.effectiveHouseCount ?? effectiveInput.householdHousingCount,
        !!parsedRates.oneHouseSpecialRules && meetsOneHouseHoldingResidence(effectiveInput, parsedRates.oneHouseSpecialRules.one_house_exemption),
      ),
    );
  }
  // 부담부증여 × 다주택 중과 — 한시 배제가 실제로 적용된 결과에서만 고지한다(1h-G1-11)
  if (transferBurdenedGiftBreakdown && effectiveInput.propertyType === "housing" && isSurchargeCase && suspendedResult) {
    warnings.push(burdenedGiftSurchargeSuspendedNotice(surchargeApplication, effectiveInput.transferDate, multiHouseSurchargeResult?.surchargeSuspensionBasis));
  }

  return { surchargeApplication, isSurchargeCase, suspendedResult };
}
