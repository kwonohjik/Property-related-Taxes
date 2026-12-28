/**
 * 가업 사후관리 — 위반 사건 위의 공통 입력.
 * 2023.1.1. 전 부과 이력(법률 제19195호 부칙 §7②) · 처분 비율의 분모(§15⑩1호) · 종전 부과분.
 */
import type { ReactNode } from "react";
import { CurrencyInput } from "@/components/calc/inputs/CurrencyInput";
import { RadioCardGroup } from "@/components/calc/inputs/RadioCardGroup";
import { ToggleCard } from "@/components/calc/inputs/ToggleCard";
import type { Pre2023AssessmentStatus } from "@/lib/tax-engine/types/inheritance-family-business-postmgmt.types";

const PRE_2023_OPTIONS: Array<{ value: Pre2023AssessmentStatus; label: string }> = [
  { value: "none", label: "없음" },
  { value: "asset_disposal_only", label: "가업용 자산 처분 사유로만" },
  { value: "other", label: "그 밖의 사유" },
];

export function FamilyBusinessDisposalFields({
  showPre2023,
  pre2023Status,
  onPre2023StatusChange,
  priorAssessedOn,
  onPriorAssessedOnChange,
  priorAssessedForced,
  priorAssessedValue,
  onPriorAssessedValueChange,
  showTotal,
  totalValue,
  onTotalValueChange,
  unitPriorInputs,
}: {
  showPre2023: boolean;
  pre2023Status: Pre2023AssessmentStatus | "";
  onPre2023StatusChange: (v: Pre2023AssessmentStatus) => void;
  priorAssessedOn: boolean;
  onPriorAssessedOnChange: (v: boolean) => void;
  /** 부과 이력 「처분 사유로만」을 골라 켜진 상태로 고정 */
  priorAssessedForced: boolean;
  priorAssessedValue: string;
  onPriorAssessedValueChange: (v: string) => void;
  showTotal: boolean;
  totalValue: string;
  onTotalValueChange: (v: string) => void;
  /** 가업이 둘 이상 — 종전 부과분을 기업별로 받는다 */
  unitPriorInputs?: ReactNode;
}) {
  return (
    <>
      {showPre2023 && (
        <div className="space-y-1">
          <p className="text-xs font-medium text-gray-600 dark:text-gray-400">
            2023.1.1. 전에 사후관리 위반으로 상속세를 부과받은 적
          </p>
          <RadioCardGroup<Pre2023AssessmentStatus>
            name="pre2023-status"
            data-testid="fb-postmgmt-pre2023-status"
            layout="inline"
            tone="violet"
            value={pre2023Status}
            options={PRE_2023_OPTIONS}
            onChange={onPre2023StatusChange}
          />
        </div>
      )}
      <ToggleCard
        tone="sky"
        data-testid="fb-postmgmt-prior-assessed"
        checked={priorAssessedOn}
        onCheckedChange={onPriorAssessedOnChange}
        disabled={priorAssessedForced}
        disabledReason={priorAssessedForced ? "부과 이력에서 「가업용 자산 처분 사유로만」을 골라 켜져 있습니다." : undefined}
        title="이미 상속세를 부과받은 가업용 자산 처분이 있음"
        description="부과받은 뒤의 추가 처분은 크기와 관계없이 늘어난 부분을 계산합니다."
      >
        <div className="pt-2">
          {unitPriorInputs ?? (
            <CurrencyInput
              label="종전에 부과받은 처분 자산의 가액 합계"
              value={priorAssessedValue}
              onChange={onPriorAssessedValueChange}
              hint="상속개시일 현재 가액. 아래 위반 사건에는 아직 부과받지 않은 처분만 넣습니다. 당초 신고 내용 칸에는 추징 전 신고 내용을 넣습니다."
            />
          )}
        </div>
      </ToggleCard>
      {showTotal && (
        <CurrencyInput
          label="상속개시일 현재 가업용자산 가액"
          value={totalValue}
          onChange={onTotalValueChange}
          hint="상속개시일 현재 가액(상증령 §15⑩). 개인: 가업에 직접 쓰는 토지·건축물·기계장치 등 / 법인: 사업에 직접 쓰는 사업용 고정자산(사업무관자산 제외) (§15⑨)"
        />
      )}
    </>
  );
}
