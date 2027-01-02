/**
 * 공통 필요경비를 나눈 기준의 「확인 필요」 판정 (설계서 stock-mixed-holding-expense.design.md §11 · §12.5)
 *
 * 양도가액 비율로 나누는 기준은 조문에 없다.
 * - 단기·장기 혼합 대주주 종목(결정 Q-25): 몫이 두 세율군이나 두 매도일 이상에 걸치고 주식에 산출세액이 있으면 싣는다.
 * - 한 세율만 적용되는 종목(결정 Q-26): 몫은 기본공제를 매도일에 나누는 데만 쓰인다. 공제가 옮겨 가면 세액이 달라지는 종목과 공제를 다툴 때만 싣는다.
 *
 * 세액을 다시 계산해 견주지 않는다 — 몇 가지 나눔의 세액이 같아도 그 사이의 나눔에서는 다를 수 있다.
 */

import { saleDateGain } from "./lot-deduction-units";
import { isForeignStockItem, type AggregateStockItemInput } from "./foreign-stock-aggregate-adapter";
import type { DeductionUnit } from "./stock-transfer-aggregate-deduction";
import type { CarryoverComparisonFigures, StockTransferResult } from "./types/stock-transfer.types";

type Split = NonNullable<StockTransferResult["commonExpenseSplit"]>;
type Group = StockTransferResult["basicDeductionGroup"];

const basisOf = (result: StockTransferResult): Pick<Split, "basis"> =>
  result.preDeemedLotsDetail?.clause1?.settlement !== undefined ? { basis: "shares_and_sale" } : {};

/** 행에 나눈 공통 필요경비 — 세율군·매도일이 하나뿐이면 나눈 것이 없다 */
export function commonExpenseSplitOf(result: StockTransferResult): StockTransferResult["commonExpenseSplit"] {
  const split = { short: 0, long: 0 };
  const parts = new Set<string>();
  for (const m of result.lotMatchingDetail?.matched ?? []) {
    if (!m.commonExpense) continue;
    split[m.isShortTerm ? "short" : "long"] += m.commonExpense;
    parts.add(`${m.isShortTerm}:${m.saleDate.getTime()}`);
  }
  return parts.size < 2 ? undefined : { ...split, ...basisOf(result) };
}

/** 산출세액이 있는 기본공제 그룹 — 대주주로서 낸 세액(영 §168②)을 빼기 전으로 본다. 종목마다 다 빼도 비교과세로 신고 세액이 남을 수 있다 */
const taxedGroups = (items: readonly StockTransferResult[]): Set<Group> =>
  new Set(
    items
      .filter((r) => !r.isExempt && r.calculatedTax + (r.clause168_2Credit?.deducted ?? 0) > 0)
      .map((r) => r.basicDeductionGroup),
  );

/** @param items 이월과세까지 확정된 한 신고의 종목 결과 전부 — 차손·기본공제가 종목 사이를 오가므로 세액은 함께 본다 */
export function withCommonExpenseSplit(items: readonly StockTransferResult[]): StockTransferResult[] {
  const taxed = taxedGroups(items).has("stock");
  return items.map((result) => {
    const commonExpenseSplit = taxed ? commonExpenseSplitOf(result) : undefined;
    return commonExpenseSplit ? { ...result, commonExpenseSplit } : result;
  });
}

/** 한 세율 종목이 매도일에 나눈 공통 필요경비 — 매도일이 하나뿐이면 나눈 것이 없다 */
function saleDateSplitOf(result: StockTransferResult): Split | undefined {
  const split = { short: 0, long: 0 };
  const byDate = new Map<number, number>();
  for (const m of result.lotMatchingDetail?.matched ?? []) {
    const common = m.saleDateExpense?.common;
    if (!common) continue;
    split[m.isShortTerm ? "short" : "long"] += common;
    byDate.set(m.saleDate.getTime(), (byDate.get(m.saleDate.getTime()) ?? 0) + common);
  }
  if (byDate.size < 2) return undefined;
  const saleDates = [...byDate]
    .sort((a, b) => a[0] - b[0])
    .map(([date, amount]) => ({ date: new Date(date).toISOString().slice(0, 10), amount }));
  return { ...split, ...basisOf(result), saleDates };
}

/**
 * 한 세율 종목에 「확인 필요」를 싣는다 — 나누는 기준에 따라 기본공제가 다른 종목으로 옮겨 가 세액이 달라질 수 있을 때만.
 *
 * @param inputs `items`와 같은 순서의 입력
 * @param units  통산 뒤 기본공제 단위
 * @param limits 그룹별 기본공제 한도(기소진액을 뺀 금액)
 */
export function withSaleDateSplit(
  inputs: readonly AggregateStockItemInput[],
  items: readonly StockTransferResult[],
  units: readonly DeductionUnit[],
  limits: Record<Group, number>,
): StockTransferResult[] {
  const taxed = taxedGroups(items);
  /** 외국납부세액공제를 쓰면 국내·국외 세율이 같아도 공제한도가 움직인다 */
  const usesForeignCredit = items.some(
    (r) => r.foreignDetail?.foreignTaxCreditLimit !== undefined && (r.foreignDetail.foreignTaxPaidKrw ?? 0) > 0,
  );
  /** 대주주로서 낸 세액(영 §168②)은 그 종목의 산출세액까지만 빼므로, 공제가 옮겨 가면 세율이 같아도 차감액이 움직인다 */
  const hasPriorTax = (i: number) => {
    const input = inputs[i];
    return items[i].appliedSection94 === "①4다" && !isForeignStockItem(input) && (input.priorMajorShareholderTax ?? 0) > 0;
  };
  /** 두 종목 사이에서 공제가 옮겨 가도 전체 세액이 같은가 */
  const sameTax = (i: number, j: number) => {
    const y = items[j];
    return (
      items[i].lossOffsetRateKey === y.lossOffsetRateKey &&
      !(y.lotHoldingSplitsRate && y.lotHoldingMix === "mixed") &&
      !(usesForeignCredit && y.foreignDetail) &&
      !hasPriorTax(i) &&
      !hasPriorTax(j)
    );
  };

  return items.map((result, item) => {
    const split = taxed.has(result.basicDeductionGroup) ? saleDateSplitOf(result) : undefined;
    if (!split) return result;
    const group = units.filter((u) => u.group === result.basicDeductionGroup);
    const own = group.filter((u) => u.item === item);
    // 비과세이거나 통산 뒤 소득이 0이면 기본공제를 받지 않는다
    if (own.length === 0) return result;
    const matched = result.lotMatchingDetail!.matched;
    const dates = matched.map((m) => m.saleDate.getTime());
    const [first, last] = [Math.min(...dates), Math.max(...dates)];
    const rivals = group.filter((u) => u.item !== item && u.date >= first && u.date <= last && !sameTax(item, u.item));
    if (rivals.length === 0) return result;
    const sum = (list: readonly DeductionUnit[]) => list.reduce((s, u) => s + u.income, 0);
    const left = limits[result.basicDeductionGroup] - sum(group.filter((u) => u.date < first));
    if (left <= 0) return result;

    const gains = new Map<number, number>();
    for (const m of matched) {
      const date = m.saleDate.getTime();
      gains.set(date, (gains.get(date) ?? 0) + saleDateGain(m) + (m.saleDateExpense?.common ?? 0));
    }
    const common = split.short + split.long;
    // 소득이 놓일 수 있는 매도일이 하루뿐이면 기준이 바꿀 것이 없다.
    // 기신고분을 합산해 이번 회차의 순차익이 0 이하이면 마지막 매도일에도 놓일 수 있다
    const holders = new Set([...gains].filter(([, g]) => g > 0).map(([date]) => date));
    if ([...gains.values()].reduce((s, g) => s + g, 0) <= common) holders.add(last);
    if (holders.size < 2) return result;

    // 공제를 다투는 종목의 첫 매도 전까지 이 종목이 갖는 소득의 최솟값 — 그것만으로 한도를 다 쓰면 기준이 공제를 옮기지 못한다
    const rivalDate = Math.min(...rivals.map((u) => u.date));
    let before = 0;
    let rest = 0;
    for (const [date, gain] of gains) {
      if (gain <= 0) continue;
      if (date < rivalDate || date === first) before += gain;
      else rest += gain;
    }
    const low = Math.max(0, before - common);
    if (low > 0 && sum(own) * (low / (low + rest)) >= left) return result;
    return { ...result, commonExpenseSplit: split };
  });
}

/** 이 신고의 세액을 구할 때 매도일에 나눈 공통 필요경비가 영향을 줄 수 있었는가 — 그 기준 */
export function saleDateBasisOf(items: readonly StockTransferResult[]): CarryoverComparisonFigures["commonExpenseBasis"] {
  const split = items.find((r) => r.commonExpenseSplit?.saleDates)?.commonExpenseSplit;
  return split && (split.basis ?? "sale");
}
