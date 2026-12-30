"use client";

/**
 * 증여세 부담부증여 — 증여자가 이 자산을 **증여받아** 취득했는가. 배우자·직계존비속에게 받은 지 10년(5년) 안이면 이월과세(§97의2)라
 * 이 화면에서 계산하지 않는다(⑧이 막는다 — 같은 술어 `gift-burdened-received-by-gift.ts`). 상속으로 취득했다고 답했으면 숨긴다.
 */
import { RadioCardGroup } from "@/components/calc/inputs/RadioCardGroup";
import { ToggleCard } from "@/components/calc/inputs/ToggleCard";
import { GIFT_BURDENED_CARRYOVER_ERROR, giftBurdenedCarryoverApplies } from "@/lib/calc/gift-burdened-received-by-gift";
import type { BurdenedGiftTransferTaxInput } from "@/lib/tax-engine/types/inheritance-gift-estate.types";

const OPTIONS = [
  { value: "spouse", label: "배우자" },
  { value: "lineal", label: "직계존비속" },
  { value: "other", label: "그 밖의 사람" },
];

export function BurdenedGiftReceivedByGiftField({
  bgt,
  set,
  giftDate,
  isHousing,
}: {
  bgt: BurdenedGiftTransferTaxInput;
  set: (patch: Partial<BurdenedGiftTransferTaxInput>) => void;
  giftDate: string | undefined;
  isHousing: boolean;
}) {
  if (bgt.acquisitionCause === "inheritance") return null;
  return (
    <ToggleCard
      tone="violet"
      title={`증여받은 ${isHousing ? "주택" : "자산"}입니다`}
      description="증여자가 이 자산을 다른 사람에게 증여받았으면 ON — 위 취득일에는 증여받은 날을 입력하세요."
      checked={bgt.receivedByGift === true}
      onCheckedChange={(on) => set({ receivedByGift: on || undefined, receivedGiftFrom: undefined })}
      lawRefs={[{ legalBasis: "소득세법 §97의2", label: "법 §97의2" }]}
      data-testid="bg-transfer-received-by-gift"
    >
      <div className="space-y-2" data-testid="bg-transfer-received-gift-from">
        <p className="text-sm font-medium">누구에게 증여받았나요?</p>
        <RadioCardGroup
          name="bg-transfer-received-gift-from"
          tone="violet"
          layout="inline"
          value={bgt.receivedGiftFrom ?? ""}
          onChange={(v) => set({ receivedGiftFrom: v as "spouse" | "lineal" | "other" })}
          options={OPTIONS}
        />
        {giftBurdenedCarryoverApplies(bgt, giftDate) && (
          <p className="text-xs text-rose-700 dark:text-rose-300" data-testid="bg-transfer-carryover-block">
            {GIFT_BURDENED_CARRYOVER_ERROR}
          </p>
        )}
      </div>
    </ToggleCard>
  );
}
