"use client";

/**
 * EmployeeHousingUsageFields — 「소득세법 시행령」 §167의3①4호 사원용 주택(10년 미만)의 **제공 상태** 입력 (MHS2612-MS-23).
 * 보유 주택 행(`HouseEntrySpecialExclusionSection`, 모든 화면)과 양도 주택(`SellingHouseExclusionSection`, 다주택 중과 판정 메뉴만)이 같은 칸을 쓴다.
 *
 * 「양도일 현재 종업원에게 무상 제공 중」과 「무상 제공을 그만둔 날」은 택일이다(`employee-housing-usage-status.ts` — 빈 값 = 「모름」은 ⑧이 막는다).
 * 무상 제공 기간이 0 < 기간 < 10년일 때만 렌더한다(10년 이상 경로는 상태를 묻지 않는다 — O-18).
 * 정책: ToggleCard/DateInput 전용 · 선택 시 날짜를 직접 지운다(useEffect 미러링 금지).
 */

import { DateInput } from "@/components/ui/date-input";
import { ToggleCard } from "@/components/calc/inputs/ToggleCard";
import { employeeHousingUsageAsked } from "@/lib/calc/employee-housing-usage-status";
import type { EmployeeHousingUsageSource } from "@/lib/calc/employee-housing-usage-status";
import { MULTI_HOUSE } from "@/lib/tax-engine/legal-codes/transfer-house";

export interface EmployeeHousingUsageValue {
  employeeHousingInUse?: boolean;
  employeeHousingEndDate?: string;
}

interface Props {
  value: EmployeeHousingUsageSource;
  onPatch: (patch: EmployeeHousingUsageValue) => void;
  tone: "amber" | "rose";
  /** 그만둔 날 칸의 `data-field`(⑧ 오류 칸 이동) — 명부 행은 행 단위로 이동하므로 비운다 */
  fieldEndDate?: string;
  /** 「제공 중」 칩의 data-testid */
  inUseTestId?: string;
}

export function EmployeeHousingUsageFields({ value, onPatch, tone, fieldEndDate, inUseTestId }: Props) {
  if (!employeeHousingUsageAsked(value)) return null;
  return (
    <div className="space-y-2 pt-1" data-testid="employee-housing-usage-fields">
      <ToggleCard
        variant="chip"
        tone={tone}
        data-testid={inUseTestId}
        data-field={value.employeeHousingInUse === true ? fieldEndDate : undefined}
        checked={value.employeeHousingInUse === true}
        onCheckedChange={(b) =>
          onPatch(b ? { employeeHousingInUse: true, employeeHousingEndDate: undefined } : { employeeHousingInUse: undefined })
        }
        title="양도일 현재 종업원에게 무상 제공 중"
      />
      {value.employeeHousingInUse !== true && (
        <div className="space-y-1" data-field={fieldEndDate}>
          <label className="block text-caption text-muted-foreground font-medium">
            무상 제공을 그만둔 날{" "}
            <span className="text-muted-foreground font-normal">(양도일 전이어야 합니다)</span>
          </label>
          <DateInput value={value.employeeHousingEndDate ?? ""} onChange={(v) => onPatch({ employeeHousingEndDate: v || undefined })} />
        </div>
      )}
      <p className="text-caption text-muted-foreground">
        그만둔 날 또는 「양도일 현재 종업원에게 무상 제공 중」 중 하나가 필요합니다 ({MULTI_HOUSE.EMPLOYEE_HOUSING_4HO})
      </p>
    </div>
  );
}
