/**
 * §154⑧1호 통산 근거 줄 — 단건 「전체 계산 과정」의 그 단계를 자산별 결과(다건 「건별 상세」·함께 양도 자산 카드)에도 싣는다.
 * 금액이 없는 설명이라 금액 행을 쓰지 않는다.
 */
import { FormulaText } from "@/components/calc/results/shared/FormulaParts";
import { SELF_REBUILD_BASIS_LABEL } from "@/lib/tax-engine/one-house/self-rebuild-step";
import type { CalculationStep } from "@/lib/tax-engine/types/transfer.types";

export function SelfRebuildBasisNote({ steps, className }: { steps?: readonly CalculationStep[]; className?: string }) {
  const step = steps?.find((s) => s.label === SELF_REBUILD_BASIS_LABEL);
  if (!step) return null;
  return (
    <div className={className} data-testid="self-rebuild-basis">
      <p className="text-sm text-muted-foreground">{step.label}</p>
      <p className="text-xs text-muted-foreground mt-0.5 break-words"><FormulaText value={step.formula} /></p>
      <p className="text-micro text-muted-foreground mt-0.5">{step.legalBasis}</p>
    </div>
  );
}
