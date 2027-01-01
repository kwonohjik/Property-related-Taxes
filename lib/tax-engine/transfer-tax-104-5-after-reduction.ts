/**
 * 「소득세법」 §104⑤ 본문 감면 괄호 — 자산 **하나**를 파트(토지·건물 · 필지)로 나눠 계산할 때의 1호 · 2호 선택.
 *
 * > … 다음 각 호의 금액 중 큰 것(… 양도소득세 감면액이 있는 경우에는 해당 감면세액을 차감한 세액이 더 큰 경우의 산출세액을 말한다)
 *
 * 감면은 산출세액 뒤에 정해지므로 감면 전 기준으로 한 번 계산하고, 반대쪽 호로 다시 계산해 감면 후 세액이 더 크면 바꾼다. 다건 집계는
 * `choose104_5AfterReduction`이 같은 비교를 한다. 괄호는 2020.1.1. 양도분부터다(제16834호 부칙 제2조②) — 그 전은 감면 전에 큰 쪽이다.
 *
 * 감면 후 세액이 1호 · 2호에서 같으면 어느 쪽도 「더 큰 경우」가 아니다 — 총 납부세액(결정세액 + 지방소득세 + 농어촌특별세)이 작은 쪽의
 * 산출세액을 쓰고, 그것도 같으면 감면 전 큰 쪽이다(사용자 결정 2027-01-01 · 동률의 명문 · 해석례는 확인하지 못했다).
 */
import { isSec104_5ReductionParenthesisInForceForTaxYear } from "./data/sec104-5-reduction-parenthesis-era";
import { applyReductionStatutoryCap } from "./transfer-tax-reduction-cap";
import { localReducibleAmount, resolveLocalIncomeTax } from "./transfer-local-income-tax";
import { resolveTaxCreditRuralSurtax } from "./transfer-tax-rural-surtax";
import type { SplitPartRateContext, SplitPartRateResult } from "./transfer-tax-split-rate";
import type { resolveSplitAwareTax } from "./transfer-tax-split-rate";
import type { TransferTaxInput } from "./types/transfer.types";
import { TRANSFER } from "./legal-codes";

/** 감면 후 동률을 총 납부세액으로 갈라 감면 전 **작은** 쪽을 쓴 신고의 고지 */
export const TOTAL_BURDEN_TIE_NOTICE =
  `${TRANSFER.COMPARATIVE_TAXATION} — 감면세액을 차감한 세액이 1호와 2호에서 같아, 총 납부세액(지방소득세 · 농어촌특별세 포함)이 적은 쪽의 산출세액을 적용했습니다. ` +
  "이때 어느 쪽을 산출세액으로 하는지 정한 규정과 해석례를 확인하지 못했습니다 — 확인 필요.";

type Clause = SplitPartRateResult["chosen"];

/** 조특법 §133 5년 한도까지 반영한 감면세액 — 실제로 차감되는 금액이다. */
const cappedReduction = (input: Pick<TransferTaxInput, "transferDate" | "priorReductionUsage">, r: { reductionAmount: number; reductionTypeApplied?: string }): number =>
  applyReductionStatutoryCap({
    reductionAmount: r.reductionAmount, reductionTypeApplied: r.reductionTypeApplied, transferYear: input.transferDate.getUTCFullYear(), priorUsage: input.priorReductionUsage ?? [],
  }).cappedAmount;

function resolveTaxAfterReduction<T extends { calculatedTax: number; splitPartDetail?: SplitPartRateResult }, R extends { reductionAmount: number; reductionTypeApplied?: string }>(
  input: Pick<TransferTaxInput, "transferDate" | "priorReductionUsage" | "skipBasicDeduction">,
  /** 산출세액 — `clause`를 주면 그 호로 정한다(`SplitPartRateContext.clauseAfterReduction`). `byTotalBurden`은 산식 문구용이다. */
  resolveTax: (clause?: Clause, byTotalBurden?: boolean) => T,
  reduce: (tax: T) => R,
  /** 총 납부세액 — 감면 후 세액이 같을 때만 읽는다 */
  burdenOf: (tax: T, reductions: R) => number,
): { tax: T; reductions: R; byTotalBurden?: boolean } {
  const transferYear = input.transferDate.getUTCFullYear();
  const tax = resolveTax();
  const reductions = reduce(tax);
  if (reductions.reductionAmount <= 0 || !isSec104_5ReductionParenthesisInForceForTaxYear(transferYear)) return { tax, reductions };
  const netOf = (t: T, r: R) => t.calculatedTax - cappedReduction(input, r);
  // 1호가 이긴 토지·건물 자산은 파트를 남기지 않는다(`splitPartDetail` 없음).
  const otherClause = tax.splitPartDetail?.chosen === "per_asset" ? "aggregate" : "per_asset";
  const other = resolveTax(otherClause);
  const otherReductions = reduce(other);
  const gap = netOf(other, otherReductions) - netOf(tax, reductions);
  if (gap > 0) return { tax: other, reductions: otherReductions };
  // 집계의 자산 단위 호출(`skipBasicDeduction`)은 동률을 가르지 않는다 — 집계가 신고 전체로 다시 비교한다.
  if (gap < 0 || input.skipBasicDeduction || other.calculatedTax === tax.calculatedTax) return { tax, reductions };
  if (burdenOf(other, otherReductions) >= burdenOf(tax, reductions)) return { tax, reductions };
  // 감면 전 큰 쪽을 두고 작은 쪽을 고른 때에만 문구 · 고지를 바꾼다.
  return other.calculatedTax < tax.calculatedTax
    ? { tax: resolveTax(otherClause, true), reductions: otherReductions, byTotalBurden: true }
    : { tax: other, reductions: otherReductions };
}

/** 기본공제를 받을 순서 후보 */
export type BasicOrder = Pick<SplitPartRateContext, "basicPartOrder" | "reducedTiersDescending">;

/**
 * 먼저 채울 파트 하나 · 둘(순서 있음)의 후보 — 250만원이 걸치는 파트가 셋 이하면 모든 순서를 덮는다. 고른 파트를 다 쓴 뒤 남으면
 * 나머지는 파트 단독 세율 순이다. 순열 전체를 만들지 않는 것은 필지 파트가 10개를 넘을 수 있어서다.
 */
export function partOrdersOf(partCount: number): BasicOrder[] {
  if (partCount < 2) return [];
  const idx = Array.from({ length: partCount }, (_, i) => i);
  return [...idx.map((a) => [a]), ...idx.flatMap((a) => idx.filter((b) => b !== a).map((b) => [a, b]))].map((basicPartOrder) => ({ basicPartOrder }));
}

/**
 * 단건 자산의 순서 후보 — 첫 후보(파트 단독 세율이 높은 것부터)는 부담이 같을 때 남는다. 250만원은 고른 파트를 다 쓴 뒤 다음 파트로 넘어간다
 * (「소득세법」 §103② 「순서대로」 — 자산 중간에서 쪼개는 후보는 없다). 순서는 감면 순위(감면 외 먼저) 안에서만 바뀐다.
 */
export function basicOrdersOf(partCount: number, tiers: SplitPartRateContext["partReductionTiers"]): BasicOrder[] {
  return [
    {},
    ...partOrdersOf(partCount),
    ...(tiers && tiers.land > 0 && tiers.building > 0 ? [{ reducedTiersDescending: true }] : []),
  ];
}

/**
 * 기본공제 순서 후보마다 위 비교까지 끝내고 **총 부담**(결정세액 + 지방소득세 + 농어촌특별세)이 가장 작은 것을 쓴다 — 같은 날 양도한 자산 사이의
 * 순서는 납세자에게 유리한 것부터다(재일46014-1685). 부담이 같으면 앞 후보다.
 */
export function resolveFavorableTax<T extends ReturnType<typeof resolveSplitAwareTax>, R extends { reductionAmount: number; reductionTypeApplied?: string }>(
  input: Pick<TransferTaxInput, "transferDate" | "priorReductionUsage" | "isSelfCultivatedExpropriatedLand" | "skipBasicDeduction">,
  orders: readonly BasicOrder[],
  resolveTax: (choice: BasicOrder & Pick<SplitPartRateContext, "clauseAfterReduction" | "clauseByTotalBurden">) => T,
  reduce: (tax: T) => R,
  /** 감면세액(`reduce`) 밖에서 순서마다 달라지는 부담 — 소득금액 차감형 감면의 농어촌특별세 */
  otherBurdenOf: (order: BasicOrder, tax: T) => number = () => 0,
): { tax: T; reductions: R; order: BasicOrder; byTotalBurden?: boolean } {
  const burdenOf = ({ tax, reductions, order }: { tax: T; reductions: R; order: BasicOrder }) => {
    const { reductionTypeApplied } = reductions;
    const reductionAmount = cappedReduction(input, reductions);
    const determinedTax = Math.max(0, tax.calculatedTax - reductionAmount);
    const local = resolveLocalIncomeTax({ localBasisTax: tax.local.calculatedTax, determinedTax, reductionAmount, section114_2Penalties: [],
      localReducible: localReducibleAmount(input.transferDate, [{ type: reductionTypeApplied, amount: reductionAmount }], reductionAmount) }).localIncomeTax;
    const rural = reductionTypeApplied && reductionAmount > 0
      ? resolveTaxCreditRuralSurtax({ reductionTypeApplied, reductionAmount, isSelfCultivatedExpropriatedLand: input.isSelfCultivatedExpropriatedLand }).surtax
      : 0;
    return determinedTax + local + rural + otherBurdenOf(order, tax);
  };
  return orders
    .map((order) => ({
      ...resolveTaxAfterReduction(
        input,
        (clauseAfterReduction, clauseByTotalBurden) => resolveTax({ ...order, clauseAfterReduction, clauseByTotalBurden }),
        reduce,
        (tax, reductions) => burdenOf({ tax, reductions, order }),
      ),
      order,
    }))
    .reduce((best, c) => (burdenOf(c) < burdenOf(best) ? c : best));
}
