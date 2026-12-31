"use client";

/** 차량·기계장비·선박·항공기의 종류 — 「지방세법」 §12① 세율 구분. 간주취득이면 보이지 않는다 */
import { RadioCardGroup } from "@/components/calc/inputs/RadioCardGroup";
import {
  matchingNonRealtyKind,
  NON_REALTY_KIND_QUESTION,
  NON_REALTY_KIND_SPECS,
  nonRealtyKindRequired,
  type NonRealtyKind,
} from "@/lib/tax-engine/acquisition-non-realty-rate";
import type { FormState } from "./shared";

interface Props {
  form: FormState;
  set: <K extends keyof FormState>(key: K, value: FormState[K]) => void;
}

export function NonRealtyKindField({ form, set }: Props) {
  if (!nonRealtyKindRequired(form)) return null;
  const options = (Object.keys(NON_REALTY_KIND_SPECS) as NonRealtyKind[])
    .filter((k) => NON_REALTY_KIND_SPECS[k].property === form.propertyType)
    .map((k) => ({ value: k, label: NON_REALTY_KIND_SPECS[k].label, description: NON_REALTY_KIND_SPECS[k].description }));
  return (
    <div data-testid="acq-non-realty-kind" className="space-y-1">
      <p className="text-xs font-medium">{NON_REALTY_KIND_QUESTION[form.propertyType]}</p>
      <RadioCardGroup
        tone="sky"
        layout="stack"
        name="nonRealtyKind"
        value={matchingNonRealtyKind(form.propertyType, form.nonRealtyKind) ?? ""}
        onChange={(v) => set("nonRealtyKind", v)}
        options={options}
      />
    </div>
  );
}
