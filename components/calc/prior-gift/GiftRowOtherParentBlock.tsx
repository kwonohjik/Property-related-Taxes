"use client";

/**
 * GiftRowOtherParentBlock — 상속세 사전증여: 다른 부모 증여와 §47② 합산한 회차의 증여일·가액
 * (기납부 증여세 자동값 전용 — `lib/calc/prior-gift-other-parent.ts`)
 */

import { useState } from "react";
import { CurrencyInput } from "@/components/calc/inputs/CurrencyInput";
import { parseAmount } from "@/components/calc/inputs/CurrencyInput";
import { ToggleCard } from "@/components/calc/inputs/ToggleCard";
import { DateInput } from "@/components/ui/date-input";
import { hasOtherDoneeRow } from "@/lib/calc/prior-gift-other-parent";
import { isOtherParentEligible } from "@/lib/calc/prior-gift-other-parent";
import type { PriorGift } from "@/lib/tax-engine/types/inheritance-gift.types";

export function GiftRowOtherParentBlock({
  gift,
  index,
  siblings,
  set,
}: {
  gift: PriorGift;
  index: number;
  siblings?: PriorGift[];
  set: (patch: Partial<PriorGift>) => void;
}) {
  // 켜 둔 상태는 화면에만 둔다 — 값이 있으면 다시 열 때 켜진다
  const [on, setOn] = useState(() => Boolean(gift.otherParentGiftDate) || Boolean(gift.otherParentGiftAmount));
  if (!isOtherParentEligible(gift)) return null;
  const filled = Boolean(gift.otherParentGiftDate) && (gift.otherParentGiftAmount ?? 0) > 0;
  const list = siblings && index < siblings.length ? siblings.map((g, i) => (i === index ? gift : g)) : [gift];
  const manual = filled && hasOtherDoneeRow(list, list.length === 1 ? 0 : index);
  return (
    <div data-testid="prior-gift-other-parent">
      <ToggleCard
        tone="sky"
        title="다른 부모 증여와 합산 신고한 회차"
        description="피상속인의 배우자(수증자의 다른 부모)에게서 받아 이 증여와 합산하는 증여가 있으면 켜세요. 상속재산에는 더하지 않고, 기납부 증여세를 「합산 산출세액 × 이 증여가액 비율」(재산세과-1658·재산세과-81)로 계산하는 데만 씁니다."
        checked={on}
        onCheckedChange={(v) => {
          setOn(v);
          if (!v) set({ otherParentGiftDate: undefined, otherParentGiftAmount: undefined });
        }}
      >
          <div>
            <p className="mb-1 text-caption">다른 부모 증여일</p>
            <DateInput value={gift.otherParentGiftDate ?? ""} onChange={(v) => set({ otherParentGiftDate: v || undefined })} />
          </div>
          <CurrencyInput
            label="다른 부모 증여재산가액"
            value={gift.otherParentGiftAmount ? String(gift.otherParentGiftAmount) : ""}
            onChange={(v) => set({ otherParentGiftAmount: parseAmount(v) || undefined })}
          />
          {manual && (
            <p data-testid="prior-gift-other-parent-manual" className="text-caption text-amber-700 dark:text-amber-400">
              같은 수증자의 사전증여가 여러 건이면 자동으로 나누지 않습니다 — 기납부 증여세를 직접 입력하세요.
            </p>
          )}
          {filled && gift.giftDate && gift.otherParentGiftDate! <= gift.giftDate && (
            <p className="text-caption text-amber-700 dark:text-amber-400">
              다른 부모 증여가 먼저이거나 같은 날이면 증여재산공제를 나눠 쓰므로, 과세표준도 신고서 값으로 「직접 입력」하세요.
            </p>
          )}
      </ToggleCard>
    </div>
  );
}
