"use client";

/**
 * SR1225-120(사용자 결정 Q-47) — 2026년 소급분 신고 시기 「아니오」 × 2027.1.1. 이후 기한 안 신고일의 **확인 필요** 한 줄.
 * 세액은 답을 따르고 ⑧은 막지 않는다. 입력(폼)에서 읽기만 한다 — `RegulatedAreaAssumptionLine`과 같은 자리 · 같은 이유.
 */
import { ToneCard } from "@/components/calc/shared/ToneCard";
import { FILED_FROM_2027_ANSWER_TITLE, filedFrom2027NoAnswerNotice } from "@/lib/calc/surcharge-relief-scope";
import type { TransferFormData } from "@/lib/stores/calc-wizard-form.types";

export function FiledFrom2027AnswerLine({ form, label }: { form: TransferFormData | null | undefined; label?: string }) {
  const text = form ? filedFrom2027NoAnswerNotice(form) : undefined;
  if (!text) return null;
  return (
    <div data-testid="filed-from-2027-answer-line">
      <ToneCard tone="amber" title={label ? `${FILED_FROM_2027_ANSWER_TITLE} · ${label}` : FILED_FROM_2027_ANSWER_TITLE}>
        <p className="text-sm leading-relaxed text-amber-800 dark:text-amber-200">{text}</p>
      </ToneCard>
    </div>
  );
}
