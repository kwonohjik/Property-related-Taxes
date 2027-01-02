/**
 * 날짜별 보유 수량 — 매도가 «그 시점에 남아 있는 주식»을 넘는지 (ST-46)
 *
 * 무상증자분까지 파는 입력은 매수 수량 합계보다 매도 수량이 많은 것이 정상이다. 수량 환산은 매칭 엔진이
 * 쓰는 자본조정 커서(`createLotCapitalCursor`)를 그대로 써서 매수 건별 절사까지 일치시킨다.
 *
 * Layer 2 (Pure Engine): DB 직접 호출 없음.
 */

import { createLotCapitalCursor, type CapitalCursorLot } from "./lot-capital-adjustments";
import type { StockTransferInput } from "./types/stock-transfer.types";

export interface HeldShareLot {
  id?: string;
  acquisitionDate: Date;
  shareCount: number;
}

export interface HeldShareSale {
  transferDate: Date;
  shareCount: number;
  /** 개별법 배정 — 있으면 매수 건별로, 없으면 선입선출(그 매도일까지 취득한 건)로 소진한다 */
  allocations?: { acquisitionLotId: string; shareCount: number }[];
}

export interface HeldShareCheck {
  /** 선입선출 — 그 시점 보유를 넘는 매도 (`saleIndex`는 입력 순서) */
  shortfalls: { saleIndex: number; heldShares: number }[];
  /** 개별법 — 매수 건의 그 시점 잔여를 넘는 배정 */
  overAllocations: { acquisitionLotId: string; saleIndex: number; heldShares: number; allocated: number }[];
}

/** 일자별 다건(매도 1건)의 오류 문구 — ⑧·⑫ 공용 */
export const lotsOnlyShortfallMessage = (shareCount: number, heldShares: number): string =>
  `양도 주식수(${shareCount})가 자본조정을 반영한 보유 수량(${heldShares})을 초과합니다`;
export const lotsOnlyOverAllocationMessage = (lotIndex: number, over: { allocated: number; heldShares: number }): string =>
  `개별법: 매수 lot #${lotIndex + 1}에 배정한 수량(${over.allocated})이 자본조정을 반영한 보유 수량(${over.heldShares})을 초과합니다`;

export function checkHeldShares(
  lots: HeldShareLot[],
  adjustments: NonNullable<StockTransferInput["capitalAdjustments"]>,
  sales: HeldShareSale[],
): HeldShareCheck {
  const held: CapitalCursorLot[] = lots.map((l) => ({
    ...l,
    perShareAcquisitionPrice: 0,
    acquisitionCause: "purchase",
    remaining: l.shareCount,
  }));
  const byAcquisition = [...held].sort((a, b) => a.acquisitionDate.getTime() - b.acquisitionDate.getTime());
  const cursor = createLotCapitalCursor(adjustments);
  const result: HeldShareCheck = { shortfalls: [], overAllocations: [] };

  const inSaleOrder = sales
    .map((sale, saleIndex) => ({ sale, saleIndex }))
    .sort((a, b) => a.sale.transferDate.getTime() - b.sale.transferDate.getTime());

  for (const { sale, saleIndex } of inSaleOrder) {
    cursor.advance(held, sale.transferDate);
    if (sale.allocations) {
      for (const a of sale.allocations) {
        const lot = held.find((l) => l.id === a.acquisitionLotId);
        if (!lot) continue;
        if (a.shareCount > lot.remaining) {
          result.overAllocations.push({
            acquisitionLotId: a.acquisitionLotId,
            saleIndex,
            heldShares: lot.remaining,
            allocated: a.shareCount,
          });
        }
        lot.remaining -= Math.min(a.shareCount, lot.remaining);
      }
      continue;
    }
    let need = sale.shareCount;
    for (const lot of byAcquisition) {
      if (need <= 0 || lot.acquisitionDate.getTime() > sale.transferDate.getTime()) break;
      const used = Math.min(need, lot.remaining);
      lot.remaining -= used;
      need -= used;
    }
    if (need > 0) result.shortfalls.push({ saleIndex, heldShares: sale.shareCount - need });
  }
  return result;
}
