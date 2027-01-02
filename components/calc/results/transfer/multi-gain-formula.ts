/**
 * 연간 합산 건별 상세의 「양도차익」 행 산식 — 여러 부분을 더한 자산은 엔진 단계가 부분마다 하나라 첫 부분의 산식이 잡힌다
 * (다필지 첫 필지 · 재개발 인가 전 분). 금액은 합계이므로 합산임을 적고, 부분별 금액은 아래 상세 카드가 보인다.
 */
import type { PerPropertyBreakdown } from "@/lib/tax-engine/transfer-tax-aggregate";
import { redevBranchGrossGain, redevBranchTotals } from "./redev-acquisition-inverse";

/** 재개발·재건축 고가주택 안분 단계(`1세대1주택 12억 초과 과세대상 양도차익 안분` 등) — 「양도차익」 행이 아니라 「과세대상 양도차익」 행의 근거다. */
const REDEV_PRORATION_LABEL = /초과 과세대상 양도차익 안분$/;

/** 「양도차익」 행의 엔진 단계 — 재개발 안분 단계는 라벨에 「양도차익」이 들어 있어 먼저 잡히므로 뺀다. */
export const multiGainStep = (steps: PerPropertyBreakdown["steps"]) => steps.find((s) => s.label.includes("양도차익") && !REDEV_PRORATION_LABEL.test(s.label));

/** 「과세대상 양도차익」 행의 엔진 단계 — 재개발은 안분이 분기마다 따로일 수 있어(청산금 수령분) 금액이 행과 같은 단계만 쓴다. */
export const multiProrationStep = (steps: PerPropertyBreakdown["steps"], taxableGain: number) =>
  steps.find((s) => /과세 양도차익 \(\d+억 초과분\)/.test(s.label)) ?? steps.find((s) => REDEV_PRORATION_LABEL.test(s.label) && s.amount === taxableGain);

export function multiGainFormula(breakdown: Pick<PerPropertyBreakdown, "parcelDetails" | "redevelopmentDetail">, stepFormula: string | undefined): string | undefined {
  if (breakdown.parcelDetails?.length) return "필지별 합산";
  const redev = breakdown.redevelopmentDetail;
  if (redev && !redev.successorMemberApplied && redevBranchGrossGain(redev.preApproval) !== redevBranchTotals(redev).gain) return "인가 전 · 인가 후 · 청산금 분 합산 (소득세법 시행령 §166)";
  return stepFormula;
}
