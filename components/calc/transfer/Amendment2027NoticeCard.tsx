"use client";

/**
 * 「개정 미반영」 고지 카드 — 그 규정과 관련된 입력칸 곁에 둔다(양도일 칸의 한 줄 요약은 `collectStepWarnings`).
 * 문구·조건은 leaf(`amendment-2027-notice.ts`)와 `amendment2027FormNotices`가 정한다. 해당 항목이 없으면 그리지 않는다.
 */
import { useMemo } from "react";
import { ToneCard } from "@/components/calc/shared/ToneCard";
import { amendment2027FormNotices } from "@/lib/calc/amendment-2027-form-notices";
import type { TransferFormData } from "@/lib/stores/calc-wizard-store";
import type { Amendment2027NoticeId } from "@/lib/tax-engine/data/amendment-2027-notice";

export function Amendment2027NoticeCard({ form, ids }: { form: TransferFormData; ids: readonly Amendment2027NoticeId[] }) {
  const all = useMemo(() => amendment2027FormNotices(form), [form]);
  const notices = all.filter((n) => ids.includes(n.id));
  if (notices.length === 0) return null;
  return (
    <div className="space-y-3">
      {notices.map((n) => (
        <ToneCard key={n.id} tone="amber" title={n.label}>
          <p data-testid={`amendment-2027-${n.id}`} className="text-xs leading-relaxed text-amber-800 dark:text-amber-200">
            {n.text} ({n.legalBasis})
          </p>
        </ToneCard>
      ))}
    </div>
  );
}
