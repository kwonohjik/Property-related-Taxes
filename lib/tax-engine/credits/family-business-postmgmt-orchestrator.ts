/**
 * 가업상속공제 사후관리 추징 orchestrator (Phase F 통합)
 *
 * 법령: 상증법 §18의2⑤⑧⑨⑩ + 상증령 §15⑧⑩⑪⑮⑯⑲⑳㉕ (korean-law MCP 2026-12-28 검증)
 *
 * 동결 산식 헬퍼(family-business-postmanagement.ts·family-business-employment.ts)를 조립:
 *   입력 판정(family-business-postmgmt-input.ts) → 날짜순 위반별 판정(5년가드·행위기간 → 정당사유 → OFZ →
 *   처분 누계 40%) → 추징 + 이자 → 정규직 4호 AND → 양도세 환원.
 *
 * 계획서: docs/00-pm/inheritance-family-business-postmgmt.plan.md (v3) §3
 */

import { NO_RECAPTURE_INTEREST_NOTE } from "../data/recapture-interest-era";
import { recaptureInterestConfirmations } from "../data/recapture-interest-era";
import { recaptureInterestApplies } from "../data/recapture-interest-era";
import { differenceInDays, format, parseISO } from "../utc-date";
import { monthEndPeriodEnd } from "../civil-period";
import { safeMultiplyThenDivide } from "../tax-utils";

import { INH } from "../legal-codes";
import {
  calcInheritanceGiftTax,
  DEFAULT_INHERITANCE_GIFT_BRACKETS,
} from "../inheritance-gift-common";
import { taxBaseMinimumAt } from "../tax-base-minimum";
import { recalcAfterAddback } from "../deductions/inheritance-deduction-limit";
import { resolveEstateItemValue } from "../valuation/resolve-estate-item-value";
import type { AssetCategory } from "../types/inheritance-gift.types";
import type { EstateItem, FamilyBusinessDeductionDetail } from "../types/inheritance-gift.types";
import type {
  AmendmentReturnData,
  FamilyBusinessPostMgmtInput,
  FamilyBusinessPostMgmtMeta,
  FamilyBusinessPostMgmtResult,
  JustifiableReasonCode,
  PostMgmtAssetType,
  PostMgmtBusinessInput,
  PostMgmtDisposalSummary,
  PostMgmtViolationDetail,
  ViolationEvent,
} from "../types/inheritance-family-business-postmgmt.types";
import { calcInheritanceFilingDeadline } from "../deductions/family-business-autoderive";
import { excludedPeriodConfirm } from "../deductions/postmgmt-excluded-period";
import { excludedPeriodMatters } from "../deductions/postmgmt-excluded-period";
import { postMgmtPeriodEnd } from "../deductions/postmgmt-excluded-period";
import { inheritanceFilingMonths } from "../inheritance-gift-filing-era";
import {
  calcFamilyBusinessInterest,
  calcFamilyBusinessRecapture,
} from "./family-business-postmanagement";
import {
  FB_CURRENT_LAW_FROM,
  FB_FRAUD_FROM,
  OFZ_POSTMGMT_FROM,
  familyBusinessPostMgmtInputError,
  isFraudActWithin,
  isPerBusinessRecapture,
  isJustified,
  isWithinFiveYears,
} from "./family-business-postmgmt-input";
import {
  calcRegularEmployeeAverage,
  isEmploymentDropViolation,
  isSalaryDropViolation,
} from "./family-business-employment";

/** EstateItem.category → 사후관리 자산 타입 (계획 §2-1) */
export function mapEstateItemToPostMgmtType(category: AssetCategory): PostMgmtAssetType {
  switch (category) {
    case "real_estate_land":
      return "land";
    case "real_estate_building":
    case "real_estate_apartment":
      return "building";
    case "listed_stock":
    case "unlisted_stock":
      return "stock";
    default:
      return "other";
  }
}

export { isWithinFiveYears };

/** 이자상당액 기산 일수 — 신고기한 다음날 ~ 위반일 (음수 가드) */
function daysFromFilingToViolation(filingDeadline: string, violationDate: string): number {
  return Math.max(0, differenceInDays(parseISO(violationDate), parseISO(filingDeadline)));
}

/** 확인 필요 문구 — 법령 본문이 확정해 주지 않는 해석 */
const CONFIRM = {
  pre2023:
    "확인 필요: 2023.1.1. 전에 생긴 위반도 법률 제19195호 부칙 제7조②에 따라 현행 5년·40% 기준으로 계산했습니다. 이 기준이 2023.1.1. 전 위반에 적용되는지는 해석 확인이 필요합니다.",
  assetDisposalOnly:
    "확인 필요: 종전 부과 뒤의 추가 처분은 크기와 관계없이 산입했습니다. 종전 규정으로 부과받은 뒤에도 같은지는 확인이 필요합니다.",
  merged: "확인 필요: 나눠 처분해 40%에 도달한 경우 이자상당액은 40%에 도달한 처분일까지로 계산했습니다.",
  employment:
    "확인 필요: 2023.1.1. 전 상속의 고용 미달은 종전 §18⑥1호마목(7년·10년 평균)이 더 유리하면 그 규정을 적용합니다(법률 제19195호 부칙 제7조③). 위 ③ 판정은 현행 4호 기준이며 마목은 계산하지 않았습니다.",
  perBusiness:
    "확인 필요: 가업이 둘 이상이라 위반한 기업에서 공제받은 금액만 산입하고, 가업용 자산 처분 비율과 40% 기준도 기업별로 따졌습니다. 이를 직접 정한 법령 규정은 확인하지 못했습니다.",
} as const;

/** 산출세액 증가분 안내 — 이자상당액을 가산한 행이 없으면 이자를 말하지 않는다 */
const taxAdjustmentsConfirm = (hasInterest: boolean) =>
  `확인 필요: 추징세액은 산입액을 더해 다시 계산한 산출세액의 증가분입니다. 세대생략 할증(§27)과 증여세액공제 한도·신고세액공제 등 할증·세액공제의 변동은 반영하지 않았${hasInterest ? "고, 이자상당액도 이 증가분으로 계산했습니다" : "습니다"}. 당초 신고에 할증이나 세액공제가 있었으면 실제 추징액이 이와 다를 수 있습니다.`;

/** 종전 §18⑨(상속개시일부터 7년)로는 기간 안이지만 현행 §18의2⑧(5년) 밖인 행 — 부칙 §7②가 현행 ⑧을 적용한다 */
const PRE2023_FRAUD_WINDOW_NOTE =
  "종전 §18⑨의 7년이 아니라 상속개시일부터 5년을 적용합니다(법률 제19195호 부칙 제7조②).";

/** 산입 한도·처분 누계를 따로 세는 단위 — 가업이 하나면 전체가 한 단위 */
interface RecaptureUnit extends PostMgmtBusinessInput {
  /** 이 단위에서 산입할 수 있는 상한 (당초 한도 0원이면 0) */
  recapturable: number;
  total: number;
  prior: number;
  priorAddback: number;
  cumulative: number;
  assessedValue: number;
  countedValue: number;
  belowThreshold: number[];
}

/** §15⑩ 처분 비율의 분모 = 상속개시일 현재 가업용자산 가액(고정). 산입액 = 누계액의 차 — 절사 오차가 쌓이지 않는다 */
function disposalAddback(unit: RecaptureUnit, value: number): number {
  return unit.recapturable === 0 || unit.total <= 0 ? 0 : safeMultiplyThenDivide(unit.deduction, value, unit.total);
}

function recaptureUnit(b: PostMgmtBusinessInput, zeroLimit: boolean): RecaptureUnit {
  const unit: RecaptureUnit = {
    ...b,
    recapturable: zeroLimit ? 0 : b.deduction,
    total: b.totalBusinessAssetValue ?? 0,
    prior: b.priorAssessedDisposalValue ?? 0,
    priorAddback: 0,
    cumulative: 0,
    assessedValue: 0,
    countedValue: 0,
    belowThreshold: [],
  };
  unit.priorAddback = Math.min(unit.recapturable, disposalAddback(unit, unit.prior));
  unit.cumulative = unit.priorAddback;
  unit.assessedValue = unit.prior;
  unit.countedValue = unit.prior;
  return unit;
}

/**
 * 가업상속공제 사후관리 추징 시뮬레이션 (계획 §3-2).
 *
 * 위반 사건은 **날짜순**으로 처리한다(앞 사건의 산입액이 뒤 사건의 남은 한도를 줄인다). 반환은 입력 순서.
 * 면제 우선순위: 5년 초과(조세포탈은 행위 기간 밖) → 정당사유·물납 단서(요건 확인) → OFZ(§15⑪1·2호, §15㉕).
 * 자산처분(§⑤1호)은 누계가 40%에 이른 처분에서 누계분 전부를 산입하고, 그 뒤 처분은 증분만 산입한다.
 * 이자상당액은 §15⑯(⑧2호는 §15⑳). 양도세 환원 공제(§18의2⑩)는 합계 추징에서 차감(음수 0 가드).
 *
 * @throws 입력 판정(`familyBusinessPostMgmtInputError`) 문구
 */
export function calcFamilyBusinessPostMgmt(
  input: FamilyBusinessPostMgmtInput,
): FamilyBusinessPostMgmtResult {
  const inputError = familyBusinessPostMgmtInputError(input);
  if (inputError) throw new Error(inputError);

  // §18의2⑤ 추징세액 = 과세가액 산입 후 상속세 재계산 증가분 (공제액 자체가 세액이 아님 — C-2).
  //   산입액을 과세가액에 누적하고 그때마다 §24 한도를 다시 계산해 marginal-in-order로 증가분을 산정.
  //   율은 DB 미접근(standalone)이라 DEFAULT 상속세율 — 요약 경로(calcInheritanceGiftTax(taxBase))와 동일.
  const brackets = DEFAULT_INHERITANCE_GIFT_BRACKETS;
  // §25② 과세최저한 — 과세표준이 최저한 미만이면 상속세를 부과하지 않는다. 재계산 전·후 양쪽 세액에 같은 규칙을 적용한다.
  //   당초 과세표준이 최저한 미만이면 당초 상속세는 0이므로 증가분 = 세액(다시 계산한 과세표준) − 0.
  const taxBaseMinimum = taxBaseMinimumAt(input.deathDate);
  const taxAt = (base: number) => (base < taxBaseMinimum ? 0 : calcInheritanceGiftTax(base, brackets));
  const taxAfter = (addbackTotal: number) =>
    taxAt(recalcAfterAddback(input.originalReturn, addbackTotal).taxBaseAfter);
  // 당초 공제적용한도액 0원 = 공제받은 금액 없음 → 산입할 금액이 없다
  const zeroLimit = input.originalReturn.deductionLimit === 0;
  const perBusiness = isPerBusinessRecapture(input);
  const units = (
    perBusiness
      ? input.businesses!
      : [{
          key: 0,
          deduction: input.appliedDeduction,
          ofzExempt: input.ofzExemptionActive,
          totalBusinessAssetValue: input.totalBusinessAssetValue,
          priorAssessedDisposalValue: input.priorAssessedDisposalValue,
        }]
  ).map((b) => recaptureUnit(b, zeroLimit));
  const unitOf = (v: ViolationEvent) => (perBusiness ? units.find((u) => u.key === v.businessKey)! : units[0]);
  const priorAssessedAddback = units.reduce((s, u) => s + u.priorAddback, 0);
  // 세액은 기업을 나누지 않고 누적 산입액 전체의 증가분으로 구한다
  let cumulativeAddback = priorAssessedAddback;

  const confirmations = new Set<string>();
  const pre2023 = input.deathDate < FB_CURRENT_LAW_FROM;
  if (pre2023 && input.violations.some((v) => v.type !== "fraud_conviction" && v.date < FB_CURRENT_LAW_FROM))
    confirmations.add(CONFIRM.pre2023);
  if (pre2023 && input.pre2023AssessmentStatus === "asset_disposal_only") confirmations.add(CONFIRM.assetDisposalOnly);
  if (pre2023 && input.employmentTracking) confirmations.add(CONFIRM.employment);
  if (perBusiness && !zeroLimit) confirmations.add(CONFIRM.perBusiness);
  const period = postMgmtPeriodEnd(input.deathDate, input.excludedPeriods);
  if (input.violations.some((v) => v.type !== "fraud_conviction" && excludedPeriodMatters(input.deathDate, v.date, period))) {
    confirmations.add(excludedPeriodConfirm("가업", period));
  }
  if (perBusiness && period.excludedDays > 0) {
    confirmations.add("확인 필요: 5년에서 뺄 기간은 모든 가업에 같이 적용했습니다. 가업마다 상속인이 다르면 기업별로 만료일이 달라질 수 있습니다.");
  }

  const order = input.violations
    .map((_, i) => i)
    .sort((a, b) => input.violations[a].date.localeCompare(input.violations[b].date) || a - b);
  const perViolationDetail = new Array<PostMgmtViolationDetail>(input.violations.length);

  for (const i of order) {
    const v = input.violations[i];
    const unit = unitOf(v);
    const none = (exemptionReason: JustifiableReasonCode) => {
      perViolationDetail[i] = { event: v, exempted: true, exemptionReason, recapture: 0, interest: 0 };
    };
    let note: string | undefined;

    if (v.type === "fraud_conviction") {
      // ⑧2호 — 5년 가드·정당한 사유·특구 없음. 행위 기간과 2020.1.1. 이후 행위(법률 제16846호 부칙 §4)만 본다
      const actDate = v.actDate ?? "";
      if (!zeroLimit) {
        if (!isFraudActWithin(actDate, input.deathDate)) {
          none("fraud_act_outside_window");
          if (pre2023 && isFraudActWithin(actDate, input.deathDate, 10, 7))
            perViolationDetail[i].note = PRE2023_FRAUD_WINDOW_NOTE;
          continue;
        }
        if (actDate < FB_FRAUD_FROM) {
          none("fraud_act_before_2020");
          continue;
        }
      }
    } else {
      // (0) 5년 초과 자동 면제 (§18의2⑤ "상속개시일부터 5년 이내")
      if (input.deathDate && !isWithinFiveYears(v.date, input.deathDate, input.excludedPeriods)) {
        none("outside_five_year_period");
        continue;
      }
      // (1) 사용자 명시 정당사유 (§15⑧) — 단서가 있는 사유는 요건을 확인해야 면제
      const reason = input.justifiableReasons?.find((j) => j.violationRef === i);
      if (reason) {
        if (isJustified(input, i)) {
          none(reason.reasonCode);
          continue;
        }
        note =
          reason.reasonCode === "payment_in_kind"
            ? `${INH.FAMILY_BUSINESS_SHARE_PIK_EXCLUSION} 단서 요건 미확인 — 추징`
            : "정당한 사유의 단서 요건 미확인 — 추징";
      }
      // (2) OFZ 자동 면제 (§15㉕ → §15⑪1호·2호 한정, 3호 휴/폐업 제외) — 2호는 별표 업종으로 바꾼 경우만
      if (
        unit.ofzExempt &&
        input.deathDate >= OFZ_POSTMGMT_FROM &&
        v.type === "business_cessation" &&
        (v.cessationSubType === "ceo_not_serving" ||
          (v.cessationSubType === "industry_change" && v.ofzListedIndustryConfirmed === true))
      ) {
        none("ofz_exemption");
        continue;
      }
    }

    // 과세가액 산입액 (§15⑮ 100%)
    let requested: number;
    if (v.type === "asset_disposal") {
      unit.countedValue += v.disposedAssetValue ?? 0;
      // 부과 전 누계가 40% 미만이면 1호에 해당하지 않는다
      if (!zeroLimit && unit.assessedValue === 0 && unit.countedValue * 10 < unit.total * 4) {
        unit.belowThreshold.push(i);
        none("below_disposal_threshold");
        continue;
      }
      requested = disposalAddback(unit, unit.countedValue) - disposalAddback(unit, unit.assessedValue);
      unit.assessedValue = unit.countedValue;
      for (const j of unit.belowThreshold.splice(0)) {
        perViolationDetail[j].exemptionReason = "merged_into_threshold_disposal";
        if (recaptureInterestApplies(v.date)) confirmations.add(CONFIRM.merged);
      }
    } else {
      requested = calcFamilyBusinessRecapture(
        { appliedDeduction: unit.deduction, violationType: v.type },
        INH.FAMILY_BUSINESS_DEDUCTION,
      ).taxableAmountAddback;
    }
    // 다중 위반 이중산입 방지 — 누적 산입액(종전 부과분 포함)이 그 기업의 공제액을 넘지 않도록 cap.
    const addback = Math.max(0, Math.min(requested, unit.recapturable - unit.cumulative));
    if (v.type === "fraud_conviction" && unit.cumulative > 0 && addback < requested) {
      note = "앞 사건의 산입액을 뺀 나머지만 산입했습니다(확인 필요)";
    }
    if (perBusiness && !zeroLimit && unit.deduction <= 0) note = "이 가업에서 공제받은 금액이 없습니다";

    // 추징세액 = 재계산 증가분 (산입 누적 marginal). Σ증가분 = 세액(Σ산입 후) − 세액(당초).
    const marginalTax = taxAfter(cumulativeAddback + addback) - taxAfter(cumulativeAddback);
    cumulativeAddback += addback;
    unit.cumulative += addback;

    // 이자상당액 (§15⑯·⑳) — 기준세액 = 재계산 증가분(marginalTax, CGT 차감 전). 신고기한 다음날 ~ 사유 발생일.
    const days = daysFromFilingToViolation(input.filingDeadline, v.date);
    const interestApplies = recaptureInterestApplies(v.date);
    if (marginalTax > 0) recaptureInterestConfirmations(v.date).forEach((c) => confirmations.add(c));
    if (!interestApplies && marginalTax > 0) note = note ? `${note} · ${NO_RECAPTURE_INTEREST_NOTE}` : NO_RECAPTURE_INTEREST_NOTE;
    const interest = calcFamilyBusinessInterest(
      {
        determinedTax: marginalTax,
        daysFromFilingDeadlineToViolation: days,
        annualInterestRate: input.annualInterestRate,
      },
      v.type === "fraud_conviction" ? INH.FAMILY_BUSINESS_FRAUD_INTEREST : INH.FAMILY_BUSINESS_DEDUCTION,
    );

    perViolationDetail[i] = {
      event: v,
      exempted: false,
      recapture: marginalTax,
      interest: interestApplies ? interest.interestAmount : 0,
      ...(interestApplies ? {} : { interestNotApplicable: true as const }),
      addback,
      interestDays: days,
      ...(note ? { note } : {}),
    };
  }

  // 정규직·총급여 §⑤4호 AND
  let employmentResult: FamilyBusinessPostMgmtResult["employmentResult"];
  if (input.employmentTracking) {
    const et = input.employmentTracking;
    const fiveYearAvg = calcRegularEmployeeAverage(et.fiveYearData);
    const priorTwoYearAvg = calcRegularEmployeeAverage(et.priorTwoYearData);
    const employmentDrop = isEmploymentDropViolation(fiveYearAvg, priorTwoYearAvg);
    const salaryDrop = isSalaryDropViolation(et.fiveYearTotalSalary, et.priorTwoYearTotalSalary);
    employmentResult = {
      fiveYearAvg,
      priorTwoYearAvg,
      threshold: priorTwoYearAvg * 0.9,
      employmentDrop,
      salaryDrop,
      bothViolated: employmentDrop && salaryDrop, // §⑤4호 "각 목에 모두"
    };
  }

  // 합계 + 양도세 환원 공제 (§18의2⑩ — 산출세액=totalRecapture에서 차감, 음수 0 가드)
  const totalRecapture = perViolationDetail.reduce((s, v) => s + v.recapture, 0);
  const totalAddback = cumulativeAddback - priorAssessedAddback;
  const totalInterest = perViolationDetail.reduce((s, v) => s + v.interest, 0);
  if (totalRecapture > 0)
    confirmations.add(taxAdjustmentsConfirm(perViolationDetail.some((d) => d.recapture > 0 && !d.interestNotApplicable)));
  const cgtCreditApplied = Math.min(totalRecapture, Math.max(0, input.cgtCreditAmount ?? 0));
  const netRecapture = Math.max(0, totalRecapture - cgtCreditApplied);
  const disposals: Array<PostMgmtDisposalSummary & { key: number }> = units
    .filter((u) => !zeroLimit && u.total > 0 && u.countedValue > 0)
    .map((u) => ({
      key: u.key,
      total: u.total,
      priorAssessed: u.prior,
      counted: u.countedValue,
      thresholdReached: u.assessedValue > 0,
    }));

  return {
    totalRecapture,
    totalAddback,
    totalInterest,
    cgtCreditApplied,
    netRecapture,
    perViolationDetail,
    ...(zeroLimit && perViolationDetail.some((d) => !d.exempted) ? { noDeductionBenefit: true as const } : {}),
    ...(totalAddback > 0
      ? { recalculation: recalcAfterAddback(input.originalReturn, cumulativeAddback) }
      : {}),
    employmentResult,
    ...(period.excludedDays > 0 ? { managementPeriod: period } : {}),
    ...(priorAssessedAddback > 0 ? { priorAssessedAddback } : {}),
    ...(confirmations.size > 0 ? { confirmationNeeded: [...confirmations] } : {}),
    ...(disposals.length === 0
      ? {}
      : perBusiness
        ? { disposalByBusiness: disposals }
        : {
            disposalSummary: {
              total: disposals[0].total,
              priorAssessed: disposals[0].priorAssessed,
              counted: disposals[0].counted,
              thresholdReached: disposals[0].thresholdReached,
            },
          }),
  };
}

/**
 * 신고·납부 기한 (§18의2⑨) = 위반일이 속하는 달의 말일부터 6개월.
 *
 * 🔑 **기한은 사건마다 따로 진행된다** — 법문이 「상속인이 제5항 각 호의 어느 하나에
 * **해당하는 날**이 속하는 달의 말일 … 부터 6개월 이내」이므로, 위반이 여러 건이면
 * 건별로 기한이 생긴다. 호출부가 배열 첫 원소만 넘기면 더 이른 기한이 화면에서 사라진다.
 */
export function familyBusinessAmendmentDeadline(violationDate: string): string {
  return format(monthEndPeriodEnd(parseISO(violationDate), 6), "yyyy-MM-dd");
}

/**
 * 상속세 수정신고 데이터 매핑 (별지 제9호서식, 계획 §4-4 L13).
 * 수정신고 기한 = 위반일이 속하는 달 말일 + 6개월 (§18의2⑨).
 */
export function buildAmendmentReturnData(
  postMgmtResult: FamilyBusinessPostMgmtResult,
  violationDate: string,
): AmendmentReturnData {
  return {
    additionalDeterminedTax: postMgmtResult.totalRecapture,
    interestPenalty: postMgmtResult.totalInterest,
    cgtCreditReceived: postMgmtResult.cgtCreditApplied,
    netPayable: postMgmtResult.netRecapture + postMgmtResult.totalInterest,
    amendmentDeadline: familyBusinessAmendmentDeadline(violationDate),
  };
}

/**
 * 가업상속공제 사후관리 메타 빌더 (inheritance-tax.ts orchestrator용, 계획 §3-3).
 * 가업상속공제 적용액 > 0 시에만 반환(직접입력 포함). 그 외 undefined.
 * 신고기한은 §67 단일소스(calcInheritanceFilingDeadline) 재사용.
 */
export function buildFamilyBusinessPostMgmtMeta(args: {
  familyBusinessDeduction: number;
  familyBusinessDetail: FamilyBusinessDeductionDetail | undefined;
  estateItems: EstateItem[] | undefined;
  deathDate: string | undefined;
  /** 외국에 주소를 둔 상속인이 있음 — 이자상당액 기산일인 신고기한 9개월(§67④) */
  foreignAddressHeir?: boolean;
  /** 상속개시 당시 상속세 과세표준 (가업상속공제 적용 후) — 추징 재계산 base prefill */
  baseTaxableAmount: number;
}): FamilyBusinessPostMgmtMeta | undefined {
  const { familyBusinessDeduction, familyBusinessDetail, estateItems, deathDate, baseTaxableAmount } = args;
  if (familyBusinessDeduction <= 0 || !familyBusinessDetail || !deathDate) return undefined;

  // 순차공제의 영위 10년 이상 행 — 10년 미만은 개별한도가 0이라 공제분이 없다 (옛 저장 결과는 businessKey가 없다)
  const rows = (familyBusinessDetail.multipleBusinessDetail?.lineItems ?? []).filter((l) => l.operatingYears >= 10);

  return {
    appliedDeduction: familyBusinessDetail.deduction,
    baseTaxableAmount,
    deathDate,
    // 가업상속공제는 거주자의 사망에만 적용된다 — 9개월은 외국 주소 상속인일 때뿐이다
    filingDeadline: calcInheritanceFilingDeadline(
      deathDate,
      inheritanceFilingMonths({ decedentType: "resident", foreignAddressHeir: args.foreignAddressHeir }),
    ),
    ofzExemptionActive: rows.length > 0 ? rows.every((l) => l.ofzExempt === true) : (familyBusinessDetail.ofzExemptionActive ?? false),
    ...(rows.length >= 2
      ? {
          businesses: rows.map((l) => ({
            key: l.businessKey!,
            operatingYears: l.operatingYears,
            deduction: l.deduction,
            ofzExempt: l.ofzExempt === true,
          })),
        }
      : {}),
    usedDirectInput: familyBusinessDetail.usedDirectInput,
    inheritedAssets: (estateItems ?? [])
      .filter((i) => i.familyBusinessCategory !== undefined && !familyBusinessDetail.excludedEstateItemIds?.includes(i.id))
      .map((i) => ({
        id: i.id,
        // J-1: §60 평가 우선순위(시가→감정가→기준시가→주식 보충평가) 통일.
        //   marketValue 직접 사용 시 비상장주식 V2·부동산(감정가·기준시가)은 value=0 누락.
        value: resolveEstateItemValue(i, deathDate),
        type: mapEstateItemToPostMgmtType(i.category),
      })),
  };
}
