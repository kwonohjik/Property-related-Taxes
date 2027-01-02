/**
 * §97의2②3호 비교 단위 — 단건·국외는 종목 1개, 매수 건이 있는 종목은 이월과세 매수 건 1개 (결정 Q-9)
 *
 * §97의2①은 「해당 자산」을 단위로 쓰는데, 종전에는 한 종목의 매수 건들이 한꺼번에 켜지고 꺼져
 * 같은 증여를 두 종목으로 나눠 넣은 결과와 세액이 달랐다(ST-28).
 */

import { isWithinCarryoverPeriod } from "../data/carryover-scope-era";
import { allocateLots } from "./lot-allocation";
import { createLotCapitalCursor } from "./lot-capital-adjustments";
import { isForeignStockItem, type AggregateStockItemInput } from "./foreign-stock-aggregate-adapter";
import { isForeignCarryoverEligible } from "./foreign-stock-carryover";
import { dropItemCarryoverForLots, isLotCarryoverGated, isCarryoverAssetExcluded, isStockCarryoverEligible } from "./stock-carryover";
import { commonExpenseSplitOf } from "./stock-common-expense-split";
import { isSplitMode } from "./stock-transfer-helpers";
import type { ForeignStockResult } from "./types/foreign-stock.types";
import type { CarryoverComparisonFigures, CarryoverGiftTaxCap, MatchedSubLot, StockTransferInput, StockTransferResult } from "./types/stock-transfer.types";

export interface CarryoverUnit {
  /** 종목 번호(0부터) */
  item: number;
  /** 매수 건 번호(0부터) — 단건·국외 종목에는 없다 */
  lot?: number;
}

/** 비교 단위 상한 — 2ⁿ 조합을 모두 계산한다. ⑧·⑫가 같은 수를 세어 먼저 막는다 */
export const MAX_CARRYOVER_UNITS = 10;

export const carryoverUnitLimitMessage = (count: number): string =>
  `이월과세를 비교할 증여 건이 ${count}건입니다. ${MAX_CARRYOVER_UNITS}건까지만 계산할 수 있습니다.`;

/** 매수 건 번호 → 그 건에서 판 매도일들 — 배정은 매칭 엔진이 정한다(주식수·날짜만 넘긴다) */
function saleDatesByLot(input: StockTransferInput): Map<number, Date[]> {
  const { matched } = allocateLots(
    input.acquisitionLots!.map((l, carryoverLotIndex) => ({
      id: l.id,
      acquisitionDate: l.acquisitionDate,
      shareCount: l.shareCount,
      perShareAcquisitionPrice: 0,
      acquisitionCause: "purchase",
      carryoverLotIndex,
    })),
    input.transferLots!.map((t) => ({ id: t.id, transferDate: t.transferDate, shareCount: t.shareCount, perShareTransferPrice: 0 })),
    input.costAllocationMethod!,
    false,
    false,
    input.specificMatchings,
    undefined,
    input.capitalAdjustments?.length ? createLotCapitalCursor(input.capitalAdjustments) : undefined,
  );
  const dates = new Map<number, Date[]>();
  for (const m of matched) dates.set(m.carryoverLotIndex!, [...(dates.get(m.carryoverLotIndex!) ?? []), m.saleDate]);
  return dates;
}

/**
 * 이 종목의 비교 대상 매수 건 번호.
 *
 * 선입선출·개별법은 증여일부터 1년 이내에 **판 주식이 있는** 건만 센다. 이동평균은 팔지 않은 건의 금액도 평균단가에
 * 들어가므로 가장 이른 매도일로 1년 요건을 본다.
 */
function carryoverLotIndexes(input: StockTransferInput): number[] {
  if (isCarryoverAssetExcluded(input)) return [];
  const gated = input.acquisitionLots!.flatMap((l, i) => (isLotCarryoverGated(l, input.transferDate) ? [i] : []));
  if (gated.length === 0) return [];
  const within = (lot: number, saleDate: Date) =>
    isWithinCarryoverPeriod(input.acquisitionLots![lot].acquisitionDate, saleDate, "stock");
  if (input.costAllocationMethod !== "moving_avg") {
    const sold = saleDatesByLot(input);
    return gated.filter((i) => sold.get(i)?.some((d) => within(i, d)));
  }
  const earliestSale = input.transferLots!.reduce(
    (min, t) => (t.transferDate < min ? t.transferDate : min),
    input.transferLots![0].transferDate,
  );
  return gated.filter((i) => within(i, earliestSale));
}

/** 이번에 팔았지만 비교 단위가 아닌 이월과세 매수 건 번호 — §97의2① 요건 미충족 */
export function unmetCarryoverLots(input: StockTransferInput, units: ReadonlySet<number | undefined>): number[] {
  if (!input.acquisitionLots!.some((l) => l.acquisitionCause === "carryover_gift")) return [];
  const sold = saleDatesByLot(input);
  return input.acquisitionLots!.flatMap((l, i) => (l.acquisitionCause === "carryover_gift" && !units.has(i) && sold.has(i) ? [i] : []));
}

export function listCarryoverUnits(inputs: readonly AggregateStockItemInput[]): CarryoverUnit[] {
  return inputs.flatMap((raw, item): CarryoverUnit[] => {
    if (isForeignStockItem(raw)) return isForeignCarryoverEligible(raw) ? [{ item }] : [];
    const input = dropItemCarryoverForLots(raw);
    if (isSplitMode(input)) return carryoverLotIndexes(input).map((lot) => ({ item, lot }));
    return isStockCarryoverEligible(input) ? [{ item }] : [];
  });
}

export const countCarryoverUnits = (inputs: readonly AggregateStockItemInput[]): number => listCarryoverUnits(inputs).length;

/** 비교표가 읽는 종목 계산 한 번의 값 */
export interface CarryoverItemFigures {
  transferIncome: number;
  donorCapex: number;
  giftTax: number;
  rates: number[];
  commonExpenseBasis?: CarryoverComparisonFigures["commonExpenseBasis"];
  /** 매수 건 하나에 매칭된 행 — 이월과세 비교 단위인 매수 건만 찾는다 */
  ofLot: (lot: number) => { soldShares: number; rates: number[]; adjusted?: AdjustedLotBasis; giftTaxCap?: CarryoverGiftTaxCap };
}

/** 자본조정 뒤 기준의 매수 건 — 조정 전에 판 주식은 판 주식수 그대로 더한다 */
export interface AdjustedLotBasis {
  shareCount: number;
  perShare: number;
  donorPerShare?: number;
}

function adjustedLotBasis(r: StockTransferResult, lot: number): AdjustedLotBasis | undefined {
  const last = r.lotCapitalAdjustmentsDetail?.filter((d) => d.carryoverLotIndex === lot && d.eventDate !== undefined).at(-1);
  if (!last) return undefined;
  const soldBefore = r.lotMatchingDetail!.matched
    .filter((m) => m.carryoverLotIndex === lot && m.saleDate.toISOString().slice(0, 10) < last.eventDate!)
    .reduce((s, m) => s + m.saleShares, 0);
  return { shareCount: soldBefore + last.afterShares, perShare: last.adjustedPerShareCost, donorPerShare: last.adjustedDonorPerShareCost };
}

const uniqueRates = (rates: number[]) => [...new Set(rates.filter((r) => r > 0))];

export function stockCarryoverFigures(r: StockTransferResult): CarryoverItemFigures {
  const split = commonExpenseSplitOf(r);
  return {
    transferIncome: r.transferIncome,
    donorCapex: r.carryoverDetail?.donorCapexIncluded ?? 0,
    giftTax: r.carryoverDetail?.giftTaxIncluded ?? 0,
    rates: uniqueRates([r.appliedRate]),
    commonExpenseBasis: split && (split.basis ?? "sale"),
    ofLot: (lot) => {
      const rows = (r.lotMatchingDetail?.matched ?? []).filter((m) => m.carryoverLotIndex === lot);
      const mixed = r.mixedRateDetail;
      const rowRate = (m: MatchedSubLot) => (mixed ? (m.isShortTerm ? mixed.short : mixed.long).rate : m.appliedRate);
      return {
        soldShares: rows.reduce((s, m) => s + m.saleShares, 0),
        adjusted: adjustedLotBasis(r, lot),
        giftTaxCap: r.carryoverDetail?.giftTaxCaps?.find((c) => c.lotIndex === lot),
        // 종목 세율이 하나면 그 세율, 단기·장기 혼합(종목 세율 0)이면 그 행이 속한 세율구분의 세율이다
        rates: uniqueRates(r.appliedRate > 0 && rows.length > 0 ? [r.appliedRate] : rows.map(rowRate)),
      };
    },
  };
}

export function foreignCarryoverFigures(r: ForeignStockResult): CarryoverItemFigures {
  return {
    transferIncome: r.transferGain,
    donorCapex: r.carryoverDonorCapexKrw ?? 0,
    giftTax: r.carryoverGiftTaxIncluded ?? 0,
    rates: uniqueRates([r.appliedRate]),
    ofLot: () => ({ soldShares: 0, rates: [] }),
  };
}
