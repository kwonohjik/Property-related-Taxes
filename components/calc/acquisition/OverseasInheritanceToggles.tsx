"use client";

import { ToggleCard } from "@/components/calc/inputs/ToggleCard";
import { ACQUISITION } from "@/lib/tax-engine/legal-codes";
import type { FormState } from "./shared";

interface Props {
  form: FormState;
  set: <K extends keyof FormState>(key: K, value: FormState[K]) => void;
}

/** 상속 — 외국 주소 피상속인·상속인(신고기한·차량 말소등록 기한 9개월) */
export function OverseasInheritanceToggles({ form, set }: Props) {
  return (
    <div className="space-y-2" data-testid="overseas-inheritance">
      <ToggleCard
        tone="emerald"
        data-testid="overseas-decedent-toggle"
        title="외국에 주소를 둔 피상속인"
        description={`돌아가신 분의 주소가 외국이었으면 켜세요. 2026.7.1. 이후 상속부터 신고기한이 9개월입니다 (${ACQUISITION.FILING_DEADLINE} · 2026.12.31. 개정 부칙 §5).`}
        checked={form.hasOverseasDecedent}
        onCheckedChange={(v) => set("hasOverseasDecedent", v)}
      />
      <ToggleCard
        tone="emerald"
        data-testid="overseas-heir-toggle"
        title="외국에 주소를 둔 상속인이 있음"
        description={`상속인 중 주소가 외국인 사람이 있으면 켜세요. 신고기한이 6개월이 아니라 9개월입니다 (${ACQUISITION.FILING_DEADLINE}).`}
        checked={form.hasOverseasHeir}
        onCheckedChange={(v) => set("hasOverseasHeir", v)}
      />
    </div>
  );
}
