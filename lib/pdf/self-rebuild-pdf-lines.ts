/**
 * §154⑧1호 통산 근거 줄 — 결과 PDF 「계산 상세 주석」(함께 양도·다건).
 *
 * 단건 PDF는 「계산 단계」 표(`result.steps`)에 이 단계가 실린다. 함께 양도·다건 PDF는 자산별 단계를 싣지 않으므로
 * 화면 자산 카드(`SelfRebuildBasisNote`)와 같은 단계를 한 줄로 옮긴다.
 */
import { SELF_REBUILD_BASIS_LABEL } from "@/lib/tax-engine/one-house/self-rebuild-step";
import type { CalculationStep } from "@/lib/tax-engine/types/transfer.types";

export function selfRebuildPdfLines(steps: readonly CalculationStep[] | undefined): string[] {
  const step = steps?.find((s) => s.label === SELF_REBUILD_BASIS_LABEL);
  return step ? [`${step.label}: ${step.formula} (${step.legalBasis})`] : [];
}
