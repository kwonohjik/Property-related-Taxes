/**
 * 다주택 중과세 전담 순수 엔진 (Layer 2) — 메인 오케스트레이터
 *
 * DB 직접 호출 없음. 모든 규칙 데이터는 매개변수로 주입.
 *
 * 법적 근거:
 *   소득세법 §104 (세율), §152 (1세대 범위),
 *   소령 §167-3 (주택 수 산정), §167-3 ① 2호 (3주택+ 중과 배제 14가지),
 *   §167-10 (2주택 중과 배제 10가지),
 *   §155 ⑤ (혼인합가), §155 ⑦ (동거봉양), §167-11 (분양권 포함)
 *
 * 내부 헬퍼는 ./multi-house-surcharge-helpers.ts 로 분리.
 * 인구감소지역 상수는 ./data/population-decline-areas.ts 로 분리.
 */

import { inheritedPresaleRightHouseholdNotices } from "./presale-right-definition-date";
import { format } from "./utc-date";
import { resolvePopulationDeclineSecondHome } from "./multi-house-surcharge-12ho";
import { applyMarriageSubtraction } from "./multi-house-surcharge-marriage-subtraction";
import { marriageAnswerDecides } from "./multi-house-surcharge-spouse-notice";
import { spouseHoldingNotices } from "./multi-house-surcharge-spouse-notice";
import { rentalCancellationNotices } from "./rental-cancellation-deeming";
import { rental2hoNotices } from "./rental-2ho-notices";
import { addenda7DeemedCancellationNotices } from "./rental-cancellation-deeming";
import { separateHouseholdGiftNotices } from "./rental-cancellation-deeming";
import { afterDutyCancellationNotices } from "./multi-house-rental-after-duty";
import { crisisAcquisitionEcho } from "./multi-house-surcharge-holding-start";
import { holdingStartEcho } from "./multi-house-surcharge-holding-start";
import { holdingStartNotices } from "./multi-house-surcharge-holding-start";
import { redevHoldingNotices } from "./multi-house-surcharge-holding-start";
import { CRISIS_MEMBER_ORIGIN_DATE_SPLIT_NOTICE, CRISIS_SUCCESSOR_RIGHT_ORIGIN_NOTICE, crisisOriginNotice, judgeCrisisAcquisitionOfHouse } from "./multi-house-surcharge-crisis-origin";
import { CRISIS_CONTRIBUTION_UNSPECIFIED_NOTICE } from "./multi-house-surcharge-crisis-origin";
import { inheritedAsNonHouseNotice } from "./transfer-inheritance-exclusion";
import type { SurchargeSpecialRulesData } from "./schemas/rate-table.schema";
import { MULTI_HOUSE } from "./legal-codes";
import { CO_INHERITED_SELF_RULING } from "./legal-codes";
import { CO_INHERITED_SELF_PURCHASED_SHARE_NOTICE } from "./legal-codes";
import { isCoInheritedMinorShare } from "./multi-house-surcharge-co-inherited-self";
import { coInheritedSelfBasis } from "./multi-house-surcharge-co-inherited-self";
import { surchargeTransitionClause } from "./legal-codes";
import { formerEupMyeonOf } from "./multi-house-surcharge-region-criteria";
import { lowPriceSelfBasis } from "./surcharge-exclusion-basis";
import { twoRegimeBasis } from "./surcharge-exclusion-basis";
import { houseRightOtherHouseAnalogyBasis } from "./surcharge-exclusion-basis";
import { HOUSE_RIGHT_OTHER_HOUSE_ANALOGY_NOTICE } from "./surcharge-exclusion-basis";
import { isRegulatedByBjdCode } from "./data/regulated-areas";
import { REVERSE_DOUBLE_MERGE_NOTICE } from "./one-house/merge-deeming";
import { INHERITED_SPECIAL_OVERLAP_NOTICE } from "./one-house/overlap-notice";
import { inventoryDeemedSurchargeNotice } from "./one-house/overlap-notice";
import { rightsOnlyThreePlusNotice } from "./multi-house-surcharge-unverified-notices";
import { twelveHoSideHouseNotice } from "./multi-house-surcharge-unverified-notices";

// ============================================================
// 타입 정의 — 공개 타입은 ./types/multi-house-surcharge.types 로 분리
// ============================================================

import type {
  RentalHousingType,
  HouseInfo,
  PresaleRight,
  MultiHouseGracePeriodInput,
  MultiHouseSurchargeInput,
  ExcludedHouse,
  ExclusionReason,
  MultiHouseSurchargeResult,
  HouseCountExclusionRules,
  RegulatedAreaDesignation,
  RegulatedAreaInfo,
  RegulatedAreaHistory,
} from "./types/multi-house-surcharge.types";

// 하위 호환: "./multi-house-surcharge"에서 직접 타입을 import하던 기존 소비자들을 위해 재수출
export type {
  RentalHousingType,
  HouseInfo,
  PresaleRight,
  MultiHouseGracePeriodInput,
  MultiHouseSurchargeInput,
  ExcludedHouse,
  ExclusionReason,
  MultiHouseSurchargeResult,
  HouseCountExclusionRules,
  RegulatedAreaDesignation,
  RegulatedAreaInfo,
  RegulatedAreaHistory,
};

// ============================================================
// 헬퍼·상수 re-export (하위 호환)
// ============================================================

export {
  classifyRegionCriteriaByCode,
  isLongTermRentalHousingExempt,
  isAptTransferDeadlinePending,
  getRentalTypeLabel,
  isSmallNewHouseSpecial,
  isTaxIncentiveRentalHousingExempt,
  isTaxIncentiveRentalAptDeadlinePending,
  countEffectiveHouses,
  isGroupExcludable,
  getGroupExcludeReason,
  determineSurchargeExclusion,
  transitionExemptionMonths,
  civilMonthsDeadline,
} from "./multi-house-surcharge-helpers";

export {
  POPULATION_DECLINE_AREA_CODES,
  POPULATION_INTEREST_AREA_CODES,
  classifyPopulationDeclineArea,
} from "./data/population-decline-areas";

// ============================================================
// Step 1: 조정대상지역 시점 판단
// ============================================================

export function isRegulatedAreaAtDate(
  regionCode: string,
  referenceDate: Date,
  history: RegulatedAreaHistory,
): boolean {
  const region = history.regions.find((r) => r.code === regionCode);
  if (!region) return false;

  for (const designation of region.designations) {
    const designated = new Date(designation.designatedDate);
    const released = designation.releasedDate ? new Date(designation.releasedDate) : null;

    // 폐구간 포함 비교 — releasedDate = 마지막 규제일(효력발생일 −1). `<=` 유지.
    // (regulated-areas.ts findActiveDesignation과 동일 규약 — 두 경로 일치 보장.)
    if (referenceDate >= designated && (!released || referenceDate <= released)) {
      return true;
    }
  }
  return false;
}

// ============================================================
// 메인 함수: determineMultiHouseSurcharge
// ============================================================

import {
  countEffectiveHouses,
  isPresaleRightCounted,
  isExcludableForGeneralHouse,
  getGeneralHouseExcludeReason,
  isGroupExcludable,
  dutyPeriodPendingReason,
  DUTY_PERIOD_PENDING_WARNING,
  DUTY_PERIOD_PENDING_WARNING_HOUSE_RIGHT,
  soleGeneralDetail,
  determineSurchargeExclusion,
  resolveLowPriceLocalHouse,
  isLowPriceSmallHouseUndecidable,
  LOW_PRICE_SMALL_HOUSE_CAP,
  isLowPriceLocalHouseUndecidable,
  isUnavoidableReasonUndecidable,
  isAptTransferDeadlinePending,
  isTaxIncentiveRentalAptDeadlinePending,
  aptTransferDeadlineConfirmReasons,
  taxIncentiveRentalAptDeadlineConfirmReasons,
} from "./multi-house-surcharge-helpers";
import { TRANSFER_RENTAL_HOUSING } from "./legal-codes";
import { aptDeadlineConfirmNotice } from "./rental-article/rules";
import type { AptDeadlinePendingReason } from "./rental-article/rules";

/**
 * Q-3(3호) — §167조의3①3호 후단(대통령령 제36737호). ③ 조특법 감면대상장기임대주택이 후단 대상(매입·장기일반
 * 또는 단기 아파트, 도시형 생활주택 제외)인지 모르면 대상으로 보고 ⑪ 기한을 적용한다 — 후단은 3호를 「한정」할
 * 뿐이라 대상으로 보는 쪽이 불리 방향이다(사용자 결정 2026-10-04 — 모르는 채 유리하게 적용하면 가산세 부담).
 * 그 때문에 기한 경과로 3호가 불인정됐을 때만 싣는다. 모든 반환 경로가 공유하는 `warnings`에 싣는다
 * (성공 경로에서만 보이면 실패 사유가 가려진다 — feedback_success_only_breakdown_hides_failures).
 */
const TAX_INCENTIVE_RENTAL_APT_GATE_UNKNOWN_WARNING =
  `${TRANSFER_RENTAL_HOUSING.PIT_RD_167_3_11} · 같은 조 ①3호 후단 — 감면대상장기임대주택(조특법 §97·§97의2·§98)이 ` +
  "3호 후단 대상(매입 장기일반·단기 민간임대주택 중 아파트, 도시형 생활주택 제외)인지 확인하지 못해 대상으로 보고 " +
  "아파트 양도기한을 적용했습니다(기한 경과 → 3호 불인정). 후단 대상이 아니면(건설임대 · 그 밖의 등록 유형 · " +
  "도시형 생활주택) 이 기한 없이 3호가 적용됩니다 — 확인 필요.";

/**
 * 양도 주택에 법정동코드가 없어 직접 선택한 조정대상지역 여부(`isRegulatedArea`)로 판정했다 — 화면에 그대로 나가는 문장이라 필드명을 쓰지 않는다.
 * 판정 설명문 ①단계(`multi-house-surcharge-narrative-steps.ts`)가 같은 사실을 풀어 쓰므로 그쪽은 이 문장을 거르고 자기 문장을 싣는다.
 */
export const REGION_CODE_MISSING_WARNING =
  "양도 주택의 주소(법정동코드)가 입력되지 않아 조정대상지역 여부를 입력값으로 판정했습니다 — 주소를 입력하면 지정·해제 이력으로 판정합니다";

/** 이 주택이 ①~⑨ 배제가 아니라 §167의3④ 의제로만 10호 판정에서 빠지는가 */
function usesDutyPeriodPending(house: Parameters<typeof isGroupExcludable>[0], transferDate: Date): boolean {
  return !isGroupExcludable(house, transferDate) && dutyPeriodPendingReason(house, transferDate) !== null;
}

/**
 * 다주택 중과세 판정 메인 함수.
 *
 * @param input              세대 보유 주택 정보 + 양도 정보
 * @param houseCountRules    주택 수 산정 배제 규칙 (DB: transfer:special:house_count_exclusion)
 * @param regulatedAreaHistory  조정대상지역 이력, null 허용
 * @param suspensionRules    중과세 유예 규칙, null 허용
 * @param isRegulatedFallback   regionCode 미제공 시 사용할 조정대상지역 여부 플래그
 */
export function determineMultiHouseSurcharge(
  input: MultiHouseSurchargeInput,
  houseCountRules: HouseCountExclusionRules,
  regulatedAreaHistory: RegulatedAreaHistory | null,
  suspensionRules: SurchargeSpecialRulesData | null,
  isRegulatedFallback: boolean,
): MultiHouseSurchargeResult {
  const baseResult = computeMultiHouseSurcharge(
    input, houseCountRules, regulatedAreaHistory, suspensionRules, isRegulatedFallback,
  );
  // MHS2612-MS-15 — 새 취득 응답 기반 닫힘 사유가 결론을 가를 때만 문장을 내도록 `answerDecides`를 채운다.
  const decides = marriageAnswerDecides(input, baseResult, (alt) =>
    computeMultiHouseSurcharge(alt, houseCountRules, regulatedAreaHistory, suspensionRules, isRegulatedFallback),
  );
  const baseStatus = baseResult.marriageSubtractionStatus;
  const result: MultiHouseSurchargeResult =
    decides !== undefined && baseStatus?.state === "closed"
      ? { ...baseResult, marriageSubtractionStatus: { ...baseStatus, answerDecides: decides } }
      : baseResult;
  // §167의3⑨·§167의4⑤ 「양도일 현재 배우자 보유」 응답이 결론을 가를 때만 알린다(결정 #47) — 반사실 재계산은 위 함수를 그대로 다시 부른다.
  const notices = spouseHoldingNotices(input, result, (alt) =>
    computeMultiHouseSurcharge(alt, houseCountRules, regulatedAreaHistory, suspensionRules, isRegulatedFallback),
  );
  // §167의3①2호 단서 — 말소 사유(미선택·자진말소)가 결론을 가를 때만 알린다.
  const recompute = (alt: MultiHouseSurchargeInput) =>
    computeMultiHouseSurcharge(alt, houseCountRules, regulatedAreaHistory, suspensionRules, isRegulatedFallback);
  notices.push(...rentalCancellationNotices(input, result, recompute));
  notices.push(...rental2hoNotices(input, result, recompute)); // SR1225-01 · SR1225-02 등 — 장기임대주택 판정 확인 필요
  // Q-3 — 2020.8.18. 전 임대의무기간 종료(자동말소)는 부칙 제7조로 2020.8.18. 말소로 읽었다고 알린다.
  notices.push(...addenda7DeemedCancellationNotices(input));
  // S-4 — 별도세대 증여 전 말소된 임대주택을 장기임대주택에서 뺀 것이 결론을 가를 때만 알린다.
  notices.push(...separateHouseholdGiftNotices(input, result, recompute));
  // §6①3호 — 의무기간 후 말소 신청 주택을 다른 주택 양도에서 보지 않은 것 · 양도 주택 사유 선택이 결론을 가를 때만 알린다.
  notices.push(...afterDutyCancellationNotices(input, result, recompute));
  // MHS2612-MS-16·MS-24 — 12의2·구 12호 보유기간 기산일을 정하지 못한 행(상속 권리 완공 · 상가 출자 원조합원)이 결론을 가를 때만 알린다.
  notices.push(...holdingStartNotices(input, result, recompute));
  // MHS2612-MS-20 — 재개발 W1(#12 건물 취득일 기산)·W2(상가 출자 가능)·W3(주택 출자 위기 취득 판정일)이 결론을 가를 때만 알린다.
  notices.push(...redevHoldingNotices(input, result, recompute));
  // 위기 취득 특례의 취득 경위 배제(집행기준 104-0-9·10) — 세율 가산이 실제로 걸릴 때만(한시 유예 중이면 세액에 닿지 않는다) 근거 충돌과 확인 필요를 알린다.
  if (result.crisisOriginBar && result.surchargeApplicable) notices.push(crisisOriginNotice(result.crisisOriginBar));
  // 기산일·위기 취득 판정일 echo는 모든 반환에 붙인다(구 12호 10년 보유 배제 반환부 포함) — 반환부가 여럿이라 마지막 반환부에 붙이면 빠진다.
  const holdingStart = holdingStartEcho(input);
  const crisisAcquisition = crisisAcquisitionEcho(input, result);
  const echoed = holdingStart || crisisAcquisition ? { ...result, ...(holdingStart ? { holdingStart } : {}), ...(crisisAcquisition ? { crisisAcquisition } : {}) } : result;
  return notices.length > 0 ? { ...echoed, warnings: [...echoed.warnings, ...notices] } : echoed;
}

function computeMultiHouseSurcharge(
  input: MultiHouseSurchargeInput,
  houseCountRules: HouseCountExclusionRules,
  regulatedAreaHistory: RegulatedAreaHistory | null,
  suspensionRules: SurchargeSpecialRulesData | null,
  isRegulatedFallback: boolean,
): MultiHouseSurchargeResult {
  const warnings: string[] = [];

  // ⑪ 확인 필요 — 결과 분기 전에 먼저 싣는다(모든 반환 경로가 같은 warnings를 공유). 모름은 불리 적용(기한 경과)했고
  // 결론을 가른 경우만 싣는다: 3호 후단 대상 여부 모름 · 연장 사실 전무(NO_FACT) · 3호 인가·지정일 · 단서 모름
  // (2호·3호 후단 공용 문구, 중복 제거).
  if (input.houses.some((h) => isTaxIncentiveRentalAptDeadlinePending(h, input.transferDate))) {
    warnings.push(TAX_INCENTIVE_RENTAL_APT_GATE_UNKNOWN_WARNING);
  }
  const confirmReasons = new Set<AptDeadlinePendingReason>(
    input.houses.flatMap((h): AptDeadlinePendingReason[] => [
      ...(isAptTransferDeadlinePending(h, input.transferDate) ? (["NO_FACT"] as const) : []),
      ...aptTransferDeadlineConfirmReasons(h, input.transferDate),
      ...taxIncentiveRentalAptDeadlineConfirmReasons(h, input.transferDate),
    ]),
  );
  for (const r of confirmReasons) warnings.push(aptDeadlineConfirmNotice(r));

  // Step 1: 주택 수 산정 (effectiveHouseCount는 #2a ⑨ 차감으로 재할당 → let)
  const step1Count = countEffectiveHouses(
    input.houses,
    input.transferDate,
    input.presaleRights,
    houseCountRules,
    input.sellingHouseId, // SR1225-44 (A3-V8) — 경고 문구의 「양도 주택」 표기
  );
  let effectiveHouseCount = step1Count.count;
  const step1Excluded = step1Count.excluded;
  warnings.push(...step1Count.warnings);
  // 별도세대 상속 분양권 — 피상속인 취득일이 2021.1.1. 전인데 상속개시일로 산입했다(해석 미확보 · 확인 필요).
  const presaleStart = new Date(houseCountRules.presaleRightStartDate);
  warnings.push(
    ...inheritedPresaleRightHouseholdNotices(
      input.presaleRights.filter((r) => isPresaleRightCounted(r, presaleStart)),
      presaleStart,
    ),
  );

  const rawHouseCount = input.houses.length + input.presaleRights.length;

  // ── Step 1.5 (#2a·#2b): 혼인 합가 §167의3⑨/§167의4⑤ 배우자 주택·분양권 차감 (3↑ 전용) ──
  // §167의10②·§167의11③은 §167의3②~⑧·⑩만 준용(⑨ 미포함) → 차감은 3주택(+권) 전용.
  // 2주택(+권) 혼인은 §155⑤·§156의2/3(→§167의10①15호·§167의11①13호) 전면배제(배제2)로 처리.
  // MHS2612-MS-14·MS-13·MS-40·MS-55 — 혼인한 날 현재 수·단서·경로는 `applyMarriageSubtraction`(계산기 ⑤·⑧과 같은 게이트).
  const marriageStep = applyMarriageSubtraction(input, { effectiveHouseCount, excludedHouses: step1Excluded, presaleStart });
  effectiveHouseCount = marriageStep.effectiveHouseCount;
  const excludedHouses = marriageStep.excludedHouses;
  const marriageSubtractionApplied = marriageStep.marriageSubtractionApplied;
  const excludedPresaleRights = marriageStep.excludedPresaleRights;
  const marriageStatusEcho = marriageStep.status ? { marriageSubtractionStatus: marriageStep.status } : {};

  // F-1: 3주택에서 §155①(일시적 2주택)과 ④⑤가 겹쳐 의제가 서면 13호로 배제한다(아래 배제 1).
  //   중첩이 서지 않은 3주택 이상 합가는 종전대로 중과다 — 무엇이 빠졌는지 남긴다.
  //   E-14b — 비과세 주택 수가 2가 되어 합가 의제가 **단독으로** 선 경우(중과 주택 수만 3 이상)도 13호가 받는다.
  const mergeDeemed =
    input.deemedOneHouseBy155 === "marriage_merge_overlap" ||
    input.deemedOneHouseBy155 === "parental_care_merge_overlap" ||
    input.deemedOneHouseBy155 === "marriage_merge" ||
    input.deemedOneHouseBy155 === "parental_care_merge" ||
    input.deemedOneHouseBy155 === "double_merge";
  if (effectiveHouseCount >= 3 && !mergeDeemed && (input.marriageMerge || input.parentalCareMerge)) {
    // MHS2612-MS-55 — 배우자 보유 차감이 실제로 열렸을 때만 「응답을 따릅니다」를 붙인다(닫힌 창은 응답을 읽지 않는다). 근거는 결론을 정한 경로를 따른다(MS-40).
    const followRight = marriageStep.status?.state === "open" && marriageStep.status.path === "house_and_right";
    const followBasis = followRight ? MULTI_HOUSE.MARRIAGE_SUBTRACT_RIGHT_BASIS : MULTI_HOUSE.MARRIAGE_SUBTRACT_3HOUSE_BASIS;
    const followTarget = followRight ? "주택·조합원입주권·분양권 수" : "주택 수";
    warnings.push(
      `3주택 이상 세대의 혼인·동거봉양 합가 특례 — 일시적 2주택(§155①)과 겹쳐 1세대1주택 의제가 성립하는 경우에만 이 특례로 중과가 배제됩니다(${MULTI_HOUSE.MERGE_3HOUSE_OVERLAP_BASIS}). 이 계산에는 그 중첩이 성립하지 않았습니다.` +
        (marriageStep.status?.state === "open"
          ? ` 혼인 5년 안 양도의 배우자 보유 ${followTarget} 차감(${followBasis})은 이 특례와 별개이며 「양도일 현재 배우자 쪽 보유」 응답을 따릅니다`
          : ""),
    );
  }

  // Step 2: 조정대상지역 판단 (양도일 기준)
  // regionCode(법정동코드) 제공 시: isRegulatedByBjdCode로 정밀 판정 (정적 data 사용, DB 불필요).
  // regionCode 미제공 시: isRegulatedFallback(boolean) 유지 (회귀 0 보장).
  const sellingHouse = input.houses.find((h) => h.id === input.sellingHouseId);
  let isRegulatedAtTransfer = isRegulatedFallback;

  if (sellingHouse?.regionCode) {
    const transferDateStr = format(input.transferDate, "yyyy-MM-dd");
    isRegulatedAtTransfer = isRegulatedByBjdCode(
      sellingHouse.regionCode,
      transferDateStr,
      sellingHouse.inDesignatedDistrict,
    ).isRegulated;
  } else if (sellingHouse) {
    // regionCode 미제공 → isRegulatedFallback(boolean = isRegulatedArea) 유지 (회귀 0 보장)
    warnings.push(REGION_CODE_MISSING_WARNING);
  }

  // Step 3: 1주택 이하 → 중과 없음
  if (effectiveHouseCount <= 1) {
    return {
      effectiveHouseCount,
      rawHouseCount,
      excludedHouses,
      excludedPresaleRights,
      ...marriageStatusEcho,
      isRegulatedAtTransfer,
      surchargeApplicable: false,
      surchargeType: "none",
      isSurchargeSuspended: false,
      exclusionReasons: [],
      warnings,
    };
  }

  // 산입 권리 수 — `countEffectiveHouses`와 같은 술어(`isPresaleRightCounted`)에서 ⑨ 차감분(Step 1.5)을 뺀다.
  const presaleStartDate = new Date(houseCountRules.presaleRightStartDate);
  const countedRights = input.presaleRights.filter((r) => isPresaleRightCounted(r, presaleStartDate));
  const countedRightCount = countedRights.length - excludedPresaleRights.length;
  // MHS2612-MS-38 — 양도 주택 자체가 1호면 그 근거(세대 구성·양도일). Step 4(비조정)·Step 4.5가 같은 값을 싣는다(유효 수 ≥ 2 보장).
  const selfLowPriceBasis =
    sellingHouse && resolveLowPriceLocalHouse(sellingHouse, houseCountRules)
      ? lowPriceSelfBasis({ countedRightCount, effectiveHouseCount }, format(input.transferDate, "yyyy-MM-dd"))
      : undefined;

  // Step 4: 비조정지역 → 중과 없음
  if (!isRegulatedAtTransfer) {
    return {
      effectiveHouseCount,
      rawHouseCount,
      excludedHouses,
      excludedPresaleRights,
      ...marriageStatusEcho,
      isRegulatedAtTransfer,
      surchargeApplicable: false,
      surchargeType: "none",
      isSurchargeSuspended: false,
      exclusionReasons: [],
      ...(selfLowPriceBasis ? { lowPriceSelfBasis: selfLowPriceBasis } : {}),
      warnings,
    };
  }

  // Step 4.5: 양도 주택 **자체**가 1호(지방 기준시가 3억 이하)면 중과 배제.
  //   1호는 주택 수 불산입(①본문 괄호)이면서 「다음 각 호의 어느 하나에 해당하지 않는 주택」의 한 호다 —
  //   2주택 §167의10①1호, 주택+권리 §167의11①3호·§167의4③1호(각 ② 인용)도 같다. 종전에는 주택 수에서만
  //   빼서, 양도 주택을 뺀 나머지 주택 수로 그 주택을 중과했다(과다). 주택 수 산정과 같은 술어를 쓴다.
  if (selfLowPriceBasis && sellingHouse) {
    const price = sellingHouse.transferOfficialPrice ?? sellingHouse.officialPrice;
    return {
      effectiveHouseCount,
      rawHouseCount,
      excludedHouses,
      excludedPresaleRights,
      ...marriageStatusEcho,
      isRegulatedAtTransfer,
      surchargeApplicable: false,
      surchargeType: "none",
      isSurchargeSuspended: false,
      exclusionReasons: [
        {
          type: "low_price_local_house",
          detail: `양도 주택이 가액기준 지역 · 양도 당시 기준시가 3억원 이하 주택(기준시가 ${price.toLocaleString("ko-KR")}) — 중과 배제 (${selfLowPriceBasis})`, // SR1225-133
        },
      ],
      lowPriceSelfBasis: selfLowPriceBasis,
      warnings,
    };
  }

  // Step 4.6 (MHS2612-COINH): 양도 주택 **자체**가 공동상속주택 소수지분이면 중과 비적용.
  //   영 §167의3②2호 — 소수지분 상속인은 그 주택을 소유한 것으로 보지 않으므로 그 지분을 양도해도 법 §104⑦ 세율을 적용하지 않는다
  //   (기획재정부 재산세제과-1188 · 2주택 §167의10②, 주택·권리 각 1 §167의11③, 합 3+ §167의4④ 준용). 주택 수 산정(count)과 같은 술어.
  //   한시 유예(Step 6)·§155 의제·부칙 제14조① 세율 배제(type none이라 장기보유특별공제도 적용)보다 앞이다.
  if (sellingHouse && isCoInheritedMinorShare(sellingHouse)) {
    return {
      effectiveHouseCount,
      rawHouseCount,
      excludedHouses,
      excludedPresaleRights,
      ...marriageStatusEcho,
      isRegulatedAtTransfer,
      surchargeApplicable: false,
      surchargeType: "none",
      isSurchargeSuspended: false,
      exclusionReasons: [
        {
          type: "co_inherited_minor_share_house",
          detail: `양도 주택이 공동상속주택의 소수지분(영 §167의3②2호상 소유자로 보지 않는 상속인) — 법 §104⑦ 세율 비적용 · 중과에 따른 장기보유특별공제 배제 없음 (${coInheritedSelfBasis({ effectiveHouseCount, countedRightCount })} · ${CO_INHERITED_SELF_RULING})`,
        },
      ],
      warnings: [...warnings, CO_INHERITED_SELF_PURCHASED_SHARE_NOTICE],
    };
  }

  // Step 5: 3주택+ → ⑩번 "배제 후 유일한 1주택" 판정
  if (effectiveHouseCount >= 3) {
    const excludedHouseIds = new Set(excludedHouses.map((e) => e.houseId));
    const otherEffectiveHouses = input.houses.filter(
      (h) => h.id !== input.sellingHouseId && !excludedHouseIds.has(h.id),
    );

    // §167의3④ — 의무기간만 모자란 임대주택등도 10호 판정에서는 장기임대주택등으로 본다(F-10).
    const perHouseExclusion = otherEffectiveHouses.map((h) => ({
      houseId: h.id,
      reason: isExcludableForGeneralHouse(h, input.transferDate)
        ? getGeneralHouseExcludeReason(h, input.transferDate)
        : null,
    }));

    const remainingGeneralCount = perHouseExclusion.filter((e) => e.reason === null).length;

    if (remainingGeneralCount === 0 && otherEffectiveHouses.length > 0) {
      if (otherEffectiveHouses.some((h) => usesDutyPeriodPending(h, input.transferDate))) {
        warnings.push(countedRightCount > 0 ? DUTY_PERIOD_PENDING_WARNING_HOUSE_RIGHT : DUTY_PERIOD_PENDING_WARNING); // MHS2612-MS-41
      }
      const exclusionReasons: ExclusionReason[] = [
        {
          type: "only_one_remaining",
          detail: soleGeneralDetail(otherEffectiveHouses.length, countedRightCount), // MHS2612-MS-41 D-9
        },
      ];
      // SR1225-97 — 12호로 뺀 다른 주택이 따로 있으면 확인 필요
      const twelveHo = twelveHoSideHouseNotice({ exclusionReasons, countedRightCount, excludedHouses, sellingHouseId: input.sellingHouseId });
      if (twelveHo) warnings.push(twelveHo);
      return {
        effectiveHouseCount,
        rawHouseCount,
        excludedHouses,
        excludedPresaleRights,
        ...marriageStatusEcho,
        isRegulatedAtTransfer,
        surchargeApplicable: false,
        surchargeType: "none",
        isSurchargeSuspended: false,
        exclusionReasons,
        warnings,
        onlyOneRemainingDetail: {
          totalEffective: effectiveHouseCount,
          otherHousesExcluded: perHouseExclusion.map((e) => ({
            houseId: e.houseId,
            reason: e.reason ?? "일반주택 (배제 불가)",
          })),
        },
      };
    }
  }

  // Step 6: 중과 배제 사유 및 유예 판단
  const { isExcluded, exclusionReasons, excludedByDeemed, isSuspended, suspensionBasis, suspensionDeadline, warnings: exclusionWarnings } = determineSurchargeExclusion(
    input,
    effectiveHouseCount,
    suspensionRules,
    regulatedAreaHistory,
    new Set(excludedHouses.map((e) => e.houseId)),
    marriageSubtractionApplied,
    countedRightCount,
    // E-14f 구 §167의11①6·7호 — 「합침으로써 1주택과 1권리」: 산입 권리의 취득일을 본다.
    countedRights,
  );
  // 판정하지 못한 배제 호(예: 11호 공고일 표 누락) — 중과가 남는 경로에서 실린다.
  if (exclusionWarnings) warnings.push(...exclusionWarnings);

  // 1호(가액기준 · 양도 당시 기준시가 3억 이하)를 판정할 값이 없으면 산입·중과하되 그 사실을 알린다(9호와 같은 규약).
  //   다른 사유로 이미 주택 수에서 빠진 행은 결론과 무관하다.
  if (!isExcluded) {
    const excludedIds = new Set(excludedHouses.map((e) => e.houseId));
    const undecided = input.houses.filter((h) => !excludedIds.has(h.id) && isLowPriceLocalHouseUndecidable(h));
    if (undecided.some((h) => h.id === input.sellingHouseId)) {
      warnings.push(
        `양도 주택의 양도 당시 기준시가가 입력되지 않아 가액기준 지역 · 양도 당시 기준시가 3억원 이하 주택(${MULTI_HOUSE.LOW_PRICE_LOCAL_BASIS}) 해당 여부를 판정하지 못했습니다 — 주택 수에 넣고 중과를 판정했습니다`, // SR1225-133
      );
    }
    const others = undecided.filter((h) => h.id !== input.sellingHouseId).length;
    if (others > 0) {
      warnings.push(
        `다른 보유 주택 ${others}채의 양도 당시 기준시가가 입력되지 않아 가액기준 지역 · 양도 당시 기준시가 3억원 이하 주택(${MULTI_HOUSE.LOW_PRICE_LOCAL_BASIS}) 해당 여부를 판정하지 못했습니다 — 주택 수에 넣었습니다`, // SR1225-133
      );
    }
    // SR1225-48 — 양도 뒤 읍에서 동으로 바뀐 곳(옛 오포읍). 읍이었다면 1호로 빠지는 행(3억원 이하·미입력)만 알린다 — 판정은 그대로(Q-27).
    const transferYmd = format(input.transferDate, "yyyy-MM-dd");
    for (const h of isSuspended ? [] : input.houses) {
      const formerArea = formerEupMyeonOf(h.regionCode, transferYmd);
      const threshold = houseCountRules.lowPriceThreshold.local ?? houseCountRules.lowPriceThreshold.non_capital;
      if (!formerArea || excludedIds.has(h.id) || (h.transferOfficialPrice ?? h.officialPrice) > threshold) continue;
      const isSelling = h.id === input.sellingHouseId;
      // 양도 주택이 중과 대상에서 빠지는 조문은 세대 구성(2주택 · 3주택 이상 · 권리)으로 갈린다.
      const basis = isSelling ? lowPriceSelfBasis({ countedRightCount, effectiveHouseCount }, transferYmd) : MULTI_HOUSE.LOW_PRICE_LOCAL_BASIS;
      warnings.push(
        `${isSelling ? "양도 주택" : "보유 주택"}(${formerArea.name})은 ${formerArea.until.split("-").map(Number).join(".")}. 전에는 ${formerArea.former}이었습니다. ` +
          `양도 당시 읍·면이었다면 기준시가 3억원 이하 주택은 주택 수에서 빠${isSelling ? "지고 중과 대상에서도 빠" : ""}집니다(${basis}) — 확인 필요`,
      );
    }
  }

  // MHS2612-MS-06 — 인구감소지역 세컨드홈(12호 다·라목) 후보인데 취득일 현재 기준시가가 없어 가액 요건을 판정하지 못한 행.
  //   중과가 남는 경로에서만 알린다(비조정·배제 확정 양도는 결론이 같다). 양도 주택 자신은 이 화면에 입력 칸이 없다(O-17).
  if (!isExcluded) {
    const excludedIds = new Set(excludedHouses.map((e) => e.houseId));
    const secondHomeUndecided = input.houses.filter(
      (h) =>
        !excludedIds.has(h.id) &&
        resolvePopulationDeclineSecondHome(h, input.houses, input.presaleRights, input.transferDate)?.acqPriceUndecided,
    );
    if (secondHomeUndecided.some((h) => h.id === input.sellingHouseId)) {
      warnings.push(
        `양도 주택이 인구감소지역 세컨드홈 후보인데 이 화면은 취득일 현재 기준시가를 받지 않아 가액 요건(${MULTI_HOUSE.SECOND_HOME_DEPOPULATION} 3))을 판정하지 못했습니다 — 중과 배제를 적용하지 않았습니다(확인 필요)`,
      );
    }
    const otherSecondHomes = secondHomeUndecided.filter((h) => h.id !== input.sellingHouseId).length;
    if (otherSecondHomes > 0) {
      warnings.push(
        `다른 보유 주택 ${otherSecondHomes}채가 인구감소지역 세컨드홈 후보인데 취득일 현재 기준시가가 입력되지 않아 가액 요건(${MULTI_HOUSE.SECOND_HOME_DEPOPULATION} 3))을 판정하지 못했습니다 — 주택 수에 넣었습니다(확인 필요)`,
      );
    }
  }

  // 9호(양도 당시 기준시가 1억 이하)를 판정할 값이 없으면 중과를 그대로 적용하되 그 사실을 알린다.
  if (
    !isExcluded &&
    effectiveHouseCount === 2 &&
    isLowPriceSmallHouseUndecidable(input.houses.find((h) => h.id === input.sellingHouseId))
  ) {
    warnings.push(
      `양도 주택의 양도 당시 기준시가가 입력되지 않아 1억원 이하 중과배제(${twoRegimeBasis("small_house", { countedRightCount, effectiveHouseCount })}) 해당 여부를 판정하지 못했습니다 (정비구역 · 사업시행구역에 있는 주택은 제외)`, // MHS2612-MS-41 · SR1225-38(9호 단서)
    );
  }

  // MHS2612-MS-05 — 양도 주택의 정비구역·사업시행구역 소재 여부를 「모름」으로 답했다. 9호 단서를 판정할 수 없어 배제를 적용하지 않고 알린다.
  //   근거 조문은 보유 권리 수로 가른다(주택 + 권리 1개 세대는 §167의11①9호 단서, 그 밖의 2주택은 §167의10①9호 단서).
  if (!isExcluded && effectiveHouseCount === 2) {
    const sellingForZone = input.houses.find((h) => h.id === input.sellingHouseId);
    const zonePrice = sellingForZone?.transferOfficialPrice ?? sellingForZone?.officialPrice ?? 0;
    if (sellingForZone?.redevelopmentZoneUnknown && zonePrice > 0 && zonePrice <= LOW_PRICE_SMALL_HOUSE_CAP) {
      const zoneBasis = `${twoRegimeBasis("small_house", { countedRightCount, effectiveHouseCount })} 단서`; // MHS2612-MS-41 W4
      warnings.push(
        `양도 주택이 정비구역·사업시행구역에 소재하는지 확인되지 않아 1억원 이하 중과배제(${zoneBasis})를 적용하지 않았습니다 — 확인 필요`,
      );
    }
  }

  // 3호(부득이한 사유 취득)는 **취득 당시** 기준시가 3억 이하를 요건으로 한다 — 그 값이 없으면
  // 양도 당시 공시가격으로 갈음하지 않고(F-16) 중과를 그대로 적용하되 그 사실을 알린다.
  if (!isExcluded && effectiveHouseCount === 2) {
    const undecidable = input.houses.filter(isUnavoidableReasonUndecidable);
    if (undecidable.length > 0) {
      // MHS2612-MS-41 — 양도 주택이 판정 불가일 때만 세대 구성으로 호를 고른다. 다른 주택이면 2주택(권리 0)은 §167의10①3호,
      //   주택·권리 각 1개 세대는 2주택 조문 유추(P-06-V3 · 사용자 결정 2026-12-08 (가)) + 확인 필요.
      //   유추는 주택 수에 든 다른 주택이 판정 불가일 때만이다 — 주택 수에서 빠진 행은 보지 않는다.
      const sellingUndecidable = undecidable.some((h) => h.id === input.sellingHouseId);
      const excludedIds = new Set(excludedHouses.map((e) => e.houseId));
      // ⚠️ MHS2612-COINH — `otherAnalogy` 참 갈래는 양도 주택이 houses에 **있으면** 닿지 않는다(유효 2 · 권리 1이면 양도 주택이 주택 수에서
      //   빠져야 하는데, 그 사유 4종 중 소수지분은 Step 4.6, 1호는 Step 4.5, 12호 가·나·다·라는 자체 배제가 먼저 반환한다).
      //   이 블록은 sellingHouse를 요구하지 않아 sellingHouseId가 houses에 없는 엔진 직접 호출에서는 닿는다 — 그래서 삭제하지 않았다
      //   (계획서 coinh-minority-selling.plan.md §16 · anchor ms41 [V3g]). route로는 닿지 않는다(독해): 부득이 행의 취득 당시 기준시가 미입력을
      //   Zod ⑫ `refineHouseExclusionInputs`(lib/api/transfer-tax-schema-required-refines.ts:93-97)가 400으로 막는다.
      const otherAnalogy =
        !sellingUndecidable && countedRightCount > 0 && undecidable.some((h) => !excludedIds.has(h.id));
      const unavoidableBasis = otherAnalogy
        ? houseRightOtherHouseAnalogyBasis(twoRegimeBasis("unavoidable", { countedRightCount: 0, effectiveHouseCount }))
        : twoRegimeBasis("unavoidable", { countedRightCount: sellingUndecidable ? countedRightCount : 0, effectiveHouseCount });
      warnings.push(
        `부득이한 사유로 취득한 주택의 **취득 당시 기준시가**가 입력되지 않아 3억원 이하 중과배제` +
          `(${unavoidableBasis}) 해당 여부를 판정하지 못했습니다`,
      );
      if (otherAnalogy) warnings.push(HOUSE_RIGHT_OTHER_HOUSE_ANALOGY_NOTICE);
    }
  }

  if (isExcluded) {
    // §167의3⑤ 안내 — 10호(2주택)가 ④ 의제로 성립했을 때만.
    if (
      exclusionReasons.some((r) => r.type === "only_general_two_house") &&
      input.houses.some(
        (h) => h.id !== input.sellingHouseId && usesDutyPeriodPending(h, input.transferDate),
      )
    ) {
      warnings.push(DUTY_PERIOD_PENDING_WARNING);
    }
    // D4 역순(동거봉양 합가 → 혼인) 의제로 배제했으면 해석 미확보를 알린다 — 역순 D4만 `parental_care_merge`로 분류된다.
    if (input.deemedOneHouseBy155 === "double_merge" && exclusionReasons.some((r) => r.type === "parental_care_merge")) {
      warnings.push(REVERSE_DOUBLE_MERGE_NOTICE);
    }
    // 상속 제외 뒤 ⑥·⑦·⑧ 2중첩 의제로 배제했으면 해석 미확보를 알린다(#16). 의제를 근거로 한 배제 사유가 있을 때만이다.
    if (
      input.deemedRestsOnInheritedExclusion === true &&
      exclusionReasons.some((r) => r.type === input.deemedOneHouseBy155)
    ) {
      warnings.push(INHERITED_SPECIAL_OVERLAP_NOTICE);
    }
    // SR1225-97 — 2주택 10호(`only_general_two_house`)인데 12호로 뺀 다른 주택이 따로 있으면 확인 필요
    const twelveHo = twelveHoSideHouseNotice({ exclusionReasons, countedRightCount, excludedHouses, sellingHouseId: input.sellingHouseId });
    if (twelveHo) warnings.push(twelveHo);
    // SR1225-45 — 재고주택을 뺀 주택 수로 선 의제로 배제했으면 해석 미확보를 알린다. 사유 type은 의제 basis와 다를 수 있어
    //   (권리 의제 → `right_holding_one_house` · 합가 중첩 → `*_merge`) 「배제 1로 배제했다」는 표지로 가른다.
    if (input.deemedRestsOnInventoryExclusion === true && excludedByDeemed === true && input.deemedOneHouseBy155) {
      warnings.push(inventoryDeemedSurchargeNotice(input.deemedOneHouseSource));
    }
    return {
      effectiveHouseCount,
      rawHouseCount,
      excludedHouses,
      excludedPresaleRights,
      ...marriageStatusEcho,
      isRegulatedAtTransfer,
      surchargeApplicable: false,
      surchargeType: "none",
      isSurchargeSuspended: false,
      exclusionReasons,
      warnings,
    };
  }

  // Step 7: 중과세 유형 결정
  const surchargeType: "multi_house_2" | "multi_house_3plus" =
    effectiveHouseCount >= 3 ? "multi_house_3plus" : "multi_house_2";

  // 소득세법 부칙(2008.12.26.) 제14조① — 2009.3.16~2012.12.31 취득 주택은 조정대상지역 다주택이어도 §104⑦ 세율 중과 배제(기본세율). MHS2612-C37
  //   세율만 배제: surchargeType은 유지 → isSurchargeCase=true → §95② 장기보유특별공제 배제 판정 보존
  //   (서울행정법원 2024구단72950 국승). isSurchargeSuspended(한시 유예)도 미변경.
  //   근거: 기재부 재산세제과-1422(2023.12.26.) — 조정지역 소재 시 §104①1호 세율.
  //   sellingHouse는 L202에서 이미 산정(input.sellingHouseId). 판정일은 `resolveSurchargeCrisisAcquisition`(MHS2612-MS-20 — 재개발 준공일 · 주택 출자 원조합원 종전주택 취득일 · 지분 · 행 취득일).
  //   취득 경위(같은 세대원 증여·상속 · 2009.3.15. 이전 소유 상가 원조합원)가 막으면 세율 배제를 하지 않고 `crisisOriginBar`로 알린다(집행기준 104-0-9·10 — `multi-house-surcharge-crisis-origin.ts`).
  const crisisJudgment = sellingHouse && isRegulatedAtTransfer ? judgeCrisisAcquisitionOfHouse(sellingHouse) : undefined;
  const statutoryRateExcluded = crisisJudgment?.excluded === true;
  if (crisisJudgment?.successorRightOrigin && !isSuspended) warnings.push(CRISIS_SUCCESSOR_RIGHT_ORIGIN_NOTICE); // SR1225-55 — 결정 Q-32
  // SR1225-35 — 토지 · 상가를 상속받아 출자한 완공 주택은 7호 · §155② 의제의 상속받은 주택으로 보지 않았다(확인 필요)
  const nonHouseInherited = input.houses.filter((h) => h.isInherited && h.nonHeirBequest !== true && h.inheritedAsNonHouse !== undefined);
  if (nonHouseInherited.length > 0) warnings.push(inheritedAsNonHouseNotice(nonHouseInherited));
  if (crisisJudgment?.memberOriginDateSplit && !isSuspended) warnings.push(CRISIS_MEMBER_ORIGIN_DATE_SPLIT_NOTICE); // SR1225-52 — 추가 결정 10
  if (crisisJudgment?.contributionUnspecified && !isSuspended) warnings.push(CRISIS_CONTRIBUTION_UNSPECIFIED_NOTICE); // SR1225-56 — 결정 Q-33
  // SR1225-40 — 중과가 남고 양도 주택 말고 산입한 주택 없이 권리만 있는 합 3 이상 세대(영 §167의4③4호 — 직접 해석 없음)
  if (!statutoryRateExcluded && !isSuspended) {
    const excludedIds = new Set(excludedHouses.map((e) => e.houseId));
    const otherCountedHouseCount = input.houses.filter((h) => h.id !== input.sellingHouseId && !excludedIds.has(h.id)).length;
    const rightsOnly = rightsOnlyThreePlusNotice({ countedRightCount, effectiveHouseCount, otherCountedHouseCount });
    if (rightsOnly) warnings.push(rightsOnly);
  }

  return {
    effectiveHouseCount,
    rawHouseCount,
    excludedHouses,
    excludedPresaleRights,
    ...marriageStatusEcho,
    isRegulatedAtTransfer,
    surchargeApplicable: statutoryRateExcluded ? false : !isSuspended,
    surchargeType,
    isSurchargeSuspended: isSuspended,
    ...(isSuspended && suspensionBasis ? { surchargeSuspensionBasis: suspensionBasis } : {}),
    ...(isSuspended && suspensionDeadline ? { surchargeSuspensionDeadline: suspensionDeadline } : {}),
    ...(isSuspended ? { surchargeSuspensionClause: surchargeTransitionClause(effectiveHouseCount, countedRightCount) } : {}),
    ...(statutoryRateExcluded ? { rateSurchargeStatutoryExcluded: true } : {}),
    ...(crisisJudgment?.bar ? { crisisOriginBar: crisisJudgment.bar } : {}),
    // R-c10-04 — 신고서 ③ «주택과 조합원입주권 또는 분양권» 코드 표지(세액 불변 echo)
    ...(countedRightCount > 0 ? { countedRightCount } : {}),
    exclusionReasons,
    warnings,
  };
}
