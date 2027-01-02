/**
 * lot 매칭의 양도가액 — 합계·교환으로 입력한 총액이 정본이다(소득세법 §96① · 결정 Q-10·Q-11).
 *
 * 총액을 1주당으로 역산해 곱하면 ±(주식수 − 1)원이 어긋난다. 그래서 총액을 매도 건에 그대로 싣고,
 * 매칭 행의 양도가액을 `floor(총액 × 누적 주식수 ÷ 매도 주식수) − 앞 행까지의 합`으로 나눈다 —
 * 행 합계가 총액과 정확히 같고 끝수는 마지막 행에 들어간다. 1주당 입력은 종전 곱셈 그대로다.
 */

import { TaxCalculationError, TaxErrorCode } from "../tax-errors";
import type { StockTransferInput, TransferLot } from "./types/stock-transfer.types";

/** 총액이 정본인 매도 건의 총액 — 일자별 다건(매도 1건)의 합계·교환 입력만. 분할·1주당 입력은 undefined */
export function lotsOnlySaleTotal(input: StockTransferInput): number | undefined {
  if (input.acquisitionActualInputMode !== "lots" || input.transferLots?.length !== 1) return undefined;
  if (input.transferPriceMode === "exchange") {
    return (input.exchangePropertyValue ?? 0) + (input.exchangeDebtRelief ?? 0) + (input.exchangeCash ?? 0);
  }
  return input.transferActualInputMode === "total" ? input.transferTotalPrice : undefined;
}

/** 매도 건에 총액을 싣는다 — `prepareSplitLots`가 매칭 직전에 한 번 부른다 */
export function withSaleTotal(input: StockTransferInput): TransferLot[] {
  const total = lotsOnlySaleTotal(input);
  return total === undefined ? input.transferLots! : input.transferLots!.map((t) => ({ ...t, saleTotalPrice: total }));
}

/** 매도 건의 1주당 양도가액 — 총액 입력이면 `floor(총액 ÷ 주식수)` 표시용이다 */
export function salePerShare(trn: TransferLot): number {
  if (trn.saleTotalPrice !== undefined) return Math.floor(trn.saleTotalPrice / trn.shareCount);
  if (trn.perShareTransferPrice === undefined) {
    throw new TaxCalculationError(TaxErrorCode.INVALID_INPUT, "매도 건의 양도가액(1주당 단가 또는 합계)이 없습니다.");
  }
  return trn.perShareTransferPrice;
}

/** 매도 건 양도가액 × 배율(num ÷ den) — 1주당 환산·안분의 분자. 총액이면 총액 ÷ 매도 주식수를 한 번에 절사한다 */
export function scaledSalePerShare(trn: TransferLot, num: number, den: number): number {
  return trn.saleTotalPrice !== undefined
    ? Number((BigInt(trn.saleTotalPrice) * BigInt(num)) / (BigInt(den) * BigInt(trn.shareCount)))
    : Number((BigInt(salePerShare(trn)) * BigInt(num)) / BigInt(den));
}

export interface SubLotSale {
  amount: number;
  /** 매칭 행에 싣는 필드 — `saleAmount`는 총액 입력일 때만 */
  echo: { perShareSalePrice: number; saleAmount?: number };
}

/** 매도 건별 누적 주식수를 들고 매칭 행의 양도가액을 나눈다 — 매칭 3종이 행을 만드는 순서대로 부른다 */
export function createSaleLedger(): (trn: TransferLot, shares: number) => SubLotSale {
  const soldBy = new Map<TransferLot, number>();
  return (trn, shares) => {
    const perShareSalePrice = salePerShare(trn);
    if (trn.saleTotalPrice === undefined) return { amount: perShareSalePrice * shares, echo: { perShareSalePrice } };
    const before = soldBy.get(trn) ?? 0;
    soldBy.set(trn, before + shares);
    const upTo = (n: number) => Number((BigInt(trn.saleTotalPrice!) * BigInt(n)) / BigInt(trn.shareCount));
    const amount = upTo(before + shares) - upTo(before);
    return { amount, echo: { perShareSalePrice, saleAmount: amount } };
  };
}
