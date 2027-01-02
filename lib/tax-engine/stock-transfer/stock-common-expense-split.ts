/**
 * 단기·장기 혼합 대주주 종목의 공통 필요경비 「확인 필요」 판정 (결정 Q-25 · 설계서 stock-mixed-holding-expense.design.md §11)
 *
 * 양도가액 비율로 나누는 기준은 조문에 없다. 몫이 두 세율군이나 두 매도일 이상에 걸치고 주식에 산출세액이 있으면 싣는다
 * (매도일별 몫은 기본공제 배분을 바꾼다).
 * 세액을 다시 계산해 견주지 않는다 — 몇 가지 나눔의 세액이 같아도 그 사이의 나눔에서는 다를 수 있다.
 */

import type { StockTransferResult } from "./types/stock-transfer.types";

/** 행에 나눈 공통 필요경비 — 세율군·매도일이 하나뿐이면 나눈 것이 없다 */
export function commonExpenseSplitOf(result: StockTransferResult): StockTransferResult["commonExpenseSplit"] {
  const split = { short: 0, long: 0 };
  const parts = new Set<string>();
  for (const m of result.lotMatchingDetail?.matched ?? []) {
    if (!m.commonExpense) continue;
    split[m.isShortTerm ? "short" : "long"] += m.commonExpense;
    parts.add(`${m.isShortTerm}:${m.saleDate.getTime()}`);
  }
  if (parts.size < 2) return undefined;
  const settled = result.preDeemedLotsDetail?.clause1?.settlement !== undefined;
  return { ...split, ...(settled ? { basis: "shares_and_sale" as const } : {}) };
}

/** @param items 이월과세까지 확정된 한 신고의 종목 결과 전부 — 차손·기본공제가 종목 사이를 오가므로 세액은 함께 본다 */
export function withCommonExpenseSplit(items: readonly StockTransferResult[]): StockTransferResult[] {
  const taxed = items.some((r) => r.basicDeductionGroup === "stock" && !r.isExempt && r.calculatedTax > 0);
  return items.map((result) => {
    const commonExpenseSplit = taxed ? commonExpenseSplitOf(result) : undefined;
    return commonExpenseSplit ? { ...result, commonExpenseSplit } : result;
  });
}
