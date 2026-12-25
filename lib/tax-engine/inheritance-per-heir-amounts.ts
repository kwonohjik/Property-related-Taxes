/**
 * 상속인·수유자별 받은 재산 · 맡은 채무 · 비과세·불산입 · 추정상속재산.
 *
 * §24 1호·2호 자동 계산(deductions/section24-bequest.ts)과 §27 세대생략 할증(inheritance-generation-skip.ts)이 함께 쓴다.
 * 사람별 금액은 상속인별 배부표와 같은 함수로 나눈다.
 */
import { resolveAllocationsByHeir } from "./inheritance-allocation-deductions";
import { computeDebtByHeirWithFuneralCap } from "./inheritance-allocation-deductions";
import { computeExemptByHeir } from "./inheritance-allocation-deductions";
import { computePresumedByHeir } from "./inheritance-allocation-deductions";
import { computeLegalShares } from "./inheritance-legal-share";
import { allocationDebtItems } from "./inheritance-tax-estate-steps";
import type { runEstateValuationSteps } from "./inheritance-tax-estate-steps";
import type { InheritanceTaxInput } from "./types/inheritance-gift.types";

export type PerHeirSourceInput = Pick<
  InheritanceTaxInput,
  "heirs" | "estateItems" | "debtItems" | "exemptions" | "decedentType" | "presumedItems"
>;

export function aggregatePerHeirAmounts(
  input: PerHeirSourceInput,
  estate: ReturnType<typeof runEstateValuationSteps>,
) {
  const legal = computeLegalShares(input.heirs);
  const valuated = new Map(estate.valuationResults.map((v) => [v.estateItemId, v.valuatedAmount]));
  return {
    /** 받은 상속재산(평가액 — 아무것도 빼지 않은 금액) */
    received: resolveAllocationsByHeir(input.estateItems, (it) => valuated.get(it.id) ?? 0, legal),
    debts: computeDebtByHeirWithFuneralCap(
      allocationDebtItems(input, estate.collateralDebts),
      legal,
      estate.funeralDeduction,
      estate.legacyAggregateDebts,
    ),
    exempt: computeExemptByHeir(
      [...(input.exemptions ?? []), ...estate.legacyCulturalNonTaxable.exemptionItems],
      new Map((estate.exemptionDetail?.itemResults ?? []).map((r) => [r.ruleId, r.exemptAmount])),
      legal,
    ),
    presumed: computePresumedByHeir(
      input.presumedItems ?? [],
      new Map((estate.presumedDetail?.items ?? []).map((r) => [r.id, r.addedAmount])),
      legal,
    ),
  };
}
