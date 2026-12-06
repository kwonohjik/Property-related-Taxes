/**
 * estate-item-receivable-validate — 채권 현가할인(상증칙 §18의2②1호) 시기·입회금 5년 간주 입력 검증.
 * ⑧(inheritance-validate·gift-tax-form-validate)·⑫(estateItemSchema) 공용 leaf. 시기 판정은 엔진 헬퍼 단일 소스.
 */

import {
  RECEIVABLE_FIVE_YEAR_START,
  resolveReceivableThresholdYears,
} from "@/lib/tax-engine/property-valuation-receivable";
import type { EstateItem } from "@/lib/tax-engine/types/inheritance-gift.types";

export interface ReceivableIssue {
  field: "receivableMode" | "receivableTermUndetermined" | "receivablePrincipal";
  message: string;
}

/** valuationDateISO: 상속개시일·증여일(YYYY-MM-DD). 없으면 시기 판정은 건너뛴다. */
export function receivableIssue(item: EstateItem, valuationDateISO?: string): ReceivableIssue | null {
  if (item.category !== "receivable" || item.receivableMode !== "discounted") return null;
  const who = item.name?.trim() || "채권";
  const date = valuationDateISO?.slice(0, 10);
  if (date && resolveReceivableThresholdYears(date) === null) {
    return {
      field: "receivableMode",
      message: `${who}: 2000.12.31. 이전 상속·증여분 채권은 현재가치 할인 규정(상증칙 §18의2②)이 없습니다. 「장기·변경 채권 현가할인」을 끄고 원본과 미수이자를 입력하세요.`,
    };
  }
  if (item.receivableTermUndetermined === true) {
    if (date && date < RECEIVABLE_FIVE_YEAR_START) {
      return {
        field: "receivableTermUndetermined",
        message: `${who}: 입회금·보증금 회수기간 5년 간주(상증칙 §18의2②1호 후단)는 2004.1.1. 이후 상속·증여분부터 적용됩니다.`,
      };
    }
    if (!((item.receivablePrincipal ?? 0) > 0)) {
      return { field: "receivablePrincipal", message: `${who}: 입회금·보증금 원본 가액을 입력하세요.` };
    }
  }
  return null;
}

/** ⑧ 메시지 전용 래퍼 */
export function validateReceivableItem(item: EstateItem, valuationDateISO?: string): string | null {
  return receivableIssue(item, valuationDateISO)?.message ?? null;
}
