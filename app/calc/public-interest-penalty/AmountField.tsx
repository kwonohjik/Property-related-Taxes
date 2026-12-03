"use client";

import { CurrencyInput } from "@/components/calc/inputs/CurrencyInput";

/** 금액 입력 한 줄 — 이 페이지 전용(빈칸 → silent 0 방지는 계산 버튼 조건이 맡는다). */
export function AmountField({
  label,
  hint,
  value,
  onChange,
  testId,
  allowNegative,
}: {
  label: string;
  hint?: string;
  value: string;
  onChange: (v: string) => void;
  testId: string;
  allowNegative?: boolean;
}) {
  return (
    <label className="block space-y-1">
      <span className="text-sm font-medium">{label}</span>
      {hint && <span className="block text-caption text-muted-foreground">{hint}</span>}
      <CurrencyInput label="" hideUnit value={value} onChange={onChange} data-testid={testId} allowNegative={allowNegative} />
    </label>
  );
}
