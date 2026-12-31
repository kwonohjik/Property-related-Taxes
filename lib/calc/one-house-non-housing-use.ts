/**
 * 판정 메뉴 — 보유 중 주택 외 용도(점포 등) 사용 기간의 ⑤(칸)·④(본문)·⑧(검증)·⑫(refine) 공용 게이트와 규칙 (집행기준 89-154-24).
 *
 * 엔진: `lib/tax-engine/one-house/non-housing-use-holding.ts`(기산일 이동) · `era-undetermined.ts`(§154⑤ 단서 문언과의 독법 고지).
 * 형제 축 `one-house-non-resident.ts`(비거주 기간)와 같은 구조다 — 비과세 보유기간에서 그 기간을 뺀다.
 */
import { judgmentSaleIsHousing, type OneHouseJudgmentFormData } from "@/lib/stores/one-house-judgment-form.types";
import { deriveResidencePeriodMonths } from "@/lib/stores/calc-wizard-asset-residence";
import { judgmentNonResidentPeriodVisible } from "./one-house-non-resident";
import { judgmentUsageConversionStart } from "./one-house-judgment-section-scope";
import { nonHousingUseRuleIssues, sameHouseholdHoldingStartOf, type NonHousingUseRuleIssue } from "./non-housing-use-rules";
import { buildSameHouseholdInheritancePayload } from "./transfer-tax-api-helpers";
import { buildGiftHouseholdPayload, giftHouseholdFactErrors } from "./gift-household-payload";

type Form = Pick<
  OneHouseJudgmentFormData,
  "nonHousingUse" | "nonHousingUseStartDate" | "nonHousingUseEndDate" | "assets" | "transferDate"
>;

/** 칸이 열리는가 — 양도 대상이 주택일 때만(입주권은 보유기간 통산 대상이 아니다). ⑤·④·⑧이 같은 술어를 쓴다. */
export function judgmentNonHousingUseVisible(form: Pick<OneHouseJudgmentFormData, "assets">): boolean {
  return judgmentSaleIsHousing(form);
}

/** 선언이 유효한가 — 칸이 열려 있고 토글이 켜졌을 때. 숨은 뒤 남은 stale 값은 보내지 않는다. */
export function judgmentNonHousingUseDeclared(form: Pick<OneHouseJudgmentFormData, "assets" | "nonHousingUse">): boolean {
  return judgmentNonHousingUseVisible(form) && form.nonHousingUse === true;
}

export function buildNonHousingUsePayload(form: Form) {
  return judgmentNonHousingUseDeclared(form) && form.nonHousingUseStartDate && form.nonHousingUseEndDate
    ? { nonHousingUsePeriod: { startDate: form.nonHousingUseStartDate, endDate: form.nonHousingUseEndDate } }
    : {};
}

/** 동일세대 상속·증여의 세대 보유 시작일 — ④(`one-house-exemption-api.ts`)가 싣는 조각과 같은 값으로 읽는다. */
export function judgmentHouseholdHoldingStart(form: Pick<OneHouseJudgmentFormData, "assets">): string | undefined {
  const primary = form.assets?.[0];
  if (!primary) return undefined;
  const acquisitionDate = primary.acquisitionDate;
  if (primary.acquisitionCause === "inheritance") {
    return sameHouseholdHoldingStartOf({
      acquisitionDate,
      acquisitionCause: "inheritance",
      ...buildSameHouseholdInheritancePayload(primary),
    });
  }
  if (giftHouseholdFactErrors(primary).length > 0) return undefined;
  return sameHouseholdHoldingStartOf({ acquisitionDate, ...buildGiftHouseholdPayload(primary) });
}

type Issue = { field: string; message: string; severity: "error" | "warning" };

/**
 * ⑧ — 토글을 켜면 두 날짜가 필수이고 `nonHousingUseRuleIssues`를 따른다. 비거주 기간과 겹치면 같은 날을 두 번 빼므로 막는다.
 * 판정 메뉴 전용 사실이라 계산기 인계 경고를 더한다(계산기는 취득일부터 센다).
 */
export function nonHousingUseFieldIssues(form: OneHouseJudgmentFormData): Issue[] {
  if (!judgmentNonHousingUseDeclared(form)) return [];
  const { nonHousingUseStartDate: start, nonHousingUseEndDate: end } = form;
  const issues: Issue[] = [];
  if (!start) issues.push({ field: "nonHousingUseStartDate", severity: "error", message: "주택 외 용도로 바꾼 날을 입력하세요." });
  if (!end) issues.push({ field: "nonHousingUseEndDate", severity: "error", message: "다시 주택으로 바꾼 날(주거용 사용 개시일)을 입력하세요." });
  if (!start || !end) return issues;
  const fieldOf = (f: NonHousingUseRuleIssue["field"]) =>
    ({ startDate: "nonHousingUseStartDate", endDate: "nonHousingUseEndDate", residence: "residencePeriodMonthsAsset", both: "nonHousingUse" })[f];
  const primary = form.assets?.[0];
  const householdStartDate = judgmentHouseholdHoldingStart(form);
  for (const i of nonHousingUseRuleIssues({
    householdStartDate,
    startDate: start,
    endDate: end,
    acquisitionDate: form.assets?.[0]?.acquisitionDate ?? "",
    transferDate: form.transferDate,
    hasNonHousingToHousingConversion: judgmentUsageConversionStart(form as OneHouseJudgmentFormData) !== undefined,
    // 구간 입력은 ④가 점포 기간을 빼고 센다 — 상한 검사는 날짜가 없는 직접 입력만.
    residenceMonths:
      primary?.residenceInputMode === "direct"
        ? deriveResidencePeriodMonths(primary, form.transferDate, form.residencePeriodMonths)
        : undefined,
  })) {
    issues.push({ field: fieldOf(i.field), severity: "error", message: i.message });
  }
  if (
    judgmentNonResidentPeriodVisible(form) &&
    form.residentFromDate &&
    start < form.residentFromDate &&
    (form.nonResidentStartDate || householdStartDate || form.assets?.[0]?.acquisitionDate || "") < end
  ) {
    issues.push({
      field: "nonHousingUse",
      severity: "error",
      message: "보유 중 비거주 기간과 겹칩니다 — 같은 날을 두 번 빼지 않도록 두 기간이 겹치지 않게 입력하세요.",
    });
  }
  if (issues.length === 0) {
    issues.push({
      field: "nonHousingUse",
      severity: "warning",
      message: "주택 외 용도 사용 기간은 이 판정에만 반영됩니다 — 양도세 계산기로 넘기면 취득일부터 센 보유·거주기간으로 다시 계산되니 결과를 따로 확인하세요.",
    });
  }
  return issues;
}
