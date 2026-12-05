"use client";

/**
 * GiftRowSameDonorBlock — 사전증여 행 «이번 증여자와 같은 사람인가» (상증법 §47② 동일인).
 *
 * 관계 값만으로는 사람을 구별할 수 없는 회차에만 보인다 — 노출 조건은 ⑧·⑫ 필수 조건과 같은 술어
 * (`needsSameDonorAnswer`). 기본값은 두지 않는다(미선택이면 ⑧이 막는다).
 * 계획: docs/00-pm/gift-same-donor-aggregation.plan.md §4.3
 */
import { RadioCardGroup } from "@/components/calc/inputs/RadioCardGroup";
import { deriveDonorRelation } from "@/lib/calc/prior-gift-donee-derive";
import { needsSameDonorAnswer } from "@/lib/tax-engine/gift-prior-aggregation";
import { GIFT } from "@/lib/tax-engine/legal-codes";
import type { GiftDonorRelation } from "@/lib/tax-engine/types/inheritance-gift.types";
import type { PriorGift } from "@/lib/tax-engine/types/inheritance-gift.types";

interface GiftRowSameDonorBlockProps {
  gift: PriorGift;
  index: number;
  currentDonor?: GiftDonorRelation;
  currentGiftDate?: string;
  set: (patch: Partial<PriorGift>) => void;
}

export function GiftRowSameDonorBlock({
  gift,
  index,
  currentDonor,
  currentGiftDate,
  set,
}: GiftRowSameDonorBlockProps) {
  if (!currentDonor || !needsSameDonorAnswer(gift, currentDonor, currentGiftDate ?? "")) return null;
  const grandparent = gift.donor === "grandparent";
  const sharesDeductionLimit = deriveDonorRelation(gift.donor!, false) !== "none";
  const value = gift.sameDonorAsCurrent === undefined ? "" : gift.sameDonorAsCurrent ? "yes" : "no";

  return (
    <div className="space-y-1.5" data-testid="gift-prior-same-donor">
      <p id={`gift-prior-same-donor-label-${index}`} className="text-xs font-medium text-gray-700 dark:text-gray-300">
        이번 증여자와 같은 사람인가요? <span className="text-destructive">*</span>
      </p>
      <RadioCardGroup<"yes" | "no" | "">
        name={`priorGiftSameDonor-${index}`}
        tone="violet"
        columns={2}
        aria-labelledby={`gift-prior-same-donor-label-${index}`}
        value={value}
        onChange={(v) => set({ sameDonorAsCurrent: v === "yes" })}
        options={[
          {
            value: "yes",
            label: grandparent ? "같은 분 또는 그 배우자" : "같은 사람",
            description: grandparent ? "예: 친조부와 친조모. 합산합니다." : "합산합니다.",
            testId: "gift-prior-same-donor-yes",
          },
          {
            value: "no",
            label: grandparent ? "부부였던 적이 없는 다른 분" : "다른 사람",
            description: grandparent ? "예: 친조부와 외조부. 합산하지 않습니다." : "합산하지 않습니다.",
            testId: "gift-prior-same-donor-no",
          },
        ]}
      />
      <p className="text-caption text-gray-600 dark:text-gray-400">
        {GIFT.AGGREGATION_SAME_PERSON} — 합산은 같은 사람(직계존속은 그 배우자 포함)의 증여만 대상입니다. 앞 회차의
        과세표준 ⑤·산출세액 ⑦에 다른 사람의 증여가 합산돼 있지 않은지 확인하세요.
        {grandparent && " 이혼한 조부모 사이의 합산 처리는 지원하지 않습니다."}
      </p>
      {value === "no" && (
        <p className="text-caption text-violet-800 dark:text-violet-300" data-testid="gift-prior-same-donor-excluded">
          이 회차는 합산하지 않으므로 과세표준 ⑤·산출세액 ⑦은 계산에 쓰지 않습니다.
          {sharesDeductionLimit &&
            " 그때 받은 증여재산공제는 같은 10년 한도에 들어가므로 「10년 내 기사용 공제」에 입력하세요."}
        </p>
      )}
    </div>
  );
}
