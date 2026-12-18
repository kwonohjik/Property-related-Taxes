/**
 * 상속세 결과 화면 「주의 사항」 — 엔진 경고 중 다른 카드에 이미 나오지 않는 것.
 * 무엇을 빼는지는 `lib/calc/inheritance-result-warnings.ts`(빼는 것만 나열 — 새 경고는 기본으로 여기 나온다).
 */
import { ToneCard } from "@/components/calc/shared/ToneCard";
import { inheritanceResidualWarnings } from "@/lib/calc/inheritance-result-warnings";
import type { InheritanceTaxResult } from "@/lib/tax-engine/types/inheritance-gift.types";

export function InheritanceWarningsCard({ result }: { result: InheritanceTaxResult }) {
  const warnings = inheritanceResidualWarnings(result);
  if (warnings.length === 0) return null;
  return (
    <ToneCard tone="amber" title="주의 사항">
      <ul className="space-y-1.5" data-testid="inheritance-warnings">
        {warnings.map((w) => (
          <li key={w} className="text-xs text-amber-700 dark:text-amber-300">
            {w}
          </li>
        ))}
      </ul>
    </ToneCard>
  );
}
