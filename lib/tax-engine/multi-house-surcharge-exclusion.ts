/**
 * 다주택 중과세 — 중과 배제·유예 판정군 (Layer 2 내부 모듈)
 *
 * multi-house-surcharge-helpers.ts 800줄 정책 분할(-exclusion, 2026-06):
 *   - 3주택+ ①~⑨ 그룹 배제 판정 (⑩ 유일한 1주택)
 *   - 한시 유예 조건부 판정 (2022.5.10 ~ 2026.5.9)
 *   - 중과배제 사유 종합 판단 (determineSurchargeExclusion)
 *
 * 의존: 산정 헬퍼를 -count에서 import (단방향, 순환 0).
 */

import { addMonths, addDays, subDays, format } from "./utc-date";
import {
  isSurchargeSuspended,
  isBeforeSurchargeSuspensionStart,
  calculateHoldingPeriod,
  meetsSurchargeSuspensionHolding,
} from "./tax-utils";
import { deadlineEnd, isWithinDeadline } from "./civil-period";
import { surchargeExclusionBasis } from "./surcharge-exclusion-basis";
import { selfExclusionBasis } from "./surcharge-exclusion-basis";
import { twoRegimeBasis } from "./surcharge-exclusion-basis";
import { twoRegimeLabel } from "./surcharge-exclusion-basis";
import { isHeirInheritedHouse } from "./transfer-inheritance-exclusion";
import {
  MULTI_HOUSE,
  LONG_HOLDING_TEMPORARY_EXCLUSION,
  PRE_DESIGNATION_CONTRACT_EXCLUSION,
  PRE_DESIGNATION_CONTRACT_EXCLUSION_EFFECTIVE_DATE,
  SURCHARGE_SUSPENSION_TRANSFER_DATE_WINDOW,
  SURCHARGE_TRANSITION,
  SURCHARGE_TRANSITION_FOUR_MONTH_SGG,
  SURCHARGE_TRANSITION_DESIGNATION_DATE,
} from "./legal-codes";
import { REGULATED_REGIONS, governingDesignationStart } from "./data/regulated-areas";
import { designatedDistrictsForCode } from "./data/regulated-areas";
import { resolveDeemedSurchargeExclusion } from "./multi-house-surcharge-deemed-exclusion";
import type { RegulatedRegion } from "./data/regulated-areas";
import type { SurchargeSpecialRulesData } from "./schemas/rate-table.schema";
import type {
  HouseInfo,
  MultiHouseSurchargeInput,
  ExclusionReason,
  PresaleRight,
  RegulatedAreaHistory,
} from "./types/multi-house-surcharge.types";
import {
  calcTaxIncentiveRentalPeriodYears,
  isSurchargeExemptRental,
  isSurchargeExemptInherited,
  isTaxIncentiveRentalHousingExempt,
  isSmallNewHouseSpecial,
  resolvePopulationDeclineSecondHome,
} from "./multi-house-surcharge-count";
import { resolveSurchargeHoldingStart } from "./multi-house-surcharge-holding-start";
import { isAfterDutyCancelledRentalExempt } from "./multi-house-rental-after-duty";
import { afterDutyExclusionDetail } from "./multi-house-rental-after-duty";
import { formatSmallNewHouseDetail } from "./multi-house-surcharge-12ho";

export {
  isGroupExcludable,
  isDayCareCenterExempt,
  isMortgageExecutionWithin3Years,
  getGroupExcludeReason,
  dutyPeriodPendingReason,
  isExcludableForGeneralHouse,
  getGeneralHouseExcludeReason,
  DUTY_PERIOD_PENDING_WARNING,
  DUTY_PERIOD_PENDING_WARNING_HOUSE_RIGHT,
  soleGeneralDetail,
} from "./multi-house-surcharge-group-exclusion";
import {
  isDayCareCenterExempt,
  isMortgageExecutionWithin3Years,
  isExcludableForGeneralHouse,
  getGeneralHouseExcludeReason,
} from "./multi-house-surcharge-group-exclusion";

// ============================================================
// 한시 유예 조건부 판정 (2022.5.10 ~ 2026.5.9)
// ============================================================

// 단일 출처: SURCHARGE_SUSPENSION_TRANSFER_DATE_WINDOW.end (가목 기한, 드리프트 방지)
const GRACE_PERIOD_A_DEADLINE = new Date(SURCHARGE_SUSPENSION_TRANSFER_DATE_WINDOW.end);

/** §167의10①9호 — 양도 당시 기준시가 상한(1억원). */
export const LOW_PRICE_SMALL_HOUSE_CAP = 100_000_000;

/** 9호를 판정할 수 없는 상태 — 양도 주택의 양도 당시 기준시가가 미입력(0)이다. */
export function isLowPriceSmallHouseUndecidable(house: HouseInfo | undefined): boolean {
  if (!house || house.isRedevelopmentZone) return false;
  return (house.transferOfficialPrice ?? house.officialPrice) <= 0;
}

/** §167의10①3호 — 취득 당시 기준시가 상한(3억원). */
const UNAVOIDABLE_ACQ_PRICE_CAP = 300_000_000;

/**
 * 3호 — 「취학, 근무상의 형편, 질병의 요양, 그 밖에 부득이한 사유」로 취득해 2주택이 된 주택.
 * 「취득 후 1년 이상 거주하고 해당 사유가 해소된 날부터 3년이 경과하지 아니한 경우에 한정」한다.
 *
 * 기준시가는 법문이 **취득 당시**로 못박는다. `officialPrice`는 ④가 **양도일 현재 공시된 연도** 공시가격을
 * 싣는 칸이라(§167의3①1호 주택 수 산정의 기준시가는 양도 당시다 — `HousePriceYearLookup`)
 * 이 호에 쓸 수 없다. 미입력(0)은 「3억 이하」가 아니라 **판정 불가**다(9호와 같은 독법).
 */
function matchesUnavoidableReason(house: HouseInfo, transferDate: Date): boolean {
  if (!house.isUnavoidableReason) return false;
  if ((house.unavoidableResidenceYears ?? 0) < 1) return false;
  const acquisitionPrice = house.acquisitionOfficialPrice ?? 0;
  if (acquisitionPrice <= 0 || acquisitionPrice > UNAVOIDABLE_ACQ_PRICE_CAP) return false;
  // 「해당 사유가 해소된 날부터 3년이 경과하지 아니한 경우에 한정」 — 초일불산입 기간의 말일(민법 §161 포함)까지(E-11 ·
  //   `isMortgageExecutionWithin3Years`와 같은 독법).
  if (house.unavoidableReasonResolvedDate) {
    return isWithinDeadline(house.unavoidableReasonResolvedDate, 3, transferDate);
  }
  // 해소일도 「양도일 현재 미해소」 선언도 없으면 「모름」 — 3년 한정을 확인할 수 없어 불성립(사용자 결정 2026-10-04).
  // ⑧·⑫가 둘 중 하나를 요구해 route로는 도달하지 않는다(엔진 직접 호출 방어).
  return house.unavoidableReasonUnresolved === true;
}

/** 3호를 판정할 수 없는 상태 — 부득이한 사유 주택인데 취득 당시 기준시가가 미입력(0)이다. */
export function isUnavoidableReasonUndecidable(house: HouseInfo | undefined): boolean {
  if (!house?.isUnavoidableReason) return false;
  return (house.acquisitionOfficialPrice ?? 0) <= 0;
}

/**
 * 7호 — 「주택의 소유권에 관한 소송이 진행 중이거나 해당 소송결과로 취득한 주택(소송으로 인한
 * 확정판결일부터 3년이 경과하지 아니한 경우에 한정한다)」. 「진행 중」은 명시 선언(`litigationPending`)으로만
 * 본다 — 날짜도 선언도 없으면 「모름」이라 불성립(사용자 결정 2026-10-04 · 종전에는 미입력 = 진행 중).
 * ⑧·⑫가 둘 중 하나를 요구해 route로는 도달하지 않는다(엔진 직접 호출 방어).
 *
 * 기산점은 **확정판결일**이지 등기 취득일이 아니다(F-17). `litigationAcquisitionDate`라는
 * 필드명은 legacy이고, 담기는 값은 확정판결일이다 — 화면 라벨이 그것을 요구한다.
 */
function matchesLitigationHousing(house: HouseInfo, transferDate: Date): boolean {
  if (!house.isLitigationHousing) return false;
  if (!house.litigationAcquisitionDate) return house.litigationPending === true;
  // 「확정판결일부터 3년이 경과하지 아니한 경우에 한정」 — 초일불산입 기간의 말일(민법 §161 포함)까지(E-11).
  return isWithinDeadline(house.litigationAcquisitionDate, 3, transferDate);
}

/**
 * 나목4) 표 지역 판정 — 계약일부터 양도 기한 개월수(4 또는 6).
 * 나목4) 표(서울 21구 + 경기 12개 시·구 — 2025-10-16 지정 조정대상지역)는 6개월, 그 밖은 4개월이다(강남4구 ·
 * 용인 기흥구 · 구리시 등 2026-07-01 지정 포함 — SR1225-49 · 결정 Q-28: 조문에 「2026.5.9. 당시 조정대상지역」 요건이 없다).
 * regionCode 미제공이면 null — 표 지역인지 몰라 기한을 셀 수 없다.
 *
 * 단일 진실: REGULATED_REGIONS(data/regulated-areas.ts) 데이터에서 직접 파생 — 명단 하드코딩 금지.
 */
/**
 * "기산일부터 N개월 이내"의 만료일 — 국세기본법 §4 → 민법 §157(초일불산입)·§160(역월) 준용.
 * §157: 초일불산입 → 기산일은 시작일 익일. §160②: 만료 = 최후 월의 기산일 해당날의 전일.
 * §160③: 최종월에 해당일이 없으면 그 월의 말일로 만료(전일 빼지 않음).
 * date-fns `addMonths`는 초일산입 응당일이라 월말 계약에서 1~2일 이른 기한(납세자 불리)을 준다 → 교정.
 * 예: 계약 2026-04-30 +4개월 → addMonths 08-30 vs 민법 08-31 / 계약 02-28 +4개월 → 06-28 vs 06-30.
 */
export function civilMonthsDeadline(startDate: Date, months: number): Date {
  const 기산 = addDays(startDate, 1); // §157 초일불산입
  const 응당 = addMonths(기산, months);
  // date-fns가 말일로 clamp했으면(기산일≠응당일 day) §160③ 말일 만료 — 전일 빼지 않음.
  if (기산.getUTCDate() !== 응당.getUTCDate()) return 응당;
  return subDays(응당, 1); // §160② 전일
}

export function transitionExemptionMonths(
  regionCode: string | undefined,
  regions: RegulatedRegion[] = REGULATED_REGIONS,
): number | null {
  // 소재지 미확보 — 4개월·6개월을 가를 수 없다(근거 없이 배제하지 않음). UI가 소재지 입력 유도.
  if (!regionCode) return null;
  const sgg = regionCode.slice(0, 5);
  if (SURCHARGE_TRANSITION_FOUR_MONTH_SGG.has(sgg)) return SURCHARGE_TRANSITION.MONTHS_DEFAULT;

  const hasDesignation20251016 = (code: string): boolean => {
    const region = regions.find((r) => r.code === code);
    if (!region) return false;
    return region.designations.some((d) => d.designatedDate === SURCHARGE_TRANSITION_DESIGNATION_DATE);
  };

  // 시군구(5자리) 개별 엔트리(경기 신규지정) 우선, 없으면 서울 전역 "11" 엔트리로 폴백
  // (서울 나머지 21구는 개별 엔트리 없이 "11" 전역 재지정으로 커버됨).
  if (hasDesignation20251016(sgg)) return SURCHARGE_TRANSITION.MONTHS_TABLE_REGION;
  if (sgg.startsWith("11") && hasDesignation20251016("11")) return SURCHARGE_TRANSITION.MONTHS_TABLE_REGION;

  // SR1225-49 — 표 밖 지역은 본문의 4개월(나목 2026-05-10 이후 계약은 절대기한 2026-09-09). 양도일에 조정대상지역이
  // 아니면 중과 자체가 없어 이 값은 쓰이지 않는다.
  return SURCHARGE_TRANSITION.MONTHS_DEFAULT;
}

/**
 * 다주택 중과 한시 배제 판정 — §167의3①12의2 가·나·다목 (§167의10①12의2 미러 동일).
 *
 * ★ 가목 우선 게이트: 양도일 ≤ 2026-05-09이면 계약·허가 조건 무관하게 배제(가목).
 *   (자가검증 발견 — 현행 나·다 조건만 판정하면 가목 해당자가 나·다 미충족 시 오과세되던 버그 정정)
 * 나목(isLandPermitTarget === true): 허가신청(≤5-09)·허가수령·계약금증빙 + 계약일부터 4/6개월
 *   (2026-05-10 이후 계약 시 절대기한 2026-09-09/11-09로 한정).
 * 다목(isLandPermitTarget === false): 계약(≤5-09)+계약금증빙 + 계약일부터 4/6개월(절대기한 자동충족).
 * 조건C(토지허가구역+임차인 무기한 배제)는 확정 시행령 원문에 근거 없어 제거(G3).
 *
 * 나·다목은 요건을 **전부** 평가해 미충족 요건을 `unmet`에 모은다(계획서 surcharge-grace-period-unmet-reason Q-2).
 * `suspended = unmet 없음`. 미충족이어도 기한이 계산되면 `basis`·`deadline`을 돌려준다 — 결과 echo는
 * `isSuspended`일 때만 싣는다(`multi-house-surcharge.ts` `surchargeSuspensionBasis`·`surchargeSuspensionDeadline`).
 */
export type GraceUnmetCode =
  | "region" // 소재지(법정동코드) 미확보 — 4개월·6개월을 가를 수 없다(SR1225-49)
  | "na1_application" // 나목1) 허가 신청일 없음 또는 2026-05-09 뒤
  | "na2_permit" // 나목2) 허가 받지 않음
  | "deposit" // 나목3)·다목1) 계약금 지급받은 사실 증빙 미확인
  | "da1_contract_late" // 다목1) 매매계약일이 2026-05-09 뒤
  | "deadline"; // 나목4)·다목2) 양도일이 기한 뒤

export function checkGracePeriodExemption(
  transferDate: Date,
  gracePeriod: NonNullable<MultiHouseSurchargeInput["gracePeriod"]>,
  sellingRegionCode?: string,
): { suspended: boolean; basis?: "a" | "na" | "da"; deadline?: Date; unmet?: GraceUnmetCode[] } {
  // ★ 가목 우선 게이트 (G3′)
  if (transferDate <= GRACE_PERIOD_A_DEADLINE) {
    return { suspended: true, basis: "a" };
  }

  const {
    contractDate,
    isLandPermitTarget,
    permitApplicationDate,
    permitGranted,
    depositReceiptConfirmed,
  } = gracePeriod;

  // isLandPermitTarget 미제공 — 나·다목 어느 쪽도 판정 불가(허가 대상 여부 필수 입력)
  if (isLandPermitTarget === undefined) return { suspended: false };

  const cutoff = new Date(SURCHARGE_TRANSITION.DEADLINE);
  const months = transitionExemptionMonths(sellingRegionCode);
  const contractAfter0510 = contractDate > cutoff;
  const unmet: GraceUnmetCode[] = [];

  // 소재지 미확보 — 4개월·6개월을 가를 수 없어 나·다목을 인정하지 않는다(SR1225-49).
  if (months === null) unmet.push("region");
  if (isLandPermitTarget) {
    if (!permitApplicationDate || permitApplicationDate > cutoff) unmet.push("na1_application");
    if (!permitGranted) unmet.push("na2_permit");
  } else if (contractAfter0510) {
    unmet.push("da1_contract_late");
  }
  if (!depositReceiptConfirmed) unmet.push("deposit");
  // 개월 수를 모르면 기한을 셀 수 없다.
  if (months === null) return { suspended: false, unmet };

  // 「매매계약 체결일부터 4개월(6개월) 이내에 양도할 것」 — B 유형 말일이 토요일·공휴일이면 익일(민법 §161 · L-1 · E-11).
  let deadline = deadlineEnd(civilMonthsDeadline(contractDate, months)).end;
  // 나목4) 단서 — 2026-05-10 이후 계약은 절대기한까지. 다목은 계약이 05-09까지라 해당 없음.
  if (isLandPermitTarget && contractAfter0510) {
    const absolute = new Date(
      months === SURCHARGE_TRANSITION.MONTHS_TABLE_REGION
        ? SURCHARGE_TRANSITION.ABSOLUTE_DEADLINE_6M
        : SURCHARGE_TRANSITION.ABSOLUTE_DEADLINE_4M,
    );
    if (absolute < deadline) deadline = absolute;
  }
  if (transferDate > deadline) unmet.push("deadline");

  const basis = isLandPermitTarget ? "na" : "da";
  return unmet.length === 0
    ? { suspended: true, basis, deadline }
    : { suspended: false, basis, deadline, unmet };
}

/**
 * 「조정대상지역의 공고가 있은 날 이전에 해당 지역의 주택을 양도하기 위하여 매매계약을 체결하고 계약금을
 * 지급받은 사실이 증빙서류에 의하여 확인되는 주택」 — 영 §167의3①11호 · §167의4③5호 · §167의10①11호 ·
 * §167의11①10호(네 호 문언 동일 — MST 286211 실독 2026-09-29). 2018.8.28. 이후 양도분(제29242호 부칙 제5조).
 *
 * 계획서 `docs/00-pm/regulated-area-region-code-match.plan.md`:
 * - 「공고」 = 양도일에 효력이 있는 **연속 지정 구간을 연 공고**(Q-1) — `governingDesignationStart`가 그 구간의
 *   시작 효력일을 `isRegulatedByBjdCode`와 **같은 지역 해석**으로 찾는다(10자리·5자리·서울 "11"·동 편입·재지정).
 * - 효력일 → 공고일은 legal-codes 표(2017-08-03 → 2017-11-10 등). 표에 없으면 배제를 열지 않고 경고한다.
 * - 「이전」 = 당일 포함(Q-2).
 * - 계약금은 **지급받은**(양도 측) 사실 — `saleDepositReceived`. 장기임대 아목의 `hasContractDepositProof`
 *   (취득 측 「지급한」)는 읽지 않는다(D-3).
 */
function resolvePreDesignationContractExclusion(
  input: MultiHouseSurchargeInput,
  sellingHouse: HouseInfo | undefined,
  effectiveHouseCount: number,
  countedRightCount: number,
): { reason?: ExclusionReason; warning?: string; districtNotice?: string } {
  if (input.transferDate < PRE_DESIGNATION_CONTRACT_EXCLUSION_EFFECTIVE_DATE) return {};
  if (!sellingHouse?.contractDate || !sellingHouse.saleDepositReceived || !sellingHouse.regionCode) return {};
  const start = governingDesignationStart(
    sellingHouse.regionCode,
    format(input.transferDate, "yyyy-MM-dd"),
    sellingHouse.inDesignatedDistrict,
  );
  if (!start) return {};
  const announcement = PRE_DESIGNATION_CONTRACT_EXCLUSION.ANNOUNCEMENT_DATES[start];
  if (!announcement) {
    return {
      warning: `조정대상지역 지정(효력 ${start})의 공고일이 공고일 표에 없어 공고 전 매매계약 중과 배제를 판정하지 않았습니다 — 공고일을 직접 확인하세요`,
    };
  }
  const contract = format(sellingHouse.contractDate, "yyyy-MM-dd");
  const w = PRE_DESIGNATION_CONTRACT_EXCLUSION;
  const basis =
    countedRightCount > 0
      ? effectiveHouseCount >= 3
        ? w.HOUSE_RIGHT_THREE_PLUS_BASIS
        : w.HOUSE_RIGHT_ONE_EACH_BASIS
      : effectiveHouseCount >= 3
        ? w.THREE_PLUS_BASIS
        : w.TWO_HOUSE_BASIS;
  if (contract > announcement) {
    // SR1225-07 — 지구 한정 지정 뒤 동 전체가 지정된 동: 지구 밖이면 지정 구간이 늦게 시작해 이 호가 성립하는데 지구 답이 없다(결론을 가를 때만).
    const district = sellingHouse.inDesignatedDistrict === undefined ? designatedDistrictsForCode(sellingHouse.regionCode)[0] : undefined;
    const outsideStart = district && governingDesignationStart(sellingHouse.regionCode, format(input.transferDate, "yyyy-MM-dd"), false);
    const outsideAnnouncement = outsideStart ? w.ANNOUNCEMENT_DATES[outsideStart] : undefined;
    if (!district?.appliesTo || !outsideAnnouncement || contract > outsideAnnouncement) return {};
    const until = district.appliesTo.split("-").map(Number).join(".");
    return {
      districtNotice:
        `양도 주택 소재지(${district.area})는 ${until}.까지 「${district.district}」만 조정대상지역이었는데 지구 안인지 고르지 않아, 지구 안으로 보고 ` +
        `그 지정의 공고일로 공고 전 매매계약 중과 배제(${basis})를 판정했습니다(확인 필요) — 소재지 아래에서 「지구 안·밖」을 고르세요.`,
    };
  }
  const effective = start === announcement ? "" : ` — 지정 효력 ${start}`;
  return {
    reason: {
      type: "pre_designation_contract",
      detail: `양도 매매계약일(${contract})이 조정대상지역 공고일(${announcement}${effective}) 이전 + 계약금 수령 증빙 확인 — 중과 배제 (${basis})`,
    },
  };
}

/**
 * 「법 제95조제4항에 따른 보유기간이 10년 … 이상인 주택을 2020년 6월 30일까지 양도하는 경우 그 해당 주택」 —
 * 영 §167의3①12호 · §167의4③6호 · §167의10①12호 · §167의11①11호(2020.2.11. 신설 · 2019.12.17. 이후 양도분 —
 * 제30395호 부칙 제18조). 네 호의 문언이 같고, 세대의 주택·권리 수로 호만 갈린다.
 *
 * 보유기간 기산일은 `resolveSurchargeHoldingStart`가 정한다(MHS2612-MS-16·MS-24 — 이월과세 증여자 취득일 · 원조합원 기존건물 취득일 ·
 * 지분 취득일 · 상속개시일 · 행 취득일). 12의2호 판정(아래 `meetsSuspensionHolding`)과 같은 leaf를 쓴다.
 */
function resolveLongHoldingTemporaryExclusion(
  input: MultiHouseSurchargeInput,
  sellingHouse: HouseInfo | undefined,
  effectiveHouseCount: number,
  countedRightCount: number,
): ExclusionReason | undefined {
  const w = LONG_HOLDING_TEMPORARY_EXCLUSION;
  if (!sellingHouse || input.transferDate < w.FROM || input.transferDate > w.UNTIL) return undefined;
  // 「법 제95조제4항에 따른 보유기간」 — 초일(취득일) 산입(유형 C · MST 214261 실독 · E-11).
  const years = calculateHoldingPeriod(resolveSurchargeHoldingStart(sellingHouse).date, input.transferDate).years;
  if (years < w.MIN_HOLDING_YEARS) return undefined;
  const basis =
    countedRightCount > 0
      ? effectiveHouseCount >= 3
        ? w.HOUSE_RIGHT_THREE_PLUS_BASIS
        : w.HOUSE_RIGHT_ONE_EACH_BASIS
      : effectiveHouseCount >= 3
        ? w.THREE_PLUS_BASIS
        : w.TWO_HOUSE_BASIS;
  return {
    type: "long_holding_10y_until_2020_06_30",
    detail: `보유기간 ${years}년(10년 이상) · 2020.6.30.까지 양도 — 중과 배제 (${basis})`,
  };
}

// ============================================================
// Step 3: 중과세 배제 사유 판단 (소령 §167-10, §167-3 ①)
// ============================================================

export function determineSurchargeExclusion(
  input: MultiHouseSurchargeInput,
  effectiveHouseCount: number,
  suspensionRules: SurchargeSpecialRulesData | null,
  /**
   * 호출 시그니처 호환용 — 더 읽지 않는다. 11호(유일한 소비자)는 `governingDesignationStart`가 정적 명부
   * (`REGULATED_REGIONS` — Step 2 `isRegulatedByBjdCode`와 같은 원천)를 직접 본다. 이 투영본은 하위 규칙
   * (동 편입·읍면 제외)을 버린 축약본이라 10자리 코드를 판정할 수 없었다(계획서 §1.1 · 결함 D-1·D-4).
   */
  _regulatedAreaHistory: RegulatedAreaHistory | null,
  excludedHouseIds: Set<string>,
  /** #2a: 오케스트레이터 Step 1.5에서 §167의3⑨ 차감이 적용됐는지 — 2023.2.28. 전 양도의 합가 의제 판정이 갈린다(SR1225-61 · `resolveDeemedAfterSubtraction`) */
  marriageSubtractionApplied: boolean,
  /**
   * `effectiveHouseCount` 중 산입된 조합원입주권·분양권 수(E-14c) — 의제 배제 호를 가른다
   * (주택만 → 15호·13호 / 권리 포함 → §167의11①13호·§167의4③7호). 미제공은 0(주택만 — 직접 호출 하위호환).
   */
  countedRightCount = 0,
  /** 산입된 조합원입주권·분양권(E-14f — 구 §167의11①6·7호 「합침으로써」 판정). 미제공은 빈 목록. */
  countedRights: readonly PresaleRight[] = [],
): {
  isExcluded: boolean;
  exclusionReasons: ExclusionReason[];
  /** 배제 1(1세대1주택 의제)로 배제했는가 — 의제에 딸린 고지(SR1225-45)를 사유 type과 의제 basis 대조 없이 가른다 */
  excludedByDeemed?: true;
  isSuspended: boolean;
  suspensionBasis?: "a" | "na" | "da";
  suspensionDeadline?: Date;
  /**
   * 판정하지 못한 배제 호 — 중과가 남는 경로에서 실린다.
   */
  warnings?: string[];
} {
  const exclusionReasons: ExclusionReason[] = [];
  const sellingHouse = input.houses.find((h) => h.id === input.sellingHouseId);

  // 배제 1: 1세대1주택 의제 — 영 §167의10①15호 · §167의3①13호 · §167의11①13호 · §167의4③7호(같은 문언).
  // 2요소: ① 의제 성립 — caller가 **비과세 정본으로 선판정**해 주입한다(`resolveSurchargeDeemedOneHouse`).
  //   여기서 재판정하지 않는다 — 종전 배제 2(혼인)·3(동거봉양)은 자체 판정이라 2주택·먼저 양도·합가 전
  //   취득·§154① 요건이 빠져 비과세와 어긋났다(계획서 transfer-review-4-defects D9).
  // ② §154① 요건 모두 충족 — 미제공(?? true)은 충족 간주(직접 호출 하위호환).
  // 어느 호가 받는지(주택·권리 수 · 인용 특례 조문 · 양도일 연혁)는 `resolveDeemedSurchargeExclusion` (E-14b·c).
  const { reason: deemedReason, notices: deemedNotices } = resolveDeemedSurchargeExclusion(
    input,
    effectiveHouseCount,
    countedRightCount,
    marriageSubtractionApplied,
    countedRights,
  );
  if (deemedReason) {
    exclusionReasons.push(deemedReason);
    return { isExcluded: true, exclusionReasons, excludedByDeemed: true, isSuspended: false, ...(deemedNotices.length > 0 ? { warnings: deemedNotices } : {}) };
  }

  // 배제 4: ⑪ 공고일 이전 매매계약 + 계약금 수령 증빙 — 2018.8.28. 이후 양도분부터(제29242호 부칙 제5조 · E-14j)
  const preDesignation = resolvePreDesignationContractExclusion(
    input,
    sellingHouse,
    effectiveHouseCount,
    countedRightCount,
  );
  if (preDesignation.reason) {
    exclusionReasons.push(preDesignation.reason);
    return { isExcluded: true, exclusionReasons, isSuspended: false };
  }
  const warnings = preDesignation.warning ? [preDesignation.warning] : undefined;

  // 보유 10년 이상 · 2019.12.17. ~ 2020.6.30. 양도분 (E-14j)
  const longHolding = resolveLongHoldingTemporaryExclusion(input, sellingHouse, effectiveHouseCount, countedRightCount);
  if (longHolding) {
    exclusionReasons.push(longHolding);
    return { isExcluded: true, exclusionReasons, isSuspended: false };
  }

  // 양도 주택 **자체**가 §167의3①2호~8호·8호의2에 해당하는 경우의 배제.
  //
  // 근거가 주택 수에 따라 갈린다:
  //   3주택 이상 → §167의3① 각 호 **직접**
  //   2주택      → §167의10①**2호**「제167조의3제1항제2호부터 제8호까지 및 제8호의2 중
  //                어느 하나에 해당하는 주택」 — **준용**
  // ⚠️ 2026-07-31 정정(계획서 F-7): 종전에는 `>= 3` 게이트라 **2주택에서 하나도 적용되지 않았다.**
  //    3주택이면 배제되는데 2주택이면 중과되는 역전이었고 과다과세 방향이었다.
  //    2호 장기임대·7호 상속 5년도 D16(2026-09-18)부터 여기서 판정한다 — 종전에는 주택 수에서
  //    빼는 바람에 양도 주택 자체가 상속 5년이면 그 주택을 뺀 나머지로 중과했다(과다).
  if (effectiveHouseCount >= 2 && sellingHouse) {
    // MHS2612-MS-41 — 권리 수를 함께 본다(주택·권리 각 1개 세대는 §167의11①2호, 합 3 이상은 §167의4③2호 준용)
    const selfBasis = (threeHouse: string) => selfExclusionBasis(threeHouse, { countedRightCount, effectiveHouseCount });
    // 12호(가~라목) 양도 주택 자체 — 3주택+ §167의3①12호 · 2주택 §167의10①12호 · 주택+권리 각 1 §167의11①11호 · 합 3+ §167의4③6호
    const twelveHoSelfBasis = (threeHouse: string) =>
      countedRightCount > 0
        ? effectiveHouseCount >= 3
          ? MULTI_HOUSE.SECOND_HOME_SELF_HOUSE_RIGHT_3PLUS_BASIS
          : MULTI_HOUSE.SECOND_HOME_SELF_HOUSE_RIGHT_ONE_EACH_BASIS
        : effectiveHouseCount >= 3
          ? threeHouse
          : MULTI_HOUSE.SECOND_HOME_SELF_TWO_HOUSE_BASIS;

    if (isSurchargeExemptInherited(sellingHouse, input.transferDate)) {
      exclusionReasons.push({
        type: "inherited_house_5years",
        detail: `§155②에 해당하는 상속주택 — 상속개시일(${sellingHouse.inheritedDate!.toISOString().slice(0, 10)})부터 5년 이내 양도 (${selfBasis(MULTI_HOUSE.INHERITED_5Y_EXCLUSION_BASIS)})`,
      });
      return { isExcluded: true, exclusionReasons, isSuspended: false };
    }

    if (isSurchargeExemptRental(sellingHouse, input.transferDate)) {
      exclusionReasons.push({
        type: "long_term_rental_house",
        detail: `장기임대주택 양도 (${selfBasis(MULTI_HOUSE.LONG_TERM_RENTAL_EXCLUSION_BASIS)})`,
      });
      return { isExcluded: true, exclusionReasons, isSuspended: false };
    }

    // 민특법 §6①3호 후단 — 의무기간 후 말소 신청한 장기임대주택은 그 주택 양도에서만 배제(536 · 3076 · 1329).
    if (isAfterDutyCancelledRentalExempt(sellingHouse, input.transferDate)) {
      exclusionReasons.push({
        type: "long_term_rental_house",
        detail: afterDutyExclusionDetail(sellingHouse, selfBasis(MULTI_HOUSE.LONG_TERM_RENTAL_EXCLUSION_BASIS)),
      });
      return { isExcluded: true, exclusionReasons, isSuspended: false };
    }

    if (isMortgageExecutionWithin3Years(sellingHouse, input.transferDate)) {
      exclusionReasons.push({
        type: "mortgage_execution_3years",
        // 응당일 당일·§161 연장일은 만 연수가 3이라 「N년」 표기가 「3년 미경과」와 모순된다 — 기간 문언으로 적는다(E-11).
        detail: `저당권 실행·채권변제 취득(${sellingHouse.acquisitionDate.toISOString().slice(0, 10)})부터 3년이 경과하지 아니한 양도 (${selfBasis(MULTI_HOUSE.MORTGAGE_EXECUTION_8HO)})`, // SR1225-100
      });
      return { isExcluded: true, exclusionReasons, isSuspended: false };
    }

    if (sellingHouse.isEmployeeHousing && (sellingHouse.freeProvisionYears ?? 0) >= 10) {
      exclusionReasons.push({
        type: "employee_housing_10years",
        detail: `사원용 주택 ${sellingHouse.freeProvisionYears}년 무상 제공 (10년 이상) (${selfBasis(MULTI_HOUSE.EMPLOYEE_HOUSING_4HO)})`, // SR1225-100
      });
      return { isExcluded: true, exclusionReasons, isSuspended: false };
    }

    if (sellingHouse.isTaxSpecialExemption || sellingHouse.isUnsoldHousing) {
      exclusionReasons.push({
        type: "tax_special_exemption",
        // 자동 판정(STEP 0.45 감면 적격)과 자기 선언(5호 토글)을 문구로 구분한다 — 둘이 같은 글자라 감면 「적용 불가」 카드와
        //   「조특법 특례」 배제가 함께 나와도 출처를 알 수 없었다(리뷰 US-19).
        detail: sellingHouse.isUnsoldHousing && !sellingHouse.isTaxSpecialExemption
          ? `조특법 감면 미분양·신축주택 (${surchargeExclusionBasis(undefined, { countedRightCount, effectiveHouseCount })})`
          : sellingHouse.taxSpecialExemptionAutoId // SR1225-100 — 근거 조문(자동 판정 id로 3호·5호 구분)
            ? `조세특례제한법 특례 적용 주택 — 입력한 감면의 요건 판정으로 적용 (${surchargeExclusionBasis(sellingHouse.taxSpecialExemptionAutoId, { countedRightCount, effectiveHouseCount })})`
            : `조세특례제한법 특례 적용 주택 — 「조특법 감면주택」 선언으로 적용 (${surchargeExclusionBasis(undefined, { countedRightCount, effectiveHouseCount })})`,
      });
      return { isExcluded: true, exclusionReasons, isSuspended: false };
    }

    if (sellingHouse.isCulturalHeritage) {
      exclusionReasons.push({ type: "cultural_heritage", detail: `국가유산(문화재) 주택 (${selfBasis(MULTI_HOUSE.CULTURAL_HERITAGE_6HO)})` }); // SR1225-100
      return { isExcluded: true, exclusionReasons, isSuspended: false };
    }

    if (isDayCareCenterExempt(sellingHouse, input.transferDate)) {
      exclusionReasons.push({
        type: "daycare_center_5years",
        detail: sellingHouse.dayCareInUse
          ? `어린이집 ${sellingHouse.dayCareOperationYears}년 사용 · 양도일 현재 사용 중 (${selfBasis(MULTI_HOUSE.DAYCARE_8_2_BASIS)})`
          : `어린이집 ${sellingHouse.dayCareOperationYears}년 사용 · 사용하지 않게 된 날(${sellingHouse.dayCareEndDate!.toISOString().slice(0, 10)})부터 6개월이 경과하지 않은 양도 (${selfBasis(MULTI_HOUSE.DAYCARE_8_2_BASIS)})`,
      });
      return { isExcluded: true, exclusionReasons, isSuspended: false };
    }

    if (isTaxIncentiveRentalHousingExempt(sellingHouse, input.transferDate)) {
      exclusionReasons.push({
        type: "tax_incentive_rental",
        detail: `조특법 감면 장기임대주택 (국민주택 ${calcTaxIncentiveRentalPeriodYears(sellingHouse, input.transferDate)}년 임대) (${selfBasis(MULTI_HOUSE.TAX_INCENTIVE_RENTAL_3_BASIS)})`, // SR1225-100
      });
      return { isExcluded: true, exclusionReasons, isSuspended: false };
    }

    // 소형 신축·미분양(§167의3①12호)은 위 준용 범위(2~8·8의2) 밖이지만 §167의10①**12호**가
    // 별도로 준용하므로 2주택에서도 성립한다. 통상은 `countEffectiveHouses`가 주택 수에서
    // 먼저 빼므로 여기까지 오지 않는 backstop이다.
    if (isSmallNewHouseSpecial(sellingHouse, input.transferDate)) {
      exclusionReasons.push({
        type: "small_new_house",
        // SR1225-100 — 근거는 다·라목과 같은 네 갈래(세대 주택·권리 수). 주택 수 산정 문구(`formatSmallNewHouseDetail`)는 그대로 둔다
        detail: `${formatSmallNewHouseDetail(sellingHouse)} — 중과 배제 (${twelveHoSelfBasis(MULTI_HOUSE.SMALL_NEW_HOUSE_12_A_B)})`, // MHS2612-MS-53
      });
      return { isExcluded: true, exclusionReasons, isSuspended: false };
    }

    // 다·라목(인구감소지역·관심지역 세컨드홈)도 같은 12호다. `countEffectiveHouses`가 양도 주택을 주택 수에서
    // 빼도 나머지가 2채 이상이면 여기에 닿는다 — 종전에는 가·나목만 봐서 세컨드홈을 팔면 나머지 주택 수로
    // 중과했다. 주택 수 산정과 같은 술어(`resolvePopulationDeclineSecondHome`)를 쓴다(경고는 산정 단계가 이미 냈다).
    if (resolvePopulationDeclineSecondHome(sellingHouse, input.houses, input.presaleRights, input.transferDate)?.qualifies) {
      const basis = twelveHoSelfBasis(MULTI_HOUSE.SECOND_HOME_SELF_THREE_HOUSE_BASIS);
      exclusionReasons.push({
        type: "population_decline_second_home",
        detail: `양도 주택이 인구감소지역 세컨드홈(취득 ${sellingHouse.acquisitionDate.toISOString().slice(0, 10)}) — 중과 배제 (${basis})`,
      });
      return { isExcluded: true, exclusionReasons, isSuspended: false };
    }
  }

  // 2주택 전용 배제 (소령 §167-10 ①)
  if (effectiveHouseCount === 2 && sellingHouse) {
    const hh = { countedRightCount, effectiveHouseCount }; // MHS2612-MS-41
    const otherEffectiveHouses = input.houses.filter(
      (h) => h.id !== input.sellingHouseId && !excludedHouseIds.has(h.id),
    );

    // ④ §167의10①4호 「제155조제8항에 따른 수도권 밖에 소재하는 주택」.
    //   15호(§155 의제)를 거치지 않는 **별개 호**다. caller가 §155⑧ 요건을 판정해 주입한다.
    //   #16 — 슬롯 주택 수가 제외 후 값이라(③ 공동상속 소수지분·조특법 제외 등) ⑧ 주택이 중과 주택 수 밖에 있어도
    //   슬롯이 선다. 4호는 ⑧ 주택이 중과 주택 수 2채 **안**(양도 주택 또는 다른 효과 주택)에 있을 때만 배제한다.
    //   명부 행에 ⑧ 표시가 하나도 없으면(명부 없는 합성 주택·세대 단위 레거시 선언) 종전 대리 지표 —
    //   다른 효과 주택이 상속주택이면 그 주택은 §155⑧ 주택이 아니다 — 를 쓴다.
    //   ⑧ 주택은 「각각 1개씩」이라 한 채다 — 세대 판정(`findUnavoidableOutsideCapitalRow`)이 사유·해소일을 읽는 **첫 ⑧ 행**을
    //   여기서도 본다. 종전 `some`은 둘째 행이 2채 안이면 통과시켜, 첫 행의 사실로 선 슬롯을 다른 행의 위치로 배제했다
    //   (⑧·⑫가 둘째 행을 막는다 — `duplicateUnavoidableOutsideCapitalRows`).
    const uocRow = input.houses.find((h) => h.isUnavoidableOutsideCapital === true);
    const uocInTwoHouses =
      uocRow === undefined
        ? !otherEffectiveHouses.some(isHeirInheritedHouse)
        : uocRow === sellingHouse || otherEffectiveHouses.includes(uocRow);
    if (input.unavoidableOutsideCapitalHouse && uocInTwoHouses) {
      exclusionReasons.push({
        type: "unavoidable_outside_capital",
        detail: `부득이한 사유로 취득한 수도권 밖 주택 보유 — ${twoRegimeLabel(hh)} (${twoRegimeBasis("outside_capital", hh)})`, // MHS2612-MS-41
      });
      return { isExcluded: true, exclusionReasons, isSuspended: false };
    }

    /**
     * 3호·7호는 **양도하는 주택 자신**에도 적용된다 — ① 본문이 「각 호의 어느 하나에 해당하지
     * **않는** 주택」을 중과 대상으로 한다(F-3에서 9호에 대해 확인한 것과 같은 독법). 종전에는
     * 다른 주택만 봐서 양도 주택이 소송 취득·부득이 취득이어도 중과했다(F-16).
     * 다른 주택이 해당하는 경로의 근거는 10호(「1호부터 7호까지…를 제외하고 1개의 주택만」)다 —
     * 3호·7호는 9호와 달리 그 인용 범위 **안**이라 결론이 같다. 근거 인용만 나누어 적는다.
     */
    // MHS2612-MS-41 — 양도 주택 자신이 해당하면 세대 구성(`hh`)으로 조문을 고른다. 다른 주택이 해당하는 경로의 근거는 §167의10①10호인데
    //   §167의11에는 10호에 대응하는 호가 없다. 주택·권리 각 1개 세대에서 다른 주택이 이 경로로 닿으려면 양도 주택이 주택 수에서 빠져야 하는데,
    //   그 사유는 모두 앞 단계가 먼저 끝낸다(소수지분 Step 4.6 · 1호 Step 4.5 · 12호 가·나·다·라목은 위 자기 배제) —
    //   그래서 여기 다른 주택 경로는 권리 0인 2주택에서만 닿는다(MHS2612-COINH 뒤. 과거 P-06-V3의 이 경로 유추 분기는 삭제했다 — 오케스트레이터 부득이 미입력 경고 유추는 별도로 남음).
    const basisFor = (h: HouseInfo, kind: "unavoidable" | "litigation", legacyClause: string) =>
      h === sellingHouse ? twoRegimeBasis(kind, hh) : `${legacyClause}·${MULTI_HOUSE.TWO_HOUSE_ONLY_GENERAL}`;
    const labelFor = (h: HouseInfo) => (h === sellingHouse ? twoRegimeLabel(hh) : "2주택 중과배제");
    const subjectOf = (h: HouseInfo) => (h === sellingHouse ? "양도하는 주택이 해당" : "해당 주택 보유");

    // ③ 취학·근무상 형편·질병 등 부득이한 사유
    const unavoidableHouse = matchesUnavoidableReason(sellingHouse, input.transferDate)
      ? sellingHouse
      : otherEffectiveHouses.find((h) => matchesUnavoidableReason(h, input.transferDate));
    if (unavoidableHouse) {
      exclusionReasons.push({
        type: "unavoidable_reason_two_house",
        detail:
          `취학·근무상 형편·질병 요양 등 부득이한 사유로 취득한 주택 (취득 당시 기준시가 3억 이하·` +
          `1년 이상 거주) — ${subjectOf(unavoidableHouse)} · ${labelFor(unavoidableHouse)} ` +
          `(${basisFor(unavoidableHouse, "unavoidable", MULTI_HOUSE.TWO_HOUSE_UNAVOIDABLE)})`,
      });
      return { isExcluded: true, exclusionReasons, isSuspended: false };
    }

    // ⑦ 소송 취득/진행 중 주택
    const litigationHouse = matchesLitigationHousing(sellingHouse, input.transferDate)
      ? sellingHouse
      : otherEffectiveHouses.find((h) => matchesLitigationHousing(h, input.transferDate));
    if (litigationHouse) {
      const basis = basisFor(litigationHouse, "litigation", MULTI_HOUSE.TWO_HOUSE_LITIGATION);
      const detail = litigationHouse.litigationAcquisitionDate
        ? `소송 확정판결(${litigationHouse.litigationAcquisitionDate.toISOString().slice(0, 10)})부터 3년 이내 — ${subjectOf(litigationHouse)} · ${labelFor(litigationHouse)} (${basis})`
        : `소송 진행 중인 주택 — ${subjectOf(litigationHouse)} · ${labelFor(litigationHouse)} (${basis})`;
      exclusionReasons.push({ type: "litigation_housing_two_house", detail });
      return { isExcluded: true, exclusionReasons, isSuspended: false };
    }

    // §167의10①10호 — 「제1호부터 제7호까지의 규정에 해당하는 주택을 제외하고 1개의 주택만을
    //   소유하고 있는 경우 그 해당 주택」. 「제1호부터 제7호」는 §167의10① **자신의** 호다(V-1) —
    //   2호가 §167의3①2호~8호·8호의2(장기임대·감면임대·사원용·조특법·국가유산·상속 5년·저당권·
    //   어린이집)를 준용한다. 3호(부득이)·4호(§155⑧)·7호(소송)는 위에서 따로 본다.
    //   종전에는 7호·2호를 주택 수에서 빼 1주택으로 만들었고, 사원용 등 나머지 2호 주택은 이 호가
    //   없어 +20%p 중과였다(D16).
    //   §167의3④(②로 준용) — 의무기간만 모자란 임대주택등도 여기서는 장기임대주택등으로 본다(F-10).
    const otherIsExcludable = otherEffectiveHouses.find((h) => isExcludableForGeneralHouse(h, input.transferDate));
    if (otherEffectiveHouses.length === 1 && otherIsExcludable) {
      const reason = getGeneralHouseExcludeReason(otherIsExcludable, input.transferDate);
      exclusionReasons.push({
        type: "only_general_two_house",
        detail: `다른 주택이 ${reason}에 해당 — 그 주택을 제외하고 1주택만 소유 (${MULTI_HOUSE.TWO_HOUSE_ONLY_GENERAL})`,
      });
      return { isExcluded: true, exclusionReasons, isSuspended: false };
    }

    /**
     * 9호 「**주택의 양도 당시** 기준시가가 1억원 이하인 주택」 — 배제되는 것은 **양도하는 주택 자신**이다
     * (① 본문이 「각 호의 어느 하나에 해당하지 **않는** 주택」을 중과 대상으로 한다). 단서로 정비구역·
     * 사업시행구역 소재 주택은 빠진다. 10호(유일 일반주택)는 **1호~7호**만 인용하므로 **다른 주택**이
     * 1억 이하인 것은 배제 근거가 되지 않는다(F-3 — 종전에는 다른 주택의 취득 시 공시가격을 봤다).
     */
    // 0은 「1억 이하」가 아니라 **미입력**이다(④가 양도 당시 기준시가 공란을 0으로 보낸다).
    // 미입력을 납세자 유리로 읽어 조용히 배제하지 않는다 — 판정 불가는 경고로 알린다(`multi-house-surcharge.ts`).
    const sellingTransferPrice = sellingHouse.transferOfficialPrice ?? sellingHouse.officialPrice;
    if (
      sellingTransferPrice > 0 &&
      sellingTransferPrice <= LOW_PRICE_SMALL_HOUSE_CAP &&
      !sellingHouse.isRedevelopmentZone &&
      !sellingHouse.redevelopmentZoneUnknown // MHS2612-MS-05 「모름」 = 9호 불성립(경고는 `multi-house-surcharge.ts`)
    ) {
      exclusionReasons.push({
        type: "low_price_two_house",
        detail:
          `양도 당시 기준시가 ${sellingTransferPrice.toLocaleString("ko-KR")}원(1억 이하) — ` +
          `${twoRegimeLabel(hh)} (${twoRegimeBasis("small_house", hh)})`, // MHS2612-MS-41
      });
      return { isExcluded: true, exclusionReasons, isSuspended: false };
    }
  }

  // 한시 유예 판단 (§167의3①12의2·§167의10①12의2: 보유 2년 이상 + 가·나·다목)
  const surchargeKey = effectiveHouseCount >= 3 ? "multi_house_3plus" : "multi_house_2";
  let suspended = false;
  let suspensionBasis: "a" | "na" | "da" | undefined;
  let suspensionDeadline: Date | undefined;

  // 12의2 본문: 양도 주택 보유기간 2년 이상 요건(§95④ 기산). 미충족 시 배제(suspension) 부적용
  // → 기존 §104 경로(단기 단일세율 vs 기본+중과 비교과세)로 처리. 기산일은 `resolveSurchargeHoldingStart`가 정한다
  //   (MHS2612-MS-16·MS-24 — 원조합원 기존건물 취득일 · 상속개시일 · 이월과세 증여자 취득일 · 지분 취득일 · 행 취득일).
  //   E-11 — §95④ 보유기간은 초일 산입(`meetsSurchargeSuspensionHolding` — ⑤ 화면 게이트와 같은 함수).
  const meetsSuspensionHolding = sellingHouse
    ? meetsSurchargeSuspensionHolding(resolveSurchargeHoldingStart(sellingHouse).date, input.transferDate)
    : false;

  // 2022.5.10. 전 양도분에는 12의2(가·나·다목 모두)가 없다 — 제32654호 부칙 제4조(E-14k).
  //   가목 게이트(`checkGracePeriodExemption`)는 상한만 보므로 여기서 함께 닫는다.
  if (
    meetsSuspensionHolding &&
    !isBeforeSurchargeSuspensionStart(input.transferDate)
  ) {
    if (input.gracePeriod && suspensionRules?.surcharge_suspended) {
      const typeMatches =
        !suspensionRules.suspended_types ||
        suspensionRules.suspended_types.includes(surchargeKey);
      if (typeMatches) {
        const result = checkGracePeriodExemption(
          input.transferDate,
          input.gracePeriod,
          sellingHouse?.regionCode,
        );
        suspended = result.suspended;
        suspensionBasis = result.basis;
        suspensionDeadline = result.deadline;
      }
    } else if (suspensionRules) {
      suspended = isSurchargeSuspended(suspensionRules, input.transferDate, surchargeKey);
      // SR1225-118 — 양도일 창(가목)으로 유예했다. 보유 2년 게이트 안이라 가목 요건이 모두 섰다.
      if (suspended) suspensionBasis = "a";
    }
  }

  // MHS2612-MS-10 — 중과 배제 여부가 갈릴 때만(앞선 배제가 서거나 12의2 유예로 결론이 같으면 내지 않는다).
  const terminalWarnings = suspended
    ? warnings
    : [...(warnings ?? []), ...(preDesignation.districtNotice ? [preDesignation.districtNotice] : []), ...deemedNotices];
  return {
    isExcluded: false,
    exclusionReasons,
    isSuspended: suspended,
    ...(suspensionBasis ? { suspensionBasis } : {}),
    ...(suspensionDeadline ? { suspensionDeadline } : {}),
    ...(terminalWarnings && terminalWarnings.length > 0 ? { warnings: terminalWarnings } : {}),
  };
}
