"use client";

/** GiftRowDonorField — 증여세 사전증여 행의 증여자 선택 (800줄 정책 분리 · 값 정리는 GiftRowEditor `handleDonorChange`) */
import { GIFT_DONOR_LABELS } from "@/components/calc/prior-gift/meta";
import { GIFT_DONOR_LIST } from "@/components/calc/prior-gift/meta";
import type { GiftDonorRelation } from "@/lib/tax-engine/types/inheritance-gift.types";

interface GiftRowDonorFieldProps {
  donor?: GiftDonorRelation;
  onChange: (donor: GiftDonorRelation | undefined) => void;
}

export function GiftRowDonorField({ donor, onChange }: GiftRowDonorFieldProps) {
  return (
    <div className="space-y-1">
      <label className="block text-xs font-medium text-gray-600 dark:text-gray-400">
        증여자 (동일인 그룹 판정) <span className="text-destructive">*</span>
      </label>
      <select
        data-testid="gift-prior-donor-select"
        value={donor ?? ""}
        onChange={(e) => onChange((e.target.value || undefined) as GiftDonorRelation | undefined)}
        className="w-full rounded-md border border-input bg-background px-3 py-2 text-sm focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
      >
        <option value="">선택</option>
        {GIFT_DONOR_LIST.map((d) => (
          <option key={d} value={d}>
            {GIFT_DONOR_LABELS[d]}
          </option>
        ))}
      </select>
      <p className="text-caption text-gray-600 dark:text-gray-400">
        §47② 합산은 같은 사람(직계존속은 그 배우자 포함)의 증여만 대상입니다. §53 증여재산공제 관계도 이 값에서 자동 도출됩니다.
      </p>
    </div>
  );
}
