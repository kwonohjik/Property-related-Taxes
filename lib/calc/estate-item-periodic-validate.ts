/**
 * estate-item-periodic-validate — 정기금을 받을 권리(상증령 §62) 입력 검증.
 * ⑧(inheritance-validate·gift-tax-form-validate)·⑫(estateItemSchema) 공용 leaf. 시기 판정은 엔진 상수 단일 소스.
 */

import {
  PERIODIC_CURRENT_RULE_START,
  PERIODIC_LIFE_EXPECTANCY_START,
} from "@/lib/tax-engine/property-valuation-periodic";
import { lifeTableGapReason } from "@/lib/tax-engine/life-expectancy";
import type { EstateItem } from "@/lib/tax-engine/types/inheritance-gift.types";

export interface PeriodicIssue {
  field: "periodicAnnuityType" | "periodicAnnualAmount" | "periodicMaturityDate" | "periodicBeneficiaryAge";
  message: string;
}

/** valuationDateISO: 상속개시일·증여일(YYYY-MM-DD). 없으면 시기 판정은 건너뛰고 현행 기준으로 본다. */
export function periodicIssue(item: EstateItem, valuationDateISO?: string): PeriodicIssue | null {
  if (item.category !== "periodic_payment") return null;
  const who = item.name?.trim() || "정기금";
  const date = valuationDateISO?.slice(0, 10);
  if (date && date < PERIODIC_CURRENT_RULE_START) {
    return {
      field: "periodicAnnuityType",
      message: `${who}: 2003.12.31. 이전 상속·증여분 정기금은 종전 상증령 §62(잔존기간별 율·연령별 연수)로 평가하며 이 계산기는 지원하지 않습니다.`,
    };
  }
  if (!((item.periodicAnnualAmount ?? 0) > 0)) {
    return { field: "periodicAnnualAmount", message: `${who}: 1년분 정기금액을 입력하세요.` };
  }
  if (item.periodicRemainingYearsOverride != null) return null;
  const type = item.periodicAnnuityType ?? "finite";
  if (type === "finite" && !item.periodicMaturityDate) {
    return { field: "periodicMaturityDate", message: `${who}: 정기금 만기일을 입력하세요(또는 잔존연수 직접 입력).` };
  }
  if (type === "lifetime") {
    // 2011.1.1. 전은 75세까지의 기간 — 나이만 필요. 그 뒤는 성별·연령별 기대여명
    const needsGender = !date || date >= PERIODIC_LIFE_EXPECTANCY_START;
    if (item.periodicBeneficiaryAge == null || (needsGender && !item.periodicBeneficiaryGender)) {
      return {
        field: "periodicBeneficiaryAge",
        message: needsGender
          ? `${who}: 종신 기대여명을 위한 수급자 성별·나이를 입력하세요.`
          : `${who}: 75세까지의 기간을 위한 수급자 나이를 입력하세요(2010.12.31. 이전 상속·증여분).`,
      };
    }
    // 기대여명 구간인데 그 평가기준일에 쓸 생명표가 없으면 직접 입력 필수(조용히 0년으로 계산하지 않는다)
    const gap = needsGender ? lifeTableGapReason(date) : null;
    if (gap) {
      return { field: "periodicBeneficiaryAge", message: `${who}: ${gap} — 「기대여명 연수 직접 입력」 칸에 연수를 입력하세요.` };
    }
  }
  return null;
}

/** ⑧ 메시지 전용 래퍼 */
export function validatePeriodicItem(item: EstateItem, valuationDateISO?: string): string | null {
  return periodicIssue(item, valuationDateISO)?.message ?? null;
}
