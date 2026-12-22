"use client";

import { useMemo } from "react";
import { DateInput } from "@/components/ui/date-input";
import { RadioCardGroup } from "@/components/calc/inputs/RadioCardGroup";
import { ToggleCard } from "@/components/calc/inputs/ToggleCard";
import { TaxHelp } from "@/components/calc/inputs/TaxHelp";
import { vacantHouseFlags } from "@/lib/calc/acquisition-local-reduction-fields";
import { vacantPeriodPreview } from "@/lib/calc/acquisition-local-reduction-fields";
import { competingReductionNames } from "@/lib/calc/acquisition-veteran-calamity-fields";
import { ACQUISITION_REGIONAL } from "@/lib/tax-engine/legal-codes";
import { OrdinanceBlock, StackBanner, YesNoField, hintCls } from "./Step5LocalParts";
import { labelCls, type FormState } from "./shared";

interface Props {
  form: FormState;
  set: <K extends keyof FormState>(key: K, value: FormState[K]) => void;
}

const SELF = "빈집 정비";

/**
 * Step 5 보조: 빈집 정비 취득세 25% 경감 — 지방세특례제한법 §75의6
 * (계획: docs/00-pm/acquisition-pop-decline-unsold-rural-vacant.plan.md §7). 칸 노출 술어는 `lib/calc/acquisition-local-reduction-fields.ts`
 * (④·⑧과 같은 소스), 철거일·취득일 관계(시행일·3년·일몰)는 엔진 `resolveVacantHouseRange`.
 * 입력 순서 = 엔진 판정 순서(빈집 해당 → 철거일 → 공동주택·오피스텔 모든 세대 → 조례).
 */
export function Step5VacantHouse({ form, set }: Props) {
  const f = useMemo(() => vacantHouseFlags(form), [form]);
  const preview = useMemo(() => vacantPeriodPreview(form), [form]);
  const others = useMemo(() => competingReductionNames(form, SELF), [form]);

  return (
    <ToggleCard
      tone="violet"
      data-testid="vacant-house-card"
      title="빈집 정비 감면 (지방세특례제한법 §75의6)"
      description="빈집을 철거한 뒤 철거된 날부터 3년 이내에 신축하여 취득하는 주택·건축물 — 취득세 25% 경감(75만원 한도) · 2026.1.1. 이후 철거분 · 2028.12.31.까지 취득분"
      checked={form.isVacantHouseReduction}
      onCheckedChange={(v) => set("isVacantHouseReduction", v)}
      trailing={
        <TaxHelp
          title="빈집 정비 취득세 경감 (지특법 §75의6)"
          summary="빈집을 철거한 뒤 철거된 날부터 3년 이내에 신축하여 취득하는 주택·건축물의 취득세를 25% 경감하되 75만원을 한도로 합니다."
          details={`## 요건 (§75의6①)
- **빈집**(「빈집 및 소규모주택 정비에 관한 특례법」 §2①1호·「농어촌정비법」 §2 12호)을 **철거한 뒤 신축하여 취득**하는 주택 또는 건축물
- 공동주택·오피스텔은 **모든 세대가 빈집**인 경우로 한정
- 빈집이 **사실상 철거된 날**(알 수 없으면 공부상 철거된 날)부터 **3년 이내**에 신축하여 취득
- 2026.1.1. 이후 빈집이 철거되는 경우부터 적용 · 2028.12.31.까지 취득분
- 취득자 제한 문언이 없어 개인·법인·비영리법인 모두 대상이며 신축만 계산합니다(증축·개축은 대상으로 보지 않습니다)

## 한도 · 조례 (§75의6②)
- 경감액이 75만원을 넘으면 75만원 한도
- 조례로 25% 범위에서 추가 경감 가능 — 합산 150만원 한도(공동명의는 지분율을 곱한 한도로 계산 · 확인 필요)

## 추징
취득세에는 추징 규정이 없습니다.`}
          legalBasis={[ACQUISITION_REGIONAL.SECTION_75_6_1, ACQUISITION_REGIONAL.SECTION_75_6_2]}
        />
      }
    >
      <div className="space-y-3">
        {f.on && (
          <>
            <ToggleCard
              tone="violet"
              size="sm"
              data-testid="vacant-house-confirmed"
              title="철거한 건물이 빈집"
              description="빈집법 §2①1호 또는 농어촌정비법 §2 12호의 빈집입니다 — 선택하지 않으면 감면하지 않습니다"
              checked={form.vacantHouseConfirmed}
              onCheckedChange={(v) => set("vacantHouseConfirmed", v)}
            />
            <div data-testid="vacant-house-demolish-date">
              <label className={labelCls}>빈집 철거일</label>
              <DateInput value={form.vacantHouseDemolishDate} onChange={(v) => set("vacantHouseDemolishDate", v)} />
              <p className={hintCls}>2026.1.1. 이후 철거분부터 대상이고, 이날부터 3년 이내에 신축하여 취득해야 합니다</p>
              {preview && <p data-testid="vacant-house-preview" className="text-xs mt-1">{preview}</p>}
            </div>
            <div data-testid="vacant-house-demolish-kind">
              <p className={labelCls}>철거일의 구분</p>
              <RadioCardGroup<"actual" | "registry">
                name="vacantHouseDemolishDateKind"
                tone="violet"
                layout="inline"
                value={form.vacantHouseDemolishDateKind}
                onChange={(v) => set("vacantHouseDemolishDateKind", v)}
                options={[
                  { value: "actual", label: "사실상 철거된 날", testId: "vacant-house-kind-actual" },
                  { value: "registry", label: "공부상 철거된 날", description: "사실상 철거된 날을 알 수 없을 때만", testId: "vacant-house-kind-registry" },
                ]}
              />
            </div>
            <YesNoField
              label="철거한 빈집이 공동주택·오피스텔"
              name="vacantHouseMultiUnit"
              testId="vacant-house-multi-unit"
              value={form.vacantHouseMultiUnit}
              onChange={(v) => set("vacantHouseMultiUnit", v)}
              hint="공동주택·오피스텔은 모든 세대가 빈집이어야 합니다"
            />
            {f.allUnits && (
              <YesNoField
                label="모든 세대가 빈집이었음"
                name="vacantHouseAllUnitsVacant"
                testId="vacant-house-all-units"
                value={form.vacantHouseAllUnitsVacant}
                onChange={(v) => set("vacantHouseAllUnitsVacant", v)}
                hint="일부 세대만 빈집이었다면 감면하지 않습니다"
              />
            )}
            <OrdinanceBlock
              testId="vacant-house"
              clause="지방세특례제한법 §75의6②"
              on={form.vacantHouseOrdinanceOn}
              rate={form.vacantHouseOrdinanceRate}
              onToggle={(v) => set("vacantHouseOrdinanceOn", v)}
              onRate={(v) => set("vacantHouseOrdinanceRate", v)}
            />
          </>
        )}
        <StackBanner testId="vacant-house-stack-banner" others={others} />
      </div>
    </ToggleCard>
  );
}
