"use client";

/**
 * SimilarListedTargetPerShareFields — 평가대상 1주당 경상이익·1주당 순자산가액 (두 입력 방식 공용, §21 비교용)
 *
 * 직접 입력 방식은 표 앞에, 자동 선정 방식은 후보 목록 뒤(엔진 순서)에 둔다. 라벨·aria는 두 방식이 같다.
 */

import { FieldCard } from "@/components/calc/inputs/FieldCard";
import { CurrencyInput, parseAmount } from "@/components/calc/inputs/CurrencyInput";
import type { SimilarListedComparisonInput } from "@/lib/tax-engine/property-valuation/similar-listed-comparison";

export function SimilarListedTargetPerShareFields({
  value,
  onChange,
}: {
  value: SimilarListedComparisonInput;
  onChange: (next: SimilarListedComparisonInput) => void;
}) {
  return (
    <>
      <FieldCard
        label="평가대상 법인 — 1주당 경상이익"
        hint="직전·직전전 사업연도 경상이익 평균을 발행주식총수로 나눈 금액 (원) — 운영규정 §22①"
      >
        <CurrencyInput
          label="평가대상 1주당 경상이익"
          hideLabel
          hideUnit
          value={String(value.targetPerShareOrdinaryIncome || "")}
          onChange={(raw) => onChange({ ...value, targetPerShareOrdinaryIncome: parseAmount(raw) })}
        />
      </FieldCard>
      <FieldCard
        label="평가대상 법인 — 1주당 순자산가액"
        hint="직전 사업연도말 재무상태표 기준 (원) — 운영규정 §22⑤. 최소 평가액(80%)은 계산기가 계산한 1주당 순자산가치(영 §54②)로 따로 계산합니다."
      >
        <CurrencyInput
          label="평가대상 1주당 순자산가액"
          hideLabel
          hideUnit
          value={String(value.targetPerShareNetAsset || "")}
          onChange={(raw) => onChange({ ...value, targetPerShareNetAsset: parseAmount(raw) })}
        />
      </FieldCard>
    </>
  );
}
