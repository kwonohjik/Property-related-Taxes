"use client";

import { FieldCard } from "@/components/calc/inputs/FieldCard";
import { RadioCardGroup } from "@/components/calc/inputs/RadioCardGroup";
import { ToggleCard } from "@/components/calc/inputs/ToggleCard";
import { ToneCard } from "@/components/calc/shared/ToneCard";
import { DateInput } from "@/components/ui/date-input";
import { selectedInheritedVehicleExempt } from "@/lib/calc/acquisition-inherited-vehicle-fields";
import { INHERITED_VEHICLE_EXEMPT_LABEL } from "@/lib/tax-engine/acquisition-inherited-vehicle-exempt";
import { inheritedVehicleExemptOptions } from "@/lib/tax-engine/acquisition-inherited-vehicle-exempt";
import { VEHICLE_AGE_LIMIT_TEXT } from "@/lib/tax-engine/acquisition-inherited-vehicle-exempt";
import { ACQUISITION_NON_REALTY as L } from "@/lib/tax-engine/legal-codes";
import type { FormState } from "./shared";

interface Props {
  form: FormState;
  set: <K extends keyof FormState>(key: K, value: FormState[K]) => void;
}

/** 자동차 상속 — 사용할 수 없는 차량의 비과세 사유 (「지방세법」 §9⑦) */
export function InheritedVehicleExemptField({ form, set }: Props) {
  const options = inheritedVehicleExemptOptions(form);
  if (options.length === 0) return null;
  const selected = selectedInheritedVehicleExempt(form);
  const hasAgeOption = options.includes("scrapped_after");
  return (
    <ToneCard tone="emerald" title="사용할 수 없는 차량의 상속 비과세" bodyClassName="space-y-3">
      <div data-testid="inherited-vehicle-exempt" className="space-y-3">
        <p className="text-xs text-muted-foreground">
          아래 사유에 해당하는 자동차는 상속에 따른 취득세를 부과하지 않습니다 ({L.NON_TAXABLE_INHERITED_VEHICLE}, {L.UNUSABLE_CAR}).
          {hasAgeOption && ` 차령 기준은 ${VEHICLE_AGE_LIMIT_TEXT}입니다 (${L.CAR_AGE_LIMIT}).`}
        </p>
        <RadioCardGroup
          tone="emerald"
          layout="stack"
          name="inheritedVehicleExempt"
          value={selected ?? ""}
          onChange={(v) => set("inheritedVehicleExempt", v)}
          options={[
            { value: "", label: "해당 없음", testId: "inherited-vehicle-none" },
            ...options.map((o) => ({ value: o, label: INHERITED_VEHICLE_EXEMPT_LABEL[o], testId: `inherited-vehicle-${o}` })),
          ]}
        />
        {selected === "scrapped_after" && (
          <>
            <FieldCard
              label="말소등록일"
              hint="기한은 상속개시일이 속하는 달의 말일부터 6개월(외국에 주소를 둔 상속인이 있으면 9개월)입니다. 2024.6.30. 이전 상속은 상속개시일부터 3개월입니다(외국에 주소를 둔 상속인이 있으면 2024.3.31. 이전 상속)"
              stacked
            >
              <DateInput value={form.vehicleDeregistrationDate} onChange={(v) => set("vehicleDeregistrationDate", v)} />
            </FieldCard>
            <ToggleCard
              tone="emerald"
              title="외국에 주소를 둔 상속인이 있음"
              description="2024.4.1. 이후 상속이면 말소등록 기한이 6개월이 아니라 9개월입니다"
              checked={form.hasOverseasHeir}
              onCheckedChange={(v) => set("hasOverseasHeir", v)}
            />
          </>
        )}
      </div>
    </ToneCard>
  );
}
