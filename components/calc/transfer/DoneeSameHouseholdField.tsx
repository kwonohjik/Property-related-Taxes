"use client";

/**
 * 부담부증여 — 「받는 사람이 증여자와 같은 세대인가」 (증여세 화면 · 양도세 계산기 공용).
 *
 * 배우자는 늘 같은 세대라 묻지 않고 안내만 보인다. 문구·게이트는 `lib/calc/gift-burdened-donee-household.ts`,
 * 판정과 근거는 엔진 `one-house/donee-household.ts`.
 */
import { FieldCard } from "@/components/calc/inputs/FieldCard";
import { RadioCardGroup } from "@/components/calc/inputs/RadioCardGroup";
import { ToneCard } from "@/components/calc/shared/ToneCard";
import {
  DONEE_SAME_HOUSEHOLD_HINT,
  DONEE_SAME_HOUSEHOLD_LABEL,
  DONEE_SPOUSE_NOTICE,
} from "@/lib/calc/gift-burdened-donee-household";

const OPTIONS = [
  { value: "yes", label: "같은 세대" },
  { value: "no", label: "별도세대" },
];

export function DoneeSameHouseholdField({
  name,
  isSpouse,
  value,
  onChange,
  field,
}: {
  name: string;
  isSpouse: boolean;
  value: "yes" | "no" | "";
  onChange: (v: "yes" | "no") => void;
  /** ⑧ 오류 위치로 스크롤할 때 쓰는 필드명 */
  field?: string;
}) {
  if (isSpouse) {
    return (
      <ToneCard tone="violet" className="py-2">
        <p className="text-xs" data-testid="donee-spouse-same-household">
          {DONEE_SPOUSE_NOTICE}
        </p>
      </ToneCard>
    );
  }
  return (
    <FieldCard label={DONEE_SAME_HOUSEHOLD_LABEL} hint={DONEE_SAME_HOUSEHOLD_HINT} field={field} required>
      <div data-testid="donee-same-household">
        <RadioCardGroup
          name={`donee-same-household-${name}`}
          tone="violet"
          layout="inline"
          value={value}
          onChange={(v) => onChange(v as "yes" | "no")}
          options={OPTIONS}
        />
      </div>
    </FieldCard>
  );
}
