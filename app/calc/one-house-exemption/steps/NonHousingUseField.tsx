"use client";

/**
 * 판정 메뉴 — 보유 중 주택 외 용도(점포 등) 사용 기간 (집행기준 89-154-24 · 비과세 보유기간 통산)
 *
 * 주택을 점포로 용도변경해 쓰다 다시 주택으로 바꿔 양도하면, 보유기간은 취득일부터 양도일까지 중 **주택으로 사용한 기간**만 통산한다.
 * 게이트·규칙은 `lib/calc/one-house-non-housing-use.ts`(⑤·④·⑧)·`lib/calc/non-housing-use-rules.ts`(⑧·⑫ 공용). 판정 메뉴 전용이다.
 * 비주택으로 취득해 주택으로 바꾼 자산(`UsageConversionField` · §154⑤ 단서)과는 함께 쓰지 못한다(⑧이 막는다).
 */
import type { OneHouseJudgmentFormData } from "@/lib/stores/one-house-judgment-form.types";
import {
  judgmentHouseholdHoldingStart,
  judgmentNonHousingUseDeclared,
  judgmentNonHousingUseVisible,
} from "@/lib/calc/one-house-non-housing-use";
import { ToggleCard } from "@/components/calc/inputs/ToggleCard";
import { FieldCard } from "@/components/calc/inputs/FieldCard";
import { DateInput } from "@/components/ui/date-input";

export function NonHousingUseField({
  form,
  onChange,
}: {
  form: OneHouseJudgmentFormData;
  onChange: (patch: Partial<OneHouseJudgmentFormData>) => void;
}) {
  if (!judgmentNonHousingUseVisible(form)) return null;
  return (
    <ToggleCard
      data-testid="one-house-non-housing-use"
      checked={form.nonHousingUse}
      onCheckedChange={(nonHousingUse) => onChange({ nonHousingUse })}
      title="보유 중 주택을 점포 등 주택 외 용도로 사용한 기간이 있습니다"
      description="주택→점포→주택으로 용도변경했다면 비과세 보유·거주기간은 주택으로 사용한 기간만 통산합니다(집행기준 89-154-24)."
      tone="violet"
      lawRefs={[{ legalBasis: "소득세법 시행령 §154⑤", label: "영 §154⑤" }]}
    >
      {judgmentNonHousingUseDeclared(form) && (
        <div className="space-y-3 pt-1">
          <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
            <FieldCard
              field="nonHousingUseStartDate"
              label="주택 외 용도로 바꾼 날"
              required
              hint="점포 등으로 용도변경(사업장 사용 개시)한 날"
            >
              <DateInput
                data-testid="one-house-non-housing-use-start"
                value={form.nonHousingUseStartDate}
                onChange={(nonHousingUseStartDate) => onChange({ nonHousingUseStartDate })}
              />
            </FieldCard>
            <FieldCard
              field="nonHousingUseEndDate"
              label="다시 주택으로 바꾼 날"
              required
              hint="다시 주거용으로 사용을 시작한 날(불분명하면 건축물대장상 용도변경일)"
            >
              <DateInput
                data-testid="one-house-non-housing-use-end"
                value={form.nonHousingUseEndDate}
                onChange={(nonHousingUseEndDate) => onChange({ nonHousingUseEndDate })}
              />
            </FieldCard>
          </div>
          {judgmentHouseholdHoldingStart(form) && (
            <p className="text-micro text-muted-foreground" data-testid="one-house-non-housing-use-household-note">
              상속개시일·증여일 전이라도 동일세대 보유 시작일 뒤에 사용한 기간은 입력하세요 — 통산에서 뺍니다.
            </p>
          )}
          <p className="text-micro text-muted-foreground" data-testid="one-house-non-housing-use-residence-note">
            거주기간을 입주·퇴거일로 입력하면 이 기간의 거주는 빼고 셉니다. 개월 수로 입력할 때는 직접 빼고 입력하세요.
          </p>
          <p className="text-micro text-muted-foreground">
            2024.2.29. 이후 양도는 시행령 §154⑤ 단서 문언(다시 주거용으로 사용한 날부터)과 달라, 결론이 갈리면 확인 필요로 알립니다.
          </p>
        </div>
      )}
    </ToggleCard>
  );
}
