/**
 * estate-item-intangible-validate — 무체재산권 연도별 확정 수입(fixed_yearly) 입력 검증.
 * ⑧(inheritance-validate·InheritanceTaxFormErrors·gift-tax-form-validate)·⑫(estateItemSchema) 공용 leaf.
 * 배열 판정은 엔진 코어 `intangibleYearlyIncomesIssue` 단일 소스 — 잔존연수 N 도출도 엔진 헬퍼를 거친다.
 * (fixed·avg3y·appraisal 필수 입력은 종전대로 ⑫에서만 검증 — 이 leaf 범위 밖)
 */

import { intangibleYearlyIncomesIssue } from "@/lib/tax-engine/property-valuation-special-rights";
import type { EstateItem } from "@/lib/tax-engine/types/inheritance-gift.types";
import { injectIntangibleRemainingYears } from "./estate-item-valuation";

export interface IntangibleIssue {
  field: "intangibleYearlyIncomes" | "intangibleOriginDate" | "intangibleAuthorDeathDate";
  message: string;
}

/**
 * valuationDateISO: 상속개시일·증여일(YYYY-MM-DD). 없으면(날짜 미입력) 잔존연수를 알 수 없어 판정을 건너뛴다
 * — 평가기준일 미입력은 각 폼의 날짜 검증이 따로 막는다.
 */
export function intangibleIssue(item: EstateItem, valuationDateISO?: string): IntangibleIssue | null {
  if (item.category !== "intangible_ip" || item.intangibleIncomeMode !== "fixed_yearly") return null;
  const who = item.name?.trim() || "무체재산권";
  if (item.intangibleRemainingYearsOverride == null) {
    // 표의 행 수(N)를 정하려면 기산일이 필요하다 — ⑫ superRefine의 기산일 규칙과 같은 판정·문구
    if (item.intangibleIpType === "copyright") {
      if (!item.intangibleAuthorDeathDate) {
        return { field: "intangibleAuthorDeathDate", message: `${who}: 저작자 사망일을 입력하세요.` };
      }
    } else if (!item.intangibleOriginDate) {
      return { field: "intangibleOriginDate", message: `${who}: 출원일(또는 설정등록일)을 입력하세요.` };
    }
    if (!valuationDateISO) return null;
  }
  const years = injectIntangibleRemainingYears(item, valuationDateISO).intangibleRemainingYears ?? 0;
  const issue = intangibleYearlyIncomesIssue(item.intangibleYearlyIncomes, years);
  return issue ? { field: "intangibleYearlyIncomes", message: `${who}: ${issue}` } : null;
}

/** ⑧ 메시지 전용 래퍼 */
export function validateIntangibleItem(item: EstateItem, valuationDateISO?: string): string | null {
  return intangibleIssue(item, valuationDateISO)?.message ?? null;
}
