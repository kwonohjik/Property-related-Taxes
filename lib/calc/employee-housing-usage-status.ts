/**
 * 「소득세법 시행령」 §167의3①4호 사원용주택의 **제공 상태** — ⑤·④·⑧·⑫ 공용 (MHS2612-MS-23 · P-07-d).
 *
 * 4호는 「종업원에게 무상으로 제공하는 사용자 소유의 주택으로서 … 무상제공기간이 10년 이상」(현재시제)이고, ④는 그 의무무상기간을
 * 채우기 전에 일반주택을 양도해도 장기사원용주택으로 본다. 그래서 10년 미만 사원용 주택은 **양도일 현재 무상 제공 중**일 때만 ④ 의제를 받는다.
 * 「양도일 현재 무상 제공 중」과 「제공을 그만둔 날」은 택일이다(어린이집 `daycare-usage-status.ts`와 같은 규약).
 * 날짜도 선택도 없으면 「모름」이라 ⑧·⑫가 막고, 엔진은 불성립으로 본다(`dutyPeriodPendingReason`).
 *
 * 종료일은 엔진이 읽지 않는다(4호에는 종료 후 N개월 축이 없고, 「양도일 전 종료」는 `employeeHousingInUse !== true`와 결론이 같다).
 * 종료일은 화면 ①·④·⑫ 검증(택일 모순 · 종료일 > 양도일)에만 쓰인다.
 * 10년 이상 경로(`isGroupExcludable`)는 상태를 묻지 않는다(O-18 기본안).
 */
import { MULTI_HOUSE } from "@/lib/tax-engine/legal-codes/transfer-house";

export interface EmployeeHousingUsageSource {
  isEmployeeHousing?: boolean;
  /** 폼은 문자열, ⑫ 행은 number */
  freeProvisionYears?: string | number;
  employeeHousingInUse?: boolean;
  employeeHousingEndDate?: string;
}

export interface EmployeeHousingUsageIssue {
  field: "employeeHousingEndDate";
  message: string;
}

const BASIS = `${MULTI_HOUSE.EMPLOYEE_HOUSING_4HO} · ${MULTI_HOUSE.DUTY_PERIOD_PENDING_BASIS}`;

/** 상태 칸을 묻는 범위 — 사원용 주택 + 0 < 무상 제공 기간 < 10년. */
export function employeeHousingUsageAsked(h: EmployeeHousingUsageSource): boolean {
  if (!h.isEmployeeHousing) return false;
  const years = typeof h.freeProvisionYears === "number" ? h.freeProvisionYears : parseFloat(h.freeProvisionYears ?? "");
  return Number.isFinite(years) && years > 0 && years < 10;
}

/** ⑧·⑫ — 물을 때 「제공 중」 선택도 종료일도 없으면 막는다(「모름」). */
export function employeeHousingUsageStatusIssue(h: EmployeeHousingUsageSource): EmployeeHousingUsageIssue | null {
  if (employeeHousingUsageAsked(h) && h.employeeHousingInUse !== true && !h.employeeHousingEndDate) {
    return {
      field: "employeeHousingEndDate",
      message: `사원용 주택: 무상 제공을 그만둔 날을 입력하거나 「양도일 현재 종업원에게 무상 제공 중」을 고르세요 (${BASIS})`,
    };
  }
  return null;
}

/** ⑫ 전용 — 종료일과 「제공 중」이 함께 오면 모순(⑤가 선택 시 날짜를 지우고 ④가 남은 날짜를 싣지 않는다). */
export function employeeHousingUsageStatusConflict(h: EmployeeHousingUsageSource): EmployeeHousingUsageIssue | null {
  if (employeeHousingUsageAsked(h) && h.employeeHousingInUse === true && h.employeeHousingEndDate) {
    return {
      field: "employeeHousingEndDate",
      message: `사원용 주택 무상 제공을 그만둔 날과 「양도일 현재 무상 제공 중」은 함께 보낼 수 없습니다 (${BASIS})`,
    };
  }
  return null;
}

/**
 * ⑧·⑫ — 종료일이 양도일 **뒤**면 막는다(YYYY-MM-DD 문자열 비교). 엔진은 종료일을 읽지 않아 「제공 중」으로 읽히지 않으면 불성립이므로,
 * 양도일 뒤 종료일은 양도일 현재 제공 중인데도 불성립 → 중과가 된다. 종료일 = 양도일은 「종료」로 받는다(P-07-V16).
 */
export function employeeHousingEndAfterTransferIssue(
  h: EmployeeHousingUsageSource,
  transferDate: string | undefined,
): EmployeeHousingUsageIssue | null {
  if (!transferDate || !employeeHousingUsageAsked(h) || h.employeeHousingInUse === true || !h.employeeHousingEndDate) return null;
  if (h.employeeHousingEndDate <= transferDate) return null;
  return {
    field: "employeeHousingEndDate",
    message: `사원용 주택: 그만둔 날이 양도일 뒤입니다 — 양도일 현재 제공 중이면 「양도일 현재 종업원에게 무상 제공 중」을 고르세요 (${BASIS})`,
  };
}

/** ④ — 물을 때만 싣는다. 「제공 중」이면 남은 날짜는 싣지 않는다. 종료일은 ⑫ 택일·순서 검사용이다(엔진 미사용). */
export function employeeHousingUsagePayload(
  h: EmployeeHousingUsageSource,
): { employeeHousingInUse?: true; employeeHousingEndDate?: string } {
  if (!employeeHousingUsageAsked(h)) return {};
  if (h.employeeHousingInUse === true) return { employeeHousingInUse: true };
  return h.employeeHousingEndDate ? { employeeHousingEndDate: h.employeeHousingEndDate } : {};
}
