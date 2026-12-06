"use client";

/**
 * 장애인공제(상증법 §20①4호) 기대여명 직접 입력 — 상속인(HeirEditor)·동거가족(CohabitantDependentSection) 공용.
 * 상속개시일에 쓸 생명표가 없으면(2016.12.2. 전·다음 표 미수록) 필수(⑧·⑫ 차단), 그 밖은 선택.
 * 안내 문구(어느 해 생명표인지·직접 입력 사유)는 lib/calc/life-table-hint 단일 소스.
 */
import { DecimalInput, parseDecimal } from "@/components/calc/inputs/DecimalInput";
import { FieldCard } from "@/components/calc/inputs/FieldCard";
import { lifeTableHint } from "@/lib/calc/life-table-hint";

interface Props {
  value: number | undefined;
  onChange: (v: number | undefined) => void;
  deathDate?: string;
  testId: string;
}

export function DisabledLifeExpectancyField({ value, onChange, deathDate, testId }: Props) {
  return (
    <FieldCard label="기대여명 직접 입력 (년, 생명표 값 소수 그대로)" unit="년" hint={lifeTableHint(deathDate)}>
      <div data-testid={testId}>
        <DecimalInput
          value={value != null ? String(value) : ""}
          onChange={(v) => {
            const n = parseDecimal(v);
            onChange(v.trim() === "" || Number.isNaN(n) ? undefined : n);
          }}
        />
      </div>
    </FieldCard>
  );
}
