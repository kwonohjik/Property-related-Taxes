"use client";

import { CurrencyInput } from "@/components/calc/inputs/CurrencyInput";
import { FieldCard } from "@/components/calc/inputs/FieldCard";
import { RadioCardGroup } from "@/components/calc/inputs/RadioCardGroup";
import { ToggleCard } from "@/components/calc/inputs/ToggleCard";
import { ToneCard } from "@/components/calc/shared/ToneCard";
import { houseLandOnlyVisible } from "@/lib/calc/acquisition-tax-base-fields";
import { giftHouseLandVisible } from "@/lib/calc/acquisition-tax-base-fields";
import { vehiclePriceExceptionVisible } from "@/lib/calc/acquisition-tax-base-fields";
import { ACQUISITION } from "@/lib/tax-engine/legal-codes";
import { ACQUISITION_FAMILY_SALE as F } from "@/lib/tax-engine/legal-codes";
import { ACQUISITION_NON_REALTY as L } from "@/lib/tax-engine/legal-codes";
import { VEHICLE_PRICE_EXCEPTIONS } from "@/lib/tax-engine/acquisition-vehicle-tax-base";
import { VEHICLE_PRICE_EXCEPTION_LABEL } from "@/lib/tax-engine/acquisition-vehicle-tax-base";
import type { FormState } from "./shared";

interface Props {
  form: FormState;
  set: <K extends keyof FormState>(key: K, value: FormState[K]) => void;
}

/** 차량·기계장비 — 신고가액이 시가표준액보다 적어도 사실상취득가격으로 하는 사유 (「지방세법 시행령」 §18의3) */
export function VehiclePriceExceptionField({ form, set }: Props) {
  if (!vehiclePriceExceptionVisible(form)) return null;
  return (
    <ToneCard tone="amber" title="신고가액이 시가표준액보다 적습니다" bodyClassName="space-y-3">
      <div data-testid="vehicle-price-exception" className="space-y-3">
        <p className="text-xs text-muted-foreground">
          차량·기계장비는 신고가액이 시가표준액보다 적으면 시가표준액으로 과세합니다 ({L.VEHICLE_TAX_BASE}). 아래 사유에 해당하면 실제 취득가격으로 과세합니다 ({L.VEHICLE_PRICE_EXCEPTION}). 법인장부로 증명되더라도 중고이면 시가표준액이 하한이므로 「해당 없음」을 고르세요.
        </p>
        <RadioCardGroup
          tone="amber"
          layout="stack"
          name="vehiclePriceException"
          value={form.vehiclePriceException}
          onChange={(v) => set("vehiclePriceException", v)}
          options={[
            { value: "", label: "해당 없음 — 시가표준액으로 과세", testId: "vehicle-exception-none" },
            ...VEHICLE_PRICE_EXCEPTIONS.map((e) => ({ value: e, label: VEHICLE_PRICE_EXCEPTION_LABEL[e], testId: `vehicle-exception-${e}` })),
          ]}
        />
      </div>
    </ToneCard>
  );
}

/** 주택의 부속토지만 취득 — 저가 거래 차액의 전체 주택 환산(영 §11의3·§18의2 괄호) · 증여 중과의 3억 판정(영 §28의6①) */
export function HouseLandOnlyField({ form, set }: Props) {
  const conversion = houseLandOnlyVisible(form);
  if (!conversion && !giftHouseLandVisible(form)) return null;
  return (
    <ToggleCard
      tone="amber"
      title="주택의 부속토지만 취득"
      description={conversion
        ? `시가와의 차액 3억원을 전체 주택을 취득한 것으로 보아 판정합니다 (${F.LOW_PRICE_TYPE})`
        : `조정대상지역 증여 중과의 3억원 기준을 전체 주택의 시가표준액으로 판정합니다 (${ACQUISITION.GIFT_SURCHARGE_EXCLUSION}①)`}
      checked={form.isHouseLandOnly}
      onCheckedChange={(v) => set("isHouseLandOnly", v)}
    >
      <FieldCard
        label="전체 주택의 시가표준액"
        hint={`건물과 부속토지를 합한 주택공시가격${conversion ? " · 차액에 전체 주택 시가표준액을 부속토지 시가표준액으로 나눈 값을 곱해 환산합니다" : ""}. 위의 시가표준액 칸에는 취득한 부속토지의 시가표준액을 입력하세요`}
        unit="원"
        stacked
      >
        <CurrencyInput label="" hideLabel hideUnit value={form.wholeHouseStandardValue} onChange={(v) => set("wholeHouseStandardValue", v)} data-testid="house-land-whole-standard" />
      </FieldCard>
    </ToggleCard>
  );
}
