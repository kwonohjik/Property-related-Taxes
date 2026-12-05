"use client";

/**
 * SimultaneousSameDonorBlock — 동시증여 추가 건 «앞 건의 증여자와 다른 사람인가» (상증법 §47②)
 *
 * 다른 사람이면 건별로 계산하고 §53 공제는 상증령 §46①2호로 안분한다. 같은 사람이면 한 건으로 입력해야 한다.
 * 계획: docs/00-pm/gift-same-donor-aggregation.plan.md §6 Q-3
 */
import { RadioCardGroup } from "@/components/calc/inputs/RadioCardGroup";
import { GIFT } from "@/lib/tax-engine/legal-codes";
import type { GiftDonorRelation } from "@/lib/tax-engine/types/inheritance-gift.types";

interface SimultaneousSameDonorBlockProps {
  index: number;
  donor: GiftDonorRelation;
  /** 같은 관계 그룹인 앞선 건의 이름 */
  others: string[];
  value: boolean | undefined;
  onChange: (isDifferent: boolean) => void;
}

export function SimultaneousSameDonorBlock({ index, donor, others, value, onChange }: SimultaneousSameDonorBlockProps) {
  const grandparent = donor === "grandparent";
  const labelId = `sim-card-${index}-same-donor-label`;

  return (
    <div className="space-y-1.5" data-testid={`sim-card-${index}-same-donor`}>
      <p id={labelId} className="text-xs font-semibold text-sky-800 dark:text-sky-200">
        {others.join("·")}의 증여자와 다른 사람인가요? <span className="text-destructive">*</span>
      </p>
      <RadioCardGroup<"different" | "same" | "">
        name={`sim-same-donor-${index}`}
        tone="violet"
        columns={2}
        aria-labelledby={labelId}
        value={value === undefined ? "" : value ? "different" : "same"}
        onChange={(v) => onChange(v === "different")}
        options={[
          {
            value: "different",
            label: grandparent ? "부부였던 적이 없는 다른 분" : "다른 사람",
            description: grandparent ? "예: 친조부와 외조부. 건별로 계산합니다." : "건별로 계산합니다.",
            testId: `sim-card-${index}-same-donor-different`,
          },
          {
            value: "same",
            label: grandparent ? "같은 분 또는 그 배우자" : "같은 사람",
            description: grandparent ? "예: 친조부와 친조모. 한 건으로 합산합니다." : "한 건으로 합산합니다.",
            testId: `sim-card-${index}-same-donor-same`,
          },
        ]}
      />
      <p className="text-caption text-gray-600 dark:text-gray-400">
        {GIFT.AGGREGATION_SAME_PERSON} — 같은 사람(직계존속은 그 배우자 포함)의 증여는 합산합니다.
        {grandparent && " 이혼한 조부모 사이의 합산 처리는 지원하지 않습니다."}
      </p>
    </div>
  );
}
