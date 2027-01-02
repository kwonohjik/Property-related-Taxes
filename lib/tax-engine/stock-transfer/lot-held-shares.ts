/**
 * 날짜별 보유 수량 — 매도가 «그 시점에 남아 있는 주식»을 넘는지, 개별법 배정이 그 매도에 쓸 수 있는 건인지 (ST-42·44·46)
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
  /** 개별법 — 그 매도에 쓸 수 없는 배정. 매도일 뒤에 취득했거나(`future`) 목록에 없는(`unknown`) 매수 건 */
  invalidAllocations: InvalidAllocation[];
}

export interface InvalidAllocation {
  acquisitionLotId: string;
  saleIndex: number;
  reason: "future" | "unknown";
  /** `unknown`이면 없다 */
  acquisitionDate?: Date;
  saleDate: Date;
}

/** 분할 양도의 오류 문구 — ⑧·⑫ 공용 */
export const splitShortfallMessage = (totalSold: number, first: HeldShareCheck["shortfalls"][number]): string =>
  `총 매도 수량(${totalSold})이 자본조정을 반영한 보유 수량을 초과합니다 — 매도 lot #${first.saleIndex + 1} 시점 보유 ${first.heldShares}주`;
export const splitOverAllocationMessage = (lotIndex: number, over: HeldShareCheck["overAllocations"][number]): string =>
  `매수 lot #${lotIndex + 1}에 배정한 수량(${over.allocated})이 매도 lot #${over.saleIndex + 1} 시점 보유 수량(${over.heldShares})을 초과합니다 (C-20b)`;

/** 일자별 다건(매도 1건)의 오류 문구 — ⑧·⑫ 공용 */
export const lotsOnlyShortfallMessage = (shareCount: number, heldShares: number): string =>
  `양도 주식수(${shareCount})가 자본조정을 반영한 보유 수량(${heldShares})을 초과합니다`;
export const lotsOnlyOverAllocationMessage = (lotIndex: number, over: { allocated: number; heldShares: number }): string =>
  `개별법: 매수 lot #${lotIndex + 1}에 배정한 수량(${over.allocated})이 자본조정을 반영한 보유 수량(${over.heldShares})을 초과합니다`;

/** 분할 개별법 — 어느 매도에도 쓰이지 않는 배정(방식을 바꾸기 전에 적은 것 등). ⑧·⑫ 공용 */
export const UNKNOWN_SALE_ALLOCATION_MESSAGE =
  "개별법: 배정한 매도 건이 목록에 없습니다. 매도 건을 다시 선택하거나 그 배정 행을 지우세요";
export const hasUnknownSaleAllocation = (allocations: { transferLotId: string }[], sales: { id?: string }[]): boolean =>
  allocations.some((a) => !sales.some((s) => s.id === a.transferLotId));

const ymd = (d: Date) => d.toISOString().slice(0, 10);

/** 쓸 수 없는 배정의 오류 문구(중복 제거) — ⑧·⑫ 공용. 분할이면 어느 매도인지도 적는다 */
export function invalidAllocationMessages(
  invalid: InvalidAllocation[],
  lots: { id?: string }[],
  isSplit: boolean,
): string[] {
  return [
    ...new Set(
      invalid.map((a) =>
        a.acquisitionDate === undefined
          ? "개별법: 배정한 매수 건이 목록에 없습니다. 매수 건을 다시 선택하세요"
          : `개별법: 매수 #${lots.findIndex((l) => l.id === a.acquisitionLotId) + 1}(${ymd(a.acquisitionDate)} 취득)는 ` +
            `${isSplit ? `매도 #${a.saleIndex + 1}의 ` : ""}매도일(${ymd(a.saleDate)}) 뒤에 취득해 그 매도에 배정할 수 없습니다`,
      ),
    ),
  ];
}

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
  const result: HeldShareCheck = { shortfalls: [], overAllocations: [], invalidAllocations: [] };

  const inSaleOrder = sales
    .map((sale, saleIndex) => ({ sale, saleIndex }))
    .sort((a, b) => a.sale.transferDate.getTime() - b.sale.transferDate.getTime());

  for (const { sale, saleIndex } of inSaleOrder) {
    cursor.advance(held, sale.transferDate);
    if (sale.allocations) {
      for (const a of sale.allocations) {
        const lot = held.find((l) => l.id === a.acquisitionLotId);
        // 쓸 수 없는 배정은 잔여를 줄이지 않는다 — 매칭 엔진도 그 짝을 건너뛴다. 같은 날 취득은 쓸 수 있다
        if (!lot || lot.acquisitionDate.getTime() > sale.transferDate.getTime()) {
          result.invalidAllocations.push({
            acquisitionLotId: a.acquisitionLotId,
            saleIndex,
            reason: lot ? "future" : "unknown",
            acquisitionDate: lot?.acquisitionDate,
            saleDate: sale.transferDate,
          });
          continue;
        }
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
