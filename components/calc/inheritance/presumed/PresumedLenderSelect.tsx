"use client";

/** 채무의 채권자 구분 — 별지 제9호서식 부표 4의 부담채무Ⅰ·Ⅱ를 나누는 데만 쓴다(세액 영향 없음 · 선택 입력) */
import type { PresumedLender } from "@/lib/tax-engine/types/inheritance-gift.types";

export function PresumedLenderSelect({
  value,
  label,
  onChange,
  testId,
}: {
  value: PresumedLender | undefined;
  label: string;
  onChange: (v: PresumedLender | undefined) => void;
  testId: string;
}) {
  return (
    <select
      value={value ?? ""}
      onChange={(e) => onChange(e.target.value === "" ? undefined : (e.target.value as PresumedLender))}
      aria-label={label}
      data-testid={testId}
      className="w-full rounded-md border border-input bg-background px-2 py-2 text-sm"
    >
      <option value="">채권자 구분 선택</option>
      <option value="institution">국가·지자체·금융기관</option>
      <option value="other">그 밖의 채권자</option>
    </select>
  );
}
