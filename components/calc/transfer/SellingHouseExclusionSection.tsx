"use client";

/**
 * SellingHouseExclusionSection — 양도(selling) 주택 자체 중과배제 특례 (2주택 이상)
 *
 * 양도 주택 자체가 배제 항목(저당권 실행·사원주택·조특 특례·문화재·어린이집)에 해당하면 중과 대상이 아니다.
 * 근거: 3주택 이상은 「소득세법 시행령」 §167의3①4·5·6·8·8의2호 직접, 2주택은 같은 영 §167의10①2호(준용).
 * 엔진은 effectiveHouseCount>=2 에서 sellingHouse.* 플래그로 평가한다(`multi-house-surcharge-exclusion.ts` — F-7).
 * 양도 주택을 기술하므로 폼-전역(form.sellingHouseExclusion).
 *
 * 정책: ToggleCard/DecimalInput 전용 · OFF 시 onChange 직접 patch(useEffect 미러링 금지).
 */

import { DecimalInput } from "@/components/calc/inputs/DecimalInput";
import { DayCareUsageFields } from "@/components/calc/transfer/DayCareUsageFields";
import { EmployeeHousingUsageFields } from "@/components/calc/transfer/EmployeeHousingUsageFields";
import { ToggleCard } from "@/components/calc/inputs/ToggleCard";
import { employeeHousingUsageAsked } from "@/lib/calc/employee-housing-usage-status";
import { MULTI_HOUSE } from "@/lib/tax-engine/legal-codes/transfer-house";
import { ToneCard } from "@/components/calc/shared/ToneCard";
import type { TransferFormData } from "@/lib/stores/calc-wizard-store";

type SellingExclusion = NonNullable<TransferFormData["sellingHouseExclusion"]>;

interface Props {
  value: SellingExclusion | undefined;
  onChange: (v: SellingExclusion | undefined) => void;
  /**
   * MHS2612-MS-23 — 사원용(10년 미만) 제공 상태 칸을 연다. **다주택 중과 판정 메뉴만** true다. 양도 주택 자신의 4호는 10년 이상만 보고,
   * 10년 미만 상태는 표 ⑤(다른 행을 양도 주택으로 볼 때)·D6 전환에서만 쓰여 계산기 결론에 닿지 않는다.
   */
  askEmployeeHousingUsage?: boolean;
}

export function SellingHouseExclusionSection({ value, onChange, askEmployeeHousingUsage = false }: Props) {
  const v = value ?? {};
  function patch(partial: Partial<SellingExclusion>) {
    onChange({ ...v, ...partial });
  }

  return (
    <ToneCard tone="amber" bodyClassName="space-y-2.5" title="양도 주택 중과배제 특례 (주택·입주권·분양권 합 2 이상 시)">
      <p className="text-caption text-muted-foreground">
        양도하는 주택 자체가 아래 사유에 해당하면 2주택 이상이어도 중과 배제됩니다
        (3주택 이상은 소령 §167의3①, 2주택은 소령 §167의10①2호 준용,
        주택과 조합원입주권·분양권 각 1개는 {MULTI_HOUSE.HOUSE_RIGHT_ONE_EACH_REFERENCE_BASIS}, 합 3 이상은 {MULTI_HOUSE.HOUSE_RIGHT_3PLUS_REFERENCE_BASIS} 준용).
      </p>

      {/* 저당권 실행 취득 (취득 후 3년 이내) */}
      <ToggleCard
        variant="chip"
        tone="amber"
        checked={v.isMortgageExecution ?? false}
        onCheckedChange={(b) => patch({ isMortgageExecution: b })}
        title="저당권 실행·채권변제 취득 (3년 이내)"
      />

      {/* 사원용 주택 (10년 이상 무상제공) */}
      <ToggleCard
        variant="card"
        tone="amber"
        checked={v.isEmployeeHousing ?? false}
        onCheckedChange={(b) =>
          patch({
            isEmployeeHousing: b,
            freeProvisionYears: b ? v.freeProvisionYears : undefined,
            employeeHousingInUse: b ? v.employeeHousingInUse : undefined,
            employeeHousingEndDate: b ? v.employeeHousingEndDate : undefined,
          })
        }
        title="사원용 주택"
        // SR1225-99 — 명부 행(`HouseEntrySpecialExclusionSection`)과 같은 문구(4호는 특수관계인인 종업원을 뺀다)
        description="종업원(특수관계인 제외)에게 10년 이상 무상 제공하는 사용자 소유 주택 (소령 §167의3①4호)"
      >
        <div className="space-y-1 pt-1" data-field="sellingHouseExclusion.freeProvisionYears">
          <label className="block text-caption text-muted-foreground font-medium">무상 제공 기간 (년)</label>
          <DecimalInput
            value={v.freeProvisionYears ?? ""}
            onChange={(s) => patch({ freeProvisionYears: s || undefined })}
            placeholder="무상 제공 기간"
          />
          <p className="text-caption text-muted-foreground">10년 이상이어야 배제 적용</p>
        </div>
        {askEmployeeHousingUsage && (
          <>
            <EmployeeHousingUsageFields
              value={v}
              onPatch={patch}
              tone="amber"
              fieldEndDate="sellingHouseExclusion.employeeHousingEndDate"
              inUseTestId="selling-employee-in-use"
            />
            {employeeHousingUsageAsked(v) && (
              <p className="text-caption text-muted-foreground">
                제공 상태는 이 주택을 다른 주택으로 볼 때(표 ⑤ · 양도 주택 바꾸기) 쓰입니다.
              </p>
            )}
          </>
        )}
      </ToggleCard>

      {/* 조특법 감면주택 — 소령 §167의3①5호. §97·§97의2·§98 감면 임대주택은 3호라 별도 섹션이다. */}
      <ToggleCard
        variant="chip"
        tone="amber"
        checked={v.isTaxSpecialExemption ?? false}
        onCheckedChange={(b) => patch({ isTaxSpecialExemption: b })}
        title="조특법 감면주택 (소령 §167의3①5호)"
        // SR1225-128 — §77은 2021.2.17. 시행본에서 5호에 들어왔다
        description="조특법 §77(2021.2.17. 이후 양도분부터)·§98의2·§98의3·§98의5~§98의8·§99·§99의2·§99의3에 따라 양도소득세가 감면되는 주택. §97·§97의2·§98 감면 임대주택은 「양도 주택이 조특법 감면 임대주택인 경우」에 입력하세요."
      />

      {/* 문화재 주택 */}
      <ToggleCard
        variant="chip"
        tone="amber"
        checked={v.isCulturalHeritage ?? false}
        onCheckedChange={(b) => patch({ isCulturalHeritage: b })}
        title="국가유산(문화재) 주택"
      />

      {/* 어린이집 (소령 §167의3①8호의2 — 5년 이상 사용 + 사용 종료 후 6개월 미경과) */}
      <ToggleCard
        variant="card"
        tone="amber"
        checked={v.isDayCareCenter ?? false}
        onCheckedChange={(b) =>
          patch({
            isDayCareCenter: b,
            dayCareOperationYears: b ? v.dayCareOperationYears : undefined,
            dayCareEndDate: b ? v.dayCareEndDate : undefined,
            dayCareInUse: b ? v.dayCareInUse : undefined,
          })
        }
        title="어린이집 운영 주택"
        description="인가 어린이집 또는 국가·지방자치단체 위탁 어린이집으로 5년 이상 사용 (소령 §167의3①8호의2)"
      >
        <DayCareUsageFields
          value={v}
          onPatch={patch}
          tone="amber"
          fieldYears="sellingHouseExclusion.dayCareOperationYears"
          fieldEndDate="sellingHouseExclusion.dayCareEndDate"
          inUseTestId="selling-daycare-in-use"
        />
      </ToggleCard>
    </ToneCard>
  );
}
