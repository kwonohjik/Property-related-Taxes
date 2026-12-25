/**
 * 「소득세법」 §104⑤ 본문 감면 괄호 — 자산 **하나**를 파트(토지·건물 · 필지)로 나눠 계산할 때의 1호 · 2호 선택.
 *
 * > … 다음 각 호의 금액 중 큰 것(… 양도소득세 감면액이 있는 경우에는 해당 감면세액을 차감한 세액이 더 큰 경우의 산출세액을 말한다)
 *
 * 감면은 산출세액 뒤에 정해지므로 감면 전 기준으로 한 번 계산하고, 반대쪽 호로 다시 계산해 감면 후 세액이 더 크면 바꾼다. 다건 집계는
 * `choose104_5AfterReduction`이 같은 비교를 한다. 괄호는 2020.1.1. 양도분부터다(제16834호 부칙 제2조②) — 그 전은 감면 전에 큰 쪽이다.
 */
import { isSec104_5ReductionParenthesisInForceForTaxYear } from "./data/sec104-5-reduction-parenthesis-era";
import { applyReductionStatutoryCap } from "./transfer-tax-reduction-cap";
import type { SplitPartRateResult } from "./transfer-tax-split-rate";
import type { TransferTaxInput } from "./types/transfer.types";

type Clause = SplitPartRateResult["chosen"];

export function resolveTaxAfterReduction<T extends { calculatedTax: number; splitPartDetail?: SplitPartRateResult }, R extends { reductionAmount: number; reductionTypeApplied?: string }>(
  input: Pick<TransferTaxInput, "transferDate" | "priorReductionUsage">,
  /** 산출세액 — `clause`를 주면 그 호로 정한다(`SplitPartRateContext.clauseAfterReduction`) */
  resolveTax: (clause?: Clause) => T,
  reduce: (tax: T) => R,
): { tax: T; reductions: R } {
  const transferYear = input.transferDate.getUTCFullYear();
  const tax = resolveTax();
  const reductions = reduce(tax);
  if (reductions.reductionAmount <= 0 || !isSec104_5ReductionParenthesisInForceForTaxYear(transferYear)) return { tax, reductions };
  // 조특법 §133 5년 한도까지 반영한 감면세액으로 비교한다 — 실제로 차감되는 금액이다.
  const netOf = (t: T, r: R) =>
    t.calculatedTax - applyReductionStatutoryCap({ reductionAmount: r.reductionAmount, reductionTypeApplied: r.reductionTypeApplied, transferYear, priorUsage: input.priorReductionUsage ?? [] }).cappedAmount;
  // 1호가 이긴 토지·건물 자산은 파트를 남기지 않는다(`splitPartDetail` 없음).
  const other = resolveTax(tax.splitPartDetail?.chosen === "per_asset" ? "aggregate" : "per_asset");
  const otherReductions = reduce(other);
  return netOf(other, otherReductions) > netOf(tax, reductions) ? { tax: other, reductions: otherReductions } : { tax, reductions };
}
