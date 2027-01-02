/**
 * 가업상속공제 사후관리 — 입력 판정 (화면·엔진 공용 순수 함수)
 *
 * 법령: 상증법 §18의2⑤⑧ + 상증령 §15⑧⑩⑲㉕ + 법률 제19195호 부칙 §7 · 제16846호 부칙 §4 ·
 *       대통령령 제34267호 부칙 §2
 *
 * 화면은 `familyBusinessPostMgmtInputError`가 문구를 내면 계산 버튼을 끄고, 엔진은 같은 문구로 throw한다.
 * 미입력은 0원으로 계산하지 않는다(자동 채움·안분 없음).
 */

import { addYears, format, isRealIsoDate, parseISO } from "../utc-date";
import { excludedPeriodError, postMgmtPeriodEnd } from "../deductions/postmgmt-excluded-period";
import type { PostMgmtExcludedPeriod } from "../deductions/postmgmt-excluded-period";

import type {
  FamilyBusinessPostMgmtInput,
  JustifiableReasonCode,
} from "../types/inheritance-family-business-postmgmt.types";
import type { OriginalReturnForRecapture } from "../types/inheritance-deduction-detail.types";

/** 상증령 §15㉕ 기회발전특구 — 대통령령 제34267호 부칙 §2: 2024.2.29. 이후 상속개시분부터 */
export const OFZ_POSTMGMT_FROM = "2024-02-29";
/** 법률 제19195호 부칙 §1·§7 — 이 날 전 상속은 종전 §18, 다만 §18의2⑤⑧은 요건 충족 시 적용 */
export const FB_CURRENT_LAW_FROM = "2023-01-01";
/** 법률 제16846호 부칙 §4 — 조세포탈·회계부정은 2020.1.1. 이후 행위·상속부터 */
export const FB_FRAUD_FROM = "2020-01-01";

/** §15⑧ 정당한 사유·법 §18의2⑤3호 단서(물납) 중 요건이 따로 있는 것 — 요건을 확인해야 면제 */
export const JUSTIFIABLE_REASON_PROVISO: Partial<Record<JustifiableReasonCode, string>> = {
  expropriation: "처분자산과 같은 종류의 자산을 대체 취득하여 가업에 계속 사용하는 경우에 한한다",
  reorganization: "조직변경 이전의 업종과 같은 업종을 영위하는 경우로서 이전된 가업용자산을 그 사업에 계속 사용하는 경우에 한한다",
  industry_change_replace: "변경된 업종을 가업으로 영위하기 위하여 자산을 대체취득하여 가업에 계속 사용하는 경우",
  reorg_share_transfer: "처분 후에도 상속인이 합병법인 또는 분할신설법인 등 조직변경에 따른 법인의 최대주주등에 해당하는 경우에 한한다",
  third_party_dilution: "상속인이 최대주주등에 해당하는 경우에 한한다 (특수관계인 외의 자에게 배정한 유상증자)",
  heir_death_succession: "사망한 자의 상속인이 원래 상속인의 지위를 승계하여 가업에 종사하는 경우에 한한다",
  listing_dilution: "상속인이 최대주주등에 해당하는 경우에 한정한다",
  uniform_capital_decrease: "주주 또는 출자자의 주식 및 출자지분의 비율에 따라서 무상으로 균등하게 감자하는 경우",
  payment_in_kind: "상속받은 주식등을 상증법 §73에 따라 물납하여 지분이 감소했고, 상속인이 상증법 §22②의 최대주주 또는 최대출자자에 해당하는 경우에 한한다",
};

export const FB_MESSAGES = {
  invalidDate: "날짜를 확인하세요. 달력에 없는 날짜가 있습니다.",
  violationBeforeDeath: "위반일은 상속개시일보다 앞설 수 없습니다.",
  deadlineBeforeDeath: "신고기한은 상속개시일보다 앞설 수 없습니다.",
  convictionBeforeAct: "형 확정일은 행위일보다 앞설 수 없습니다.",
  pre2023StatusRequired: "2023.1.1. 전 부과 이력을 선택하세요.",
  pre2023Other:
    "2023.1.1. 전에 가업용 자산 처분 외의 사유로 상속세를 부과받았으면 법률 제19195호 부칙 제7조②의 대상이 아니어서 종전 규정(제7조①)이 적용됩니다. 이 계산기는 종전 규정을 계산하지 않습니다(확인 필요).",
  pre2023Employment:
    "확인 필요: 2023.1.1. 전 상속의 고용 미달은 종전 §18⑥1호마목(7년·10년 평균)이 더 유리하면 그 규정을 적용합니다(법률 제19195호 부칙 제7조③). 이 계산기는 마목을 계산하지 않아 어느 쪽인지 판정할 수 없습니다.",
  fraudBefore2020Death:
    "확인 필요: 2020.1.1. 전 상속의 조세포탈·회계부정 추징은 이 계산기에서 금액을 계산하지 않습니다(법률 제16846호 부칙 §4 · 제19195호 부칙 §7②).",
  actDateRequired: "조세포탈·회계부정 행위일을 입력하세요.",
  totalRequired: "상속개시일 현재 가업용자산 가액을 입력하세요.",
  disposedRequired: "처분한 자산의 상속개시일 현재 가액을 입력하세요.",
  disposedExceedsTotal: "처분한 자산 가액(종전 부과분 포함)의 합계가 상속개시일 현재 가업용자산 가액을 넘을 수 없습니다.",
  priorRequired: "종전에 부과받은 처분 자산의 가액을 입력하세요.",
  businessRequired: "위반한 기업을 고르세요.",
} as const;

/** 0 = 주 가업, k = 추가 가업 k번째 — 화면·결과·오류 문구 공용(상호는 쓰지 않는다) */
export const familyBusinessUnitLabel = (key: number) => (key === 0 ? "주 가업" : `추가 가업 ${key}`);

/** 가업이 둘 이상이면 위반한 기업에서 공제받은 금액만 산입한다 */
export function isPerBusinessRecapture(input: Pick<FamilyBusinessPostMgmtInput, "businesses">): boolean {
  return (input.businesses?.length ?? 0) >= 2;
}

/**
 * §18의2⑤ "상속개시일부터 5년 이내" 가드 — 위반일이 만료일(사망일 + 5년 + 뺀 날수, 경계 포함) 이내인가.
 * 넘긴 위반은 사후관리 대상 아님 → 자동 면제.
 */
export function isWithinFiveYears(
  violationDate: string,
  deathDate: string,
  excludedPeriods?: PostMgmtExcludedPeriod[],
): boolean {
  return violationDate <= postMgmtPeriodEnd(deathDate, excludedPeriods).end;
}

/** §18의2⑧ 괄호 — 상속개시일 전 `before`년 ~ 상속개시일부터 `after`년 (경계 포함) */
export function isFraudActWithin(actDate: string, deathDate: string, before = 10, after = 5): boolean {
  if (!isRealIsoDate(deathDate)) return false;
  const from = format(addYears(parseISO(deathDate), -before), "yyyy-MM-dd");
  const to = format(addYears(parseISO(deathDate), after), "yyyy-MM-dd");
  return actDate >= from && actDate <= to;
}

/** 화면은 당초 신고 내용을 다 채우기 전에도 부른다 */
export type FamilyBusinessPostMgmtDraft = Omit<FamilyBusinessPostMgmtInput, "originalReturn"> & {
  originalReturn?: OriginalReturnForRecapture;
};

/** 첫 번째 입력 오류 문구. 없으면 undefined. */
export function familyBusinessPostMgmtInputError(input: FamilyBusinessPostMgmtDraft): string | undefined {
  const { deathDate, violations } = input;
  if (deathDate.length !== 10) return undefined;

  // 옛 저장 자료에 「…-00」이 있을 수 있다(2027-01-02 전 날짜 칸) — 달력에 없는 날짜로는 계산하지 않는다
  const dates = [deathDate, input.filingDeadline, ...violations.flatMap((v) => [v.date, v.type === "fraud_conviction" ? v.actDate : undefined])];
  if (dates.some((d) => d?.length === 10 && !isRealIsoDate(d))) return FB_MESSAGES.invalidDate;
  if (input.filingDeadline.length === 10 && input.filingDeadline < deathDate) return FB_MESSAGES.deadlineBeforeDeath;
  if (violations.some((v) => v.date.length === 10 && v.date < deathDate)) return FB_MESSAGES.violationBeforeDeath;
  const periodError = excludedPeriodError(input.excludedPeriods, deathDate);
  if (periodError) return periodError;
  const businesses = isPerBusinessRecapture(input) ? input.businesses : undefined;
  if (businesses && violations.some((v) => !businesses.some((b) => b.key === v.businessKey))) {
    return FB_MESSAGES.businessRequired;
  }

  // 당초 공제적용한도액 0원 = 산입할 금액이 없다 → 적용 규정·가액을 따지지 않고 0원 (결과에 안내)
  if (input.originalReturn?.deductionLimit === 0) return undefined;

  const pre2023 = deathDate < FB_CURRENT_LAW_FROM;
  if (pre2023) {
    if (!input.pre2023AssessmentStatus) return FB_MESSAGES.pre2023StatusRequired;
    if (input.pre2023AssessmentStatus === "other") return FB_MESSAGES.pre2023Other;
    // 부칙 §7③ — 종전 마목이 더 유리하면 마목. 판정할 수 없어 금액을 내지 않는다
    if (violations.some((v) => v.type === "employment_drop" && isWithinFiveYears(v.date, deathDate, input.excludedPeriods))) {
      return FB_MESSAGES.pre2023Employment;
    }
  }

  for (const v of violations) {
    if (v.type !== "fraud_conviction") continue;
    // 2020 전 상속은 금액을 내지 않는다. 행위 기간 밖·2020 전 행위는 오류가 아니라 0원(orchestrator)
    if (deathDate < FB_FRAUD_FROM) return FB_MESSAGES.fraudBefore2020Death;
    if (!v.actDate || v.actDate.length !== 10) return FB_MESSAGES.actDateRequired;
    if (v.date.length === 10 && v.date < v.actDate) return FB_MESSAGES.convictionBeforeAct;
  }

  const prior = input.priorAssessedDisposalValue;
  const priorRequired = pre2023 && input.pre2023AssessmentStatus === "asset_disposal_only";
  if ((priorRequired || prior !== undefined) && !(prior !== undefined && prior > 0)) return FB_MESSAGES.priorRequired;

  // 처분 누계에 들어가는 행 = 5년 안 · 정당한 사유(단서 확인 포함)가 없는 처분
  const counted = violations.filter((v, i) => {
    if (v.type !== "asset_disposal") return false;
    if (v.date.length === 10 && !isWithinFiveYears(v.date, deathDate, input.excludedPeriods)) return false;
    return !isJustified(input, i);
  });
  if (!businesses) return disposalValuesError(counted, prior, input.totalBusinessAssetValue);

  // 처분 비율은 기업마다 — 공제받은 금액이 없는 기업은 산입할 것이 없어 가액을 묻지 않는다
  for (const b of businesses) {
    if (b.deduction <= 0) continue;
    const error = disposalValuesError(
      counted.filter((v) => v.businessKey === b.key),
      b.priorAssessedDisposalValue,
      b.totalBusinessAssetValue,
    );
    if (error) return `${familyBusinessUnitLabel(b.key)}: ${error}`;
  }
  return undefined;
}

/** 처분 누계 40%·비율에 필요한 가액 — 한 기업분 */
function disposalValuesError(
  counted: FamilyBusinessPostMgmtInput["violations"],
  prior: number | undefined,
  total: number | undefined,
): string | undefined {
  if (counted.length === 0 && prior === undefined) return undefined;
  if (!total || total <= 0) return FB_MESSAGES.totalRequired;
  if (counted.some((v) => !v.disposedAssetValue || v.disposedAssetValue <= 0)) return FB_MESSAGES.disposedRequired;
  const sum = counted.reduce((s, v) => s + (v.disposedAssetValue ?? 0), prior ?? 0);
  if (sum > total) return FB_MESSAGES.disposedExceedsTotal;
  return undefined;
}

/** 정당한 사유가 있고 단서 요건까지 갖췄는가 — 조세포탈·회계부정에는 정당한 사유 규정이 없다 */
export function isJustified(
  input: Pick<FamilyBusinessPostMgmtInput, "violations" | "justifiableReasons">,
  index: number,
): boolean {
  if (input.violations[index].type === "fraud_conviction") return false;
  const reason = input.justifiableReasons?.find((j) => j.violationRef === index);
  if (!reason) return false;
  return !JUSTIFIABLE_REASON_PROVISO[reason.reasonCode] || reason.provisoMet === true;
}
