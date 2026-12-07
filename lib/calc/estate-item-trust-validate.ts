/**
 * 신탁수익권(상증령 §61) 입력 검증 — ⑧(inheritance-validate·gift-tax-form-validate)·⑫ 공용 leaf.
 *
 * - `trustScheduleIssue(item)`: 평가기준일 없이 보는 것 — 자산 스키마(`trustBenefitItemSchema`) superRefine과 ⑧.
 * - `trustDateIssue(item, 평가기준일)`: 평가기준일(상속개시일·증여일)이 필요한 것 — 루트 refine(`inheritance-gift-required-refines`)과 ⑧.
 *
 * 수익권 현가를 쓰는 분기(원본권·수익권 — 수익자 다름)만 묻는다. 동일수익자(§61①1호)는 신탁재산 가액 그대로다.
 */
import { parseISO } from "@/lib/tax-engine/utc-date";
import { trustRateAt } from "@/lib/tax-engine/valuation-annuity-core";
import { lifeTableGapReason } from "@/lib/tax-engine/life-expectancy";
import type { EstateItem } from "@/lib/tax-engine/types/inheritance-gift.types";

export interface TrustBenefitIssue {
  field: "trustIncomeMaturityDate" | "trustBeneficiaryAge" | "trustFirstIncomeDate";
  message: string;
}


const toUtc = (d: Date | string): Date => (d instanceof Date ? d : parseISO(d));

function usesIncomePV(item: EstateItem): boolean {
  return (
    item.category === "trust_benefit" &&
    (item.trustBeneficiaryType === "diff_principal" || item.trustBeneficiaryType === "diff_income")
  );
}

export function trustScheduleIssue(item: EstateItem): TrustBenefitIssue | undefined {
  if (!usesIncomePV(item) || item.trustRemainingYearsOverride != null) return undefined;
  const timing = item.trustAnnuityType ?? "finite";
  if (timing === "lifetime" && (!item.trustBeneficiaryGender || item.trustBeneficiaryAge == null)) {
    return { field: "trustBeneficiaryAge", message: "종신 기대여명을 위한 수익자 성별·나이를 입력하세요." };
  }
  if (timing !== "finite") return undefined;
  if (!item.trustFirstIncomeDate) {
    return { field: "trustFirstIncomeDate", message: "신탁수익권: 평가기준일 이후 첫 수익 지급일을 입력하세요 (상속세 및 증여세법 시행령 §61①2호나 — 평가기준일부터 수익시기까지의 연수)." };
  }
  if (!item.trustIncomeMaturityDate) {
    return { field: "trustIncomeMaturityDate", message: "수익 만기일을 입력하세요(또는 잔존연수 직접 입력)." };
  }
  if (toUtc(item.trustFirstIncomeDate) > toUtc(item.trustIncomeMaturityDate)) {
    return { field: "trustFirstIncomeDate", message: "신탁수익권: 첫 수익 지급일은 수익 만기일보다 늦을 수 없습니다." };
  }
  return undefined;
}

export function trustDateIssue(item: EstateItem, valuationDate?: Date | string): TrustBenefitIssue | undefined {
  if (!usesIncomePV(item) || !valuationDate) return undefined;
  const v = toUtc(valuationDate);
  // 상증칙 §19의2① 이자율은 2017.3.10. 신설 — 그 전 시행본에 §61 계산식 이자율 규정 없음(부칙 제605호 제2조)
  if (trustRateAt(v) == null) {
    return {
      field: "trustFirstIncomeDate",
      message: "신탁수익권: 평가기준일이 2017.3.10. 전이면 원본권·수익권을 계산할 수 없습니다 — 수익권 할인 이자율(상속세 및 증여세법 시행규칙 §19의2①)은 2017.3.10. 이후 상속개시·증여분부터 적용되고(부칙 제605호 제2조), 그 전 시행규칙에는 이자율 규정이 없습니다.",
    };
  }
  const timing = item.trustAnnuityType ?? "finite";
  // 종신(§61② → §62 3호 기대여명) — 그 평가기준일에 쓸 생명표가 없으면 직접 입력 필수
  if (timing === "lifetime" && item.trustRemainingYearsOverride == null) {
    const gap = lifeTableGapReason(valuationDate);
    if (gap) return { field: "trustBeneficiaryAge", message: `신탁수익권: ${gap} — 「기대여명 연수 직접 입력」 칸에 연수를 입력하세요.` };
  }
  if (timing === "finite" && item.trustRemainingYearsOverride == null && item.trustFirstIncomeDate && toUtc(item.trustFirstIncomeDate) < v) {
    return { field: "trustFirstIncomeDate", message: "신탁수익권: 첫 수익 지급일은 평가기준일(상속개시일·증여일)보다 빠를 수 없습니다. 평가기준일 이후 첫 지급일을 입력하세요." };
  }
  return undefined;
}
