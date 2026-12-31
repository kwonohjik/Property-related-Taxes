/**
 * 1세대1주택 비과세 — **보유·거주 요건 + 농어촌·부득이한 사유** (소득세법 §89①3호·시행령 §154·§155⑦⑧)
 *
 * `transfer-tax-exemption-requirements.ts`가 802줄로 파일 크기 정책(트리거 800·착지 ≤700)을
 * 다시 넘겨 분리했다(2026-10-05, 리드 전달). 이음매는 「§154① 보유·거주(+§155⑦⑧ 농어촌·부득이)」와
 * 「§155①④⑤ 일시적 2주택·합가 의제 묶음」 사이다 — 후자는 상호 순환 참조가 있어(선행 계획서
 * `one-house-judgment-merge-house-link.plan.md` §7-2) 따로 떼어 `one-house/merge-deeming.ts`로
 * 옮겼다. 의존은 **이 파일 → 없음**(단방향 끝점)이고, `merge-deeming.ts`가 이 파일의
 * `ExemptionReqInput`·`resolveExemptionProviso`·`qualifiesRuralHouse`를 가져다 쓴다.
 *
 * 하위 호환: `transfer-tax-exemption-requirements.ts`가 이 모듈을 통째로 재수출하므로
 * **기존 import 경로는 무변경**이다(memory `feedback_800line_split_export_preservation`).
 *
 *   E-4: §154① 보유·거주 요건 (§155⑥⑦⑧ 특수주택 술어는 `transfer-tax-exemption-special-houses.ts` — 2026-11-20 분리 · 재수출)
 */

import { differenceInMonths, format } from "./utc-date";
import { isWithinDeadline } from "./civil-period";
import { calculateHoldingPeriod, CONVERSION_EXEMPTION_CUTOFF } from "./tax-utils";
import { EXEMPTION_PROVISO_CONST } from "./legal-codes";
import { isRegulatedByBjdCode } from "./data/regulated-areas";
import { OVERSEAS_DEPARTURE_ONE_HOUSE_TRANSFER_START } from "./data/overseas-departure-one-house-era";
import { qualifiesWinWinRental } from "./transfer-tax-exemption-residence-waivers";
import { resolveRental4hoRegistration } from "./one-house/rental-registration-4ho";
import { applyFinalOneHouseRestart, capResidenceMonthsAtRestart, resolveFinalOneHouseRestart } from "./one-house/final-house-restart";
import { resolveExpropriationRemnantYears } from "./data/expropriation-remnant-era";
import {
  expropriationNoticeDateRequirementApplies,
  overseasTwoYearDeadlineApplies,
} from "./data/one-house-154-1-proviso-era";
import { sameHouseholdInheritanceHoldingStart } from "./one-house/same-household-inheritance-start";
import { giftHouseholdHoldingStart, resolveGiftResidenceDates } from "./one-house/gift-household-basis";
import { resolveExemptionRequirementResidenceMonths } from "./one-house/residence-months";
// §154⑧3호 통산 거주 개월 · 증여 전 동일세대 거주 개월 — 800줄 정책 분리(2026-10-14). 재수출로 기존 import 경로는 무변경이다.
export {
  consolidateResidenceMonths,
  resolveExemptionResidenceMonths,
  resolveExemptionRequirementResidenceMonths,
} from "./one-house/residence-months";
import { excludeNonHousingUseHoldingPeriod } from "./one-house/non-housing-use-holding";
import { selfRebuildAggregation } from "./one-house/self-rebuild-aggregation";
import { excludeNonResidentHoldingPeriod } from "./one-house/non-resident-holding";
import { requiredOneHouseHoldingYears } from "./one-house/non-resident-holding";
import {
  resolveCapitalNewTownResidenceYears,
  capitalNewTownLocation,
  isCapitalNewTownResidenceEra,
  type CapitalNewTownLocation,
} from "./data/one-house-holding-residence-era";
import type { TransferTaxInput } from "./types/transfer.types";
import type { OneHouseSpecialRulesData } from "./schemas/rate-table.schema";

// §155⑥⑦⑧ 특수주택 술어 — 800줄 정책 분리(2026-11-20). 재수출로 기존 import 경로는 무변경이다.
export * from "./transfer-tax-exemption-special-houses";

/**
 * 거주요건 판정 입력 — TransferTaxInput의 부분집합. UI(Step4 안내 메시지)와 엔진이 공용.
 * resolveExemptionProviso·resolveWasRegulatedAtAcquisition·meetsOneHouseResidenceRequirement 입력.
 */
export type ResidenceReqInput = Pick<
  TransferTaxInput,
  | "acquisitionDate"
  | "transferDate"
  | "residencePeriodMonths"
  | "residenceIntervals"
  | "oneHouseExemptionProviso"
  | "regionCode"
  | "regionInDesignatedDistrict"
  | "wasRegulatedAtAcquisition"
  | "residenceTransitionAcquisitionDate"
  // #12 — 토지 출자 원조합원 완공APT의 입주권 전환 시점 예외(재산세제과-584). 판정 입력 번역이 싣는 내부 값.
  | "residenceRightConversionDate"
  | "acquisitionCause"
  | "decedentSameHouseholdBeforeInheritance"
  | "decedentCohabitationResidenceMonths"
  // M4 — 동일세대 상속이면 거주요건의 「취득 당시」도 동일세대 보유 개시일로 옮긴다.
  | "decedentCohabitationHoldingStartDate"
  // §154⑧1호 자가 재건축 — 보유·거주 통산과 거주요건 기준일(`one-house/self-rebuild-aggregation.ts`)
  | "selfRebuiltHouse"
  // §154⑤ 단서 — 비주택을 주택으로 용도변경한 경우 보유기간을 주거용 사용일부터 기산한다.
  | "nonHousingToHousingConversion"
  // §155의3① — 상생임대주택은 §154①·§155⑳1호·§159의4의 **거주기간 제한을 받지 않는다**.
  // 의제 1주택 세대까지 포함하는 면제라 공통 술어가 읽는다(§155의2와 달리 경로 한정이 없다).
  | "winWinRentalHouse"
  // §154⑤ 단서(2021-01-01~2022-05-09 양도) 최종 1주택 재기산 — 보유 기산일·거주요건이 함께 읽는다(OH-22).
  | "finalOneHouseRestart"
  // 결정 #36 — 처분 이력 미답을 「순수 1주택 세대」(`isPlainSingleHouseHousehold`)에만 불성립으로 읽는다.
  | "houses"
  | "presaleRights"
  | "knownHouseExclusionCount"
  | "rentalHousingException"
  // 비거주 기간은 보유기간에서 뺀다(§154⑧2호 예외) — `one-house/non-resident.ts`.
  | "nonResidentHoldingPeriod"
  // 주택 외 용도 사용 기간도 같은 방식으로 뺀다(집행기준 89-154-24) — `one-house/non-housing-use-holding.ts`.
  | "nonHousingUsePeriod"
  // 증여받은 주택 — 증여자와 계속 같은 세대면 보유 통산·「취득 당시」 기준일을 세대 보유 시작일로 옮긴다(결정 #33·#34·#38).
  | "giftHouseholdBasis"
  // 4289 — 건물 증여 전 동일세대 거주(D2 증여). **표2 대상 판정에만** 읽는다(`resolveTable2SubjectResidenceMonths`) — 비과세 거주요건·§155⑳은 읽지 않는다.
  | "landPartDonorSameHousehold"
  | "landPartPriorHouseholdResidenceMonths"
> &
  Partial<Pick<TransferTaxInput, "householdHousingCount">>;

/**
 * §154① **보유·거주 통합** 요건 판정 입력 — `ResidenceReqInput` + 보유 기산일 backdate 1필드.
 *
 * `meetsOneHouseHoldingResidence`가 `TransferTaxInput` 전체를 요구하면 겸용주택 서브엔진처럼
 * 전체를 구성할 수 없는 호출부가 정본을 재사용하지 못한다(그 결과가 계획서 E-3 —
 * P3a가 보유 판정을 따로 구현했다가 단서 면제를 놓친 과다과세 결함).
 * **타입 전용 narrowing이며 동작은 불변**이다. 단건 엔진이 넘기는 `TransferTaxInput`은
 * 구조적으로 이 타입을 만족한다.
 */
export type ExemptionReqInput = ResidenceReqInput &
  Pick<TransferTaxInput, "decedentCohabitationHoldingStartDate" | "exemptionHoldingStartDate">;

/** §154① 단서 각호 면제 범위 라벨 (exemptReason 표시용) — 모듈 스코프 (per-call 재생성 금지) */
export const PROVISO_LABEL: Record<
  NonNullable<TransferTaxInput["oneHouseExemptionProviso"]>["reason"],
  string
> = {
  rental_5yr_residence: "1호 임대주택 거주5년",
  expropriation: "2호가 수용",
  overseas_migration: "2호나 해외이주",
  overseas_residence: "2호다 국외거주",
  unavoidable: "3호 부득이",
  pre_designation_contract: "5호 공고전계약",
  rental_registration_4ho: "4호 임대사업자 등록",
};

/** §154①2호 나·다목 「출국일 현재 1주택을 보유하고 있는 경우로서」 — 대통령령 제20618호(2008.2.22.) 시행 후 양도분 */
const OVERSEAS_HELD_AT_DEPARTURE_TRANSFER_START = new Date(OVERSEAS_DEPARTURE_ONE_HOUSE_TRANSFER_START);

/**
 * §154① 단서 각호 — 보유·거주 요건 면제 범위 판정 (소득세법 시행령 §154 ① 단서).
 * 반환: "both"(보유+거주 면제 — 1·2·3호) / "residence_only"(거주만 — 5호) / null(미선택 또는 요건 미충족).
 * 시한 상수: EXEMPTION_PROVISO_CONST (가목 5년·나다목 2년·1호 거주5년·3호 거주1년).
 */
export function resolveExemptionProviso(
  input: ResidenceReqInput,
): "both" | "residence_only" | null {
  const p = input.oneHouseExemptionProviso;
  if (!p) return null;
  const C = EXEMPTION_PROVISO_CONST;
  // §154⑧3호: 단서 각호 거주요건(3호 부득이 1년·1호 임대 5년)도 "제1항에 따른 거주기간"이므로
  // 동일세대 상속 통산과 증여 전 동일세대 거주 개월(결정 #38-7)을 반영 (favorable-only — 통산은 거주연수를 늘려 비과세 요건 충족 방향, 불리 없음).
  const residenceYears = Math.floor(resolveExemptionRequirementResidenceMonths(input) / 12);
  switch (p.reason) {
    case "expropriation":
      // 2호 가목: 사업인정 고시일 전 취득 + 양도일·수용일부터 N년 이내(2013-02-15 전 양도 2년 · 이후 5년)
      // 괄호 「사업인정 고시일 전에 취득한 주택 … 에 한한다」는 혜택을 받기 위한 **요건 사실**이다 — 고시일을 모르면(공란)
      //   불성립이다(모름 = 불성립, 결론을 가를 때만 확인 필요 고지: `one-house/era-undetermined.ts`). 수용일(아래)과 같은 fail-closed.
      //   2006.2.9. 전 양도·경과조치 구간은 이 괄호가 없다(대통령령 제19327호 부칙 제3조·제30조① — `data/one-house-154-1-proviso-era.ts`).
      if (expropriationNoticeDateRequirementApplies(input)) {
        if (!p.businessApprovalDate) return null;
        if (input.acquisitionDate >= p.businessApprovalDate) return null;
      }
      // 2026-07-29 정정(#591 감사 R7 — **세액 변경**): `?? input.transferDate` fallback은
      //   fail-open이었다. 수용일 미입력 시 `transferDate <= transferDate + 5년`이 **항상 참**이라
      //   5년 요건을 검증하지 않고 무조건 "both"(보유·거주 면제)를 줬다 → 비과세 과다.
      //   §154①2호가목의 5년은 **수용일 기산**이므로, 수용일을 모르면 요건을 판정할 수 없다
      //   → 특례 미적용(null)이 맞다. 미입력을 유리하게 추정할 근거가 없다.
      if (!p.expropriationDate) return null;
      // 기한은 양도일 연혁 — 2013-02-15 전 양도 2년 · 이후 5년(`expropriation-remnant-era.ts`).
      return isWithinDeadline(p.expropriationDate, resolveExpropriationRemnantYears(input.transferDate), input.transferDate)
        ? "both"
        : null;
    case "overseas_migration":
    case "overseas_residence": {
      // 2호 나·다목: 「세대전원이 출국하는 경우 … 출국일부터 2년 이내에 양도」 — 출국 **후** 양도만
      //   (출국 전 양도는 출국이 확정됐어도 미적용 — 재산-995 · 부동산거래-67).
      // 2008.2.22. 이후 양도분은 「출국일 현재 1주택을 보유하고 있는 경우로서」(대통령령 제20618호 부칙
      //   제3조 — 시행 후 최초 양도분) → 출국 뒤 취득한 주택은 해당 없음.
      const d = p.departureDate;
      if (!d || input.transferDate < d) return null;
      if (input.transferDate >= OVERSEAS_HELD_AT_DEPARTURE_TRANSFER_START) {
        if (input.acquisitionDate > d) return null;
        // 「출국일 현재 1주택」 — 장기임대주택 등 특례 주택도 센다(사전-2019-법령해석재산-0188). 아니오·미입력은 불성립.
        if (p.departureOnlyHouse !== true) return null;
      }
      // 「출국일부터 2년 이내에 양도」는 대통령령 제19327호(2006.2.9.)가 신설했다 — 그 전 양도분·부칙 제30조② 경과조치 구간은 기한이 없다.
      if (!overseasTwoYearDeadlineApplies({ departureDate: d, transferDate: input.transferDate })) return "both";
      return isWithinDeadline(d, C.OVERSEAS_TRANSFER_YEARS, input.transferDate) ? "both" : null;
    }
    case "unavoidable":
      // 3호: 1년 이상 거주
      return residenceYears >= C.UNAVOIDABLE_RESIDENCE_YEARS ? "both" : null;
    case "rental_5yr_residence": {
      // 1호: 「임차일부터 양도일까지의 기간 중 세대전원이 거주한 기간이 5년 이상」 — 취득 전 임차 거주 포함.
      //   전용 입력이 없으면 본문 거주기간(취득일 기산 — 이 기간 이하)으로 본다.
      // 1호 — 전용 개월은 임차일~양도일 안일 때만 쓴다(임차일 미상·초과면 본문 거주기간 — 모름 = 혜택 불성립).
      const leaseMonths =
        p.rentalLeaseStartDate && p.rentalLeaseResidenceMonths !== undefined &&
        p.rentalLeaseResidenceMonths <= differenceInMonths(input.transferDate, p.rentalLeaseStartDate) + 1
          ? p.rentalLeaseResidenceMonths
          : undefined;
      const years = leaseMonths !== undefined ? Math.floor(leaseMonths / 12) : residenceYears;
      return years >= C.RENTAL_RESIDENCE_YEARS ? "both" : null;
    }
    case "pre_designation_contract":
      // 5호: 거주만 면제 (계약금일 무주택은 ⑧ `exemption-proviso-validate.ts`·⑫ `transfer-tax-schema-household-refines.ts`로 담보)
      return "residence_only";
    case "rental_registration_4ho":
      // 삭제 전 4호: 거주만 면제 — 부칙<제30395호> 제38조 경과조치 (`one-house/rental-registration-4ho.ts`)
      return resolveRental4hoRegistration(input)?.status === "applies" ? "residence_only" : null;
    default:
      return null;
  }
}

/**
 * 거주요건(§154① 본문) 판정의 **기준일** — 「주택을 취득한 날」.
 *
 * 통상은 취득일이지만, 비주택을 주택으로 용도변경한 경우에는 **주거용으로 사용하기 시작한 날**이
 * 주택 취득 시점이다(서면-2020-부동산-5098 [부동산납세과-1247] — 거주요건은 주택 취득시점 기준).
 * 조정대상지역 지정·해제는 시점에 따라 갈리므로 이 기준일이 거주요건 유무를 바꾼다.
 *
 * ⚠️ **호출부가 기준일을 각자 고르지 않게** 여기서 한 번만 도출한다 —
 *    엔진·Step4 안내·수동 토글이 서로 다른 날짜를 보면 "화면은 통과인데 엔진은 차단"이 된다.
 */
export function resolveResidenceJudgmentDate(input: ResidenceReqInput): Date {
  return resolveResidenceJudgmentDates(input)[0];
}

/**
 * 「주택 취득 당시」 조정대상지역 판정 기준일 **후보들**. 보통 하나이고, 증여받은 주택의 세대 관계가 미확인이면
 * 증여일·증여자 취득일 둘이다(어느 하나라도 지정 중이면 요건을 적용 — 모름 = 혜택 불성립, 결정 #33).
 * 증여 기준일은 `one-house/gift-household-basis.ts`가 정한다 — 여기서 따로 고르지 않는다.
 */
export function resolveResidenceJudgmentDates(input: ResidenceReqInput): Date[] {
  return resolveResidenceJudgmentPlan(input).dates;
}

/** 후보일과 결합 방식 — `any`는 하나라도 지정 중이면 거주요건, `all`은 모두 지정 중일 때만(`gift-household-basis.ts` 표 참고). */
export function resolveResidenceJudgmentPlan(input: ResidenceReqInput): { dates: Date[]; mode: "any" | "all" } {
  const converted = input.nonHousingToHousingConversion?.residentialUseStartDate;
  if (converted) return { dates: [converted], mode: "any" };
  const inherited = sameHouseholdInheritanceHoldingStart(input);
  if (inherited) return { dates: [inherited], mode: "any" };
  if (input.giftHouseholdBasis) {
    const g = resolveGiftResidenceDates(input.giftHouseholdBasis);
    return { dates: g.judgmentDates, mode: g.mode };
  }
  // §154⑧1호 — 통산하면 「취득 당시」도 헐기 전 주택 취득일(사용자 결정 2026-12-28 · 직접 해석 없음 → 확인 필요 고지)
  return { dates: [selfRebuildAggregation(input)?.residenceReferenceDate ?? input.acquisitionDate], mode: "any" };
}


/**
 * 거주요건 경과규정(대통령령 제28293호 부칙 제2조②1호 「2017년 8월 2일 이전에 취득한 주택」) 적용 시행일 —
 * 「이 영 시행 후 최초로 양도하는 분부터」(2017.9.19.). 그 전 양도분은 부칙상 종전 규정이라 아래 용도변경 독법을 걸지 않는다
 * (해당 건은 사실상 없다 — 범위 밖).
 */
const RESIDENCE_TRANSITION_RULE_TRANSFER_START = new Date("2017-09-19");

/**
 * 용도변경 주택의 거주요건 경과규정 기준일 독법이 **이 입력에 실제로 걸리는가** (결정 #35).
 * 이월과세 경로(`residenceTransitionAcquisitionDate` — 증여 등기일)는 건드리지 않는다: 그 축의 「취득 당시」는
 * 별건(#33)에서 정하므로 이월과세가 우선하는 종전 동작을 그대로 둔다.
 */
export function usageConversionTransitionApplies(input: ResidenceReqInput): boolean {
  return (
    input.nonHousingToHousingConversion !== undefined &&
    input.residenceTransitionAcquisitionDate === undefined &&
    input.transferDate >= RESIDENCE_TRANSITION_RULE_TRANSFER_START
  );
}

/**
 * 거주요건 **경과규정 기준일** — 부칙 「2017년 8월 2일 이전에 취득한 주택」의 「취득한 날」 (결정 #35).
 *
 * 용도변경 주택(비주택 → 주택)은 **주거용 사용 개시일**이다. 소득세법 §88 7호가 「주택」을 사실상 주거용 건물로 정의하고
 * 부칙이 보호하는 대상도 「주택」이므로, 「주택으로 취득한 날」을 주거용 사용일로 읽는다. 조정대상지역 판정
 * (`resolveResidenceJudgmentDate`, 서면-2020-부동산-5098)과 **같은 날**을 본다 — 한 판정 안에서 두 날짜를 쓰던
 * 자기모순을 없앤다.
 *
 * 범위: 용도변경 주택의 경과규정 기준일만. **보유기간 기산일은 바꾸지 않는다**(2024.2.29. 전 양도분은 원취득일 —
 * `resolveBaseHoldingStartDate`). 이월과세·입주권 주택처럼 판단 축별 날짜가 다른 경로는 건드리지 않는다.
 * 의제 비과세(§155)·중과 배제(§167의10①15호)도 이 판정을 공유하므로 함께 따라온다.
 * 2017.9.19. 전 양도분(부칙상 종전 규정)에는 걸지 않는다 — 해당 건은 사실상 없다.
 */
export function resolveResidenceTransitionDate(input: ResidenceReqInput): Date {
  if (usageConversionTransitionApplies(input)) return input.nonHousingToHousingConversion!.residentialUseStartDate;
  // 증여받은 주택은 세대 관계에 따라 증여일/세대 보유 시작일(`gift-household-basis.ts`) — 조정 판정과 같은 기준이다(결정 #33).
  return (
    input.residenceTransitionAcquisitionDate ??
    sameHouseholdInheritanceHoldingStart(input) ??
    (input.giftHouseholdBasis ? resolveGiftResidenceDates(input.giftHouseholdBasis).transitionDate : undefined) ??
    selfRebuildAggregation(input)?.residenceReferenceDate ??
    input.acquisitionDate
  );
}

/**
 * 취득 당시 조정대상지역 여부 — 거주요건(§154① 본문) 판정 입력.
 *
 * regionCode(법정동코드)가 있으면 판정 기준일 기준 isRegulatedByBjdCode로 정밀 판정
 * (읍·면·동/택지지구 예외까지 반영). 없으면 wasRegulatedAtAcquisition boolean fallback (회귀 0 보장).
 * 다주택 중과(multi-house-surcharge: 양도일 기준)와 대칭 — 여기서는 취득일(용도변경 시 주거용 사용일) 기준.
 *
 * ⚠️ boolean fallback 경로는 기준일을 쓰지 않는다 — 폼이 넘긴 값을 그대로 신뢰한다.
 *    용도변경 케이스에서 정밀 판정을 받으려면 `regionCode`가 있어야 한다.
 */
export function resolveWasRegulatedAtAcquisition(input: ResidenceReqInput): boolean {
  if (input.regionCode) {
    const code = input.regionCode;
    const plan = resolveResidenceJudgmentPlan(input);
    const regulatedAt = (d: Date) =>
      isRegulatedByBjdCode(code, format(d, "yyyy-MM-dd"), input.regionInDesignatedDistrict).isRegulated;
    return plan.mode === "all" ? plan.dates.every(regulatedAt) : plan.dates.some(regulatedAt);
  }
  return input.wasRegulatedAtAcquisition === true;
}

/**
 * §154① 본문 거주요건 단독 판정 (보유요건 제외) — Step4 거주요건 안내 메시지와 엔진 공용(단일 진실).
 * true = 거주요건 충족 또는 면제. 단서면제(both·residence_only)·취득시 비조정·
 * 2017.8.3 이전 취득(경과규정)·거주 2년 이상(§154⑧3호 동일세대 상속 통산 포함) 중 하나라도 해당하면 충족.
 */
/**
 * §154① 거주요건 **판정 사유** — `meetsOneHouseResidenceRequirement`의 정본(2026-09-29 추출).
 *
 * 종전 boolean 함수의 OR 항을 **같은 순서로** 사유로 돌려준다. 요건 순차 검토 카드가
 * 「충족」과 「요건 없음」(취득 당시 비조정·경과규정)·「면제」(단서·상생임대)를 구별해야 해서 뽑았다.
 * boolean 함수는 이것에서 파생한다 — 판정 로직은 한 벌이다.
 *
 *   proviso      — §154① 단서(보유·거주 또는 거주만 면제)
 *   not_regulated — 취득 당시 조정대상지역 아님 → 거주요건 자체가 없음
 *   pre_policy   — 2017.8.2. 이전 취득(대통령령 제28293호 부칙) → 거주요건 없음
 *   win_win_rental — §155의3① 상생임대주택 → 거주기간 제한 없음
 *   met / unmet  — 거주 N년 요건 충족 여부
 */
export type OneHouseResidenceBasis =
  | "proviso"
  | "not_regulated"
  | "pre_policy"
  // #12 — 입주권 전환 완료일 현재 조정대상지역이 아니었다(토지 출자 원조합원 완공APT · 재산세제과-584·서면-2021-부동산-0965)
  | "right_conversion_not_regulated"
  | "win_win_rental"
  | "met"
  | "unmet"
  // M2 — 2003-11-20 ~ 2011-06-02 양도분인데 서울·과천·5개 신도시 밖(법정동코드로 확정)
  | "not_capital_newtown";

export function describeOneHouseResidenceRequirement(
  input: ResidenceReqInput,
  rule: Pick<
    OneHouseSpecialRulesData["one_house_exemption"],
    "regulatedAreaMinResidenceYears" | "prePolicyDate" | "prePolicyExemptResidence"
  >,
): {
  basis: OneHouseResidenceBasis;
  wasRegulated: boolean;
  residenceMonths: number;
  requiredYears: number;
  /** 서울 등 거주요건 구간 양도분일 때만 — 양도 주택 소재지 판정 */
  capitalNewTown?: CapitalNewTownLocation;
} {
  const proviso = resolveExemptionProviso(input);
  // §154① 거주요건 경과규정 — 2017.8.3(prePolicyDate) 이전 취득은 조정지역이라도 거주요건 면제.
  // 이월과세 시 acquisitionDate는 증여자(보유 기산)로 교체되므로(§95④), 경과규정 판정은
  // 수증자 실제 취득일(residenceTransitionAcquisitionDate) 사용 — §97의2는 필요경비 계산 특례에 한정.
  // M4 — 동일세대 상속은 동일세대 보유 개시일(`sameHouseholdInheritanceHoldingStart`).
  // 용도변경 주택은 주거용 사용 개시일(결정 #35 — `resolveResidenceTransitionDate`).
  const residenceTransitionDate = resolveResidenceTransitionDate(input);
  const isPrePolicy = residenceTransitionDate < new Date(rule.prePolicyDate);
  // §154⑧3호: 동일세대 상속이면 상속개시 전 동일세대 통산 거주분을 거주요건 판정에 합산.
  // §154⑤ 단서 재기산이면 재기산일 이후 거주만(재산세제과-1058 — `one-house/final-house-restart.ts`).
  const residenceMonths = capResidenceMonthsAtRestart(input, resolveExemptionRequirementResidenceMonths(input));
  const residenceYears = Math.floor(residenceMonths / 12);
  // 취득 당시 조정대상지역 — regionCode 있으면 취득일 기준 정밀 판정, 없으면 boolean fallback
  const wasRegulated = resolveWasRegulatedAtAcquisition(input);
  // M2 — 2003-11-20 ~ 2011-06-02 양도분: 서울·과천·5개 신도시 주택은 보유기간 중 거주 2년
  //   (`data/one-house-holding-residence-era.ts`). 신도시가 있는 시·구 · 주소 미입력은 요건을 적용한다
  //   (모르는 사실은 혜택 불성립 — 판정 보류 고지는 `era-undetermined.ts`).
  if (proviso !== "both" && proviso !== "residence_only" && isCapitalNewTownResidenceEra(input.transferDate)) {
    const eraYears = resolveCapitalNewTownResidenceYears(input.transferDate);
    const capitalNewTown = capitalNewTownLocation(input.regionCode);
    const eraBasis: OneHouseResidenceBasis =
      capitalNewTown === "out"
        ? "not_capital_newtown"
        : residenceYears >= eraYears
          ? "met"
          : "unmet";
    return { basis: eraBasis, wasRegulated, residenceMonths, requiredYears: eraYears, capitalNewTown };
  }
  const requiredYears = rule.regulatedAreaMinResidenceYears;
  // #12 — 입주권 전환 완료일 현재 조정대상지역이 아니었는가(명부의 지정 효력일). 주소(법정동코드)가 없으면 판정할 수 없다 → 예외 불성립.
  const notRegulatedAtRightConversion =
    input.residenceRightConversionDate !== undefined &&
    !!input.regionCode &&
    !isRegulatedByBjdCode(
      input.regionCode,
      format(input.residenceRightConversionDate, "yyyy-MM-dd"),
      input.regionInDesignatedDistrict,
    ).isRegulated;
  const basis: OneHouseResidenceBasis =
    proviso === "both" || proviso === "residence_only"
      ? "proviso"
      : !wasRegulated
        ? "not_regulated"
        : notRegulatedAtRightConversion
          ? "right_conversion_not_regulated"
          : // §154① 부칙(대통령령 제28293호) 적용례 — prePolicy 취득은 조정지역이라도 거주요건 면제
          rule.prePolicyExemptResidence && isPrePolicy
          ? "pre_policy"
          : // §155의3① 상생임대주택 — 「제154조제1항 … 을 적용할 때 거주기간의 제한을 받지 않는다」.
            // 🔑 §155의2는 여기 두지 않는다 — 경로가 한정돼 있어 공통 술어에 넣으면 샌다
            //    (`qualifiesLongTermMortgageResidenceExemption` 주석 참조).
            qualifiesWinWinRental(input)
            ? "win_win_rental"
            : residenceYears >= requiredYears
              ? "met"
              : "unmet";
  return { basis, wasRegulated, residenceMonths, requiredYears };
}

export function meetsOneHouseResidenceRequirement(
  input: ResidenceReqInput,
  rule: Pick<
    OneHouseSpecialRulesData["one_house_exemption"],
    "regulatedAreaMinResidenceYears" | "prePolicyDate" | "prePolicyExemptResidence"
  >,
): boolean {
  return describeOneHouseResidenceRequirement(input, rule).basis !== "unmet";
}

/**
 * §154① 보유·거주 요건 (단서 각호 면제 포함).
 * 본문: 보유 2년(rule.minHoldingYears) + 취득 당시 조정대상지역이면 거주 2년(거주요건은 위 헬퍼 재사용).
 * 단서: resolveExemptionProviso "both"=보유+거주 면제 / "residence_only"=거주만 면제 (소령 §154① 단서).
 * §155⑤(혼인 합가) 1세대1주택 의제 중과배제(§167의10①15호) 게이트에 재사용 — checkExemption과 단일 진실.
 */
/**
 * §154① 비과세 **보유기간 기산일** — 취득일을 옮기는 두 규정을 한 곳에서 판정한다.
 *
 *   §154⑤ 단서: 비주택 → 주택 용도변경 시 **주택으로 사용한 날**부터 (2024-02-29 이후 양도분)
 *   §154⑧3호 : 동일세대 상속이면 상속개시 전 동일세대 보유 개시일부터 통산 → backdate
 *
 * 어느 쪽도 아니면 acquisitionDate(상속개시일 등) 그대로.
 * ⚠️ §154① 요건 판정 전용 — meetsOneHouseHoldingResidence 경유 소비처 전반에 적용:
 *    (1) 1세대1주택 비과세(checkExemption E-4), (2) §155⑤ 혼인·합가 1세대1주택 의제 중과배제 게이트.
 *    둘 다 §154① 보유·거주 요건 판정이라 §154⑧ 통산이 정합(먼저양도 상속주택도 §154① 적용).
 *    단 LTHD(resolveLTHDStartDate)·단기세율(decedentAcquisitionDate)에는 적용하지 않는다.
 */
export function resolveExemptionHoldingStartDate(input: ExemptionReqInput): Date {
  // §154⑤ 단서(2021-01-01~2022-05-09 양도) 최종 1주택 재기산은 아래 기산일보다 늦으면 그날부터(OH-22).
  const base = resolveBaseHoldingStartDate(input);
  return applyFinalOneHouseRestart(input, excludeNonHousingUseHoldingPeriod(input, excludeNonResidentHoldingPeriod(input, base), base));
}

/**
 * 비거주 기간 제외·§154⑤ 단서 재기산을 적용하기 **전**의 기산일 — 겸용주택 컴패니언 파트 카드가 주택 토지 카드의
 * 기산일을 건물 카드에 맞출 때 쓴다(`mixed-use-part-cards.ts`). 그 카드에서 두 보정은 다시 적용된다.
 */
export function resolveBaseHoldingStartDate(input: ExemptionReqInput): Date {
  // 토지만 출자한 원조합원 완공APT — 사용승인서 교부일(시행령 §162①4호 · 서면-2022-부동산-1616). 엔진이 채운 값이라
  // 용도변경·상속 통산과 겹치는 조합이 없다(`redev-apt-judgment-input.ts` — 완공APT 번역에서만 채운다). G3-4.
  if (input.exemptionHoldingStartDate) return input.exemptionHoldingStartDate;
  // §154⑤ 단서 — 주택이 아닌 건물을 주택으로 용도변경한 경우 보유기간은 **주택으로 사용한 날**부터
  // 기산한다. 2024-02-29 이후 양도분부터 적용(대통령령 제34265호 — 공포일 시행).
  //
  // ⚠️ §154⑧3호(상속 통산 backdate)보다 **먼저** 판정한다.
  //    2026-08-05 근거 강화 — 종전 주석은 "두 사유가 동시에 성립하는 조합은 **명문이 없어**
  //    validation이 차단한다(C-21)"였으나, 실은 **§154⑧3호의 적용 요건이 성립하지 않는다**.
  //    같은 호가 "상속받은 **주택**으로서"를 전제하는데, 용도변경 토글이 켜졌다는 것은 취득
  //    (상속개시) 당시 비주택이었다는 뜻이기 때문이다 — C-8이 용도변경일 > 취득일을 강제한다.
  //    ⇒ 상속은 더 이상 차단 대상이 아니고(C-21은 증여·이월과세만 남았다), 이 순서는
  //      「명문 없음 하의 잠정 선택」이 아니라 **요건 불성립에 따른 필연**이다.
  //    거주 통산 배제는 `resolveExemptionResidenceMonths`가 같은 근거로 담당한다.
  //    설계: `docs/02-design/features/non-housing-to-housing-conversion-inheritance-c21.plan.md`
  if (
    input.nonHousingToHousingConversion &&
    input.transferDate >= CONVERSION_EXEMPTION_CUTOFF
  ) {
    return input.nonHousingToHousingConversion.residentialUseStartDate;
  }
  // 증여받은 주택: 증여자와 계속 같은 세대면 세대 보유 시작일부터 통산(조심 2022서7583). 이월과세 A는 이미 증여자 취득일이라 제외.
  return (
    sameHouseholdInheritanceHoldingStart(input) ??
    giftHouseholdHoldingStart(input.giftHouseholdBasis) ??
    selfRebuildAggregation(input)?.holdingStart ??
    input.acquisitionDate
  );
}

/**
 * @param longTermMortgageResidenceExempt §155의2①② 거주기간 면제를 이 호출에 한해 주입한다.
 *   기본값 `false`가 **정본**이다 — §155의2는 「1주택」(①)·「동거봉양 합가」(②)로 경로가 한정돼
 *   있어, 공통 술어에 넣으면 일시적 2주택·혼인 합가 경로까지 면제가 새기 때문이다.
 *   중과 배제 게이트(§167의10①15호)는 §155의2를 인정하지 않으므로 **주입하지 않는다**.
 */
/**
 * §154① 보유요건 **판정 사유** — `meetsOneHouseHoldingResidence`의 보유 항 정본(2026-09-29 추출).
 * 기산일은 `resolveExemptionHoldingStartDate`(§154⑤·⑧3호 보정), 기간은 §95④ 초일 산입.
 * `provisoWaives`는 §154① 단서 "both"(보유·거주 모두 면제) — 연수 충족과 별개로 돌려준다.
 */
export function describeOneHouseHoldingRequirement(
  input: ExemptionReqInput,
  rule: Pick<OneHouseSpecialRulesData["one_house_exemption"], "minHoldingYears">,
): {
  startDate: Date;
  years: number;
  months: number;
  requiredYears: number;
  met: boolean;
  provisoWaives: boolean;
  /** §154⑤ 단서 처분 이력 미답 + 순수 1주택 — 재기산된 것으로 보아 `met`이 거짓이다(결정 #36). 기산일·연수는 그대로. */
  restartUnanswered: boolean;
  /** 자가 재건축 통산 — `startDate`가 공사기간을 뺀 합성 날짜일 때의 헐기 전 주택 취득일(표시는 이 날짜 + 「공사기간 제외」) */
  selfRebuildFrom?: Date;
} {
  const startDate = resolveExemptionHoldingStartDate(input);
  const holding = calculateHoldingPeriod(startDate, input.transferDate);
  // M2 — 2012-06-29 전 양도분은 보유 3년(`data/one-house-holding-residence-era.ts`)
  const requiredYears = requiredOneHouseHoldingYears(input, rule.minHoldingYears); // ⑧2호 거주자는 3년(§154① 괄호)
  // 결정 #36 — 이 구간 재기산은 언제나 보유 2년 미달로 이어진다(재기산일 ≥ 2021-01-01 · 양도일 ≤ 2022-05-09). 이력을 답하지
  //   않은 순수 1주택 세대는 모르는 사실이라 재기산된 것으로 본다 — 단서 1~3호 면제(`provisoWaives`)는 호출부가 따로 본다.
  const restartUnanswered = resolveFinalOneHouseRestart(input).status === "unanswered_plain";
  // 원조합원은 기산일이 헐기 전 취득일 그대로라 합성 날짜가 아니다. 재기산 등으로 기산일이 더 늦으면 `startDate`는 실제 날짜다.
  const rebuild = input.selfRebuiltHouse?.originalMember ? undefined : selfRebuildAggregation(input);
  return {
    ...(rebuild && rebuild.holdingStart.getTime() === startDate.getTime() ? { selfRebuildFrom: rebuild.previousAcquisitionDate } : {}),
    startDate,
    years: holding.years,
    months: holding.months,
    requiredYears,
    met: holding.years >= requiredYears && !restartUnanswered,
    provisoWaives: resolveExemptionProviso(input) === "both",
    restartUnanswered,
  };
}

export function meetsOneHouseHoldingResidence(
  input: ExemptionReqInput,
  rule: OneHouseSpecialRulesData["one_house_exemption"],
  longTermMortgageResidenceExempt = false,
): boolean {
  const holding = describeOneHouseHoldingRequirement(input, rule);
  // §155의2가 면제하는 것은 **거주기간뿐**이다 — 보유 2년은 그대로 본다(①② 법문).
  const meetsHolding = holding.provisoWaives || holding.met;
  return (
    meetsHolding &&
    (longTermMortgageResidenceExempt || meetsOneHouseResidenceRequirement(input, rule))
  );
}
