/**
 * ⑫ — 분할·일자별 다건의 보유 수량(자본조정이 있을 때)과 개별법 배정 검사. ⑧과 같은 leaf·문구를 쓴다.
 *
 * 넘는 주식·쓸 수 없는 배정은 매칭되지 않아 양도가액의 일부만 과세된다(소득세법 §96①) — 엔진은 경고만 낸다.
 */
import { z } from "zod";
import { toOptionalDate } from "./date-coerce";
import {
  checkHeldShares,
  hasUnknownSaleAllocation,
  invalidAllocationMessages,
  lotsOnlyOverAllocationMessage,
  lotsOnlyShortfallMessage,
  splitOverAllocationMessage,
  splitShortfallMessage,
  UNKNOWN_SALE_ALLOCATION_MESSAGE,
} from "@/lib/tax-engine/stock-transfer/lot-held-shares";
import type { StockTransferInput } from "@/lib/tax-engine/stock-transfer/types/stock-transfer.types";

interface HeldSharesData {
  acquisitionLots?: { id?: string; acquisitionDate: string | Date; shareCount: number }[];
  transferLots?: { id?: string; transferDate: string | Date; shareCount: number }[];
  capitalAdjustments?: { type: string; eventDate: string | Date; ratio: number }[];
  costAllocationMethod?: string;
  specificMatchings?: { transferLotId: string; acquisitionLotId: string; shareCount: number }[];
}

/** @param isSingleSale 일자별 다건(매도 1건) — 문구가 매도 번호를 부르지 않는다 */
export function refineHeldShares(data: HeldSharesData, ctx: z.RefinementCtx, isSingleSale: boolean): void {
  const acquisitionLots = data.acquisitionLots ?? [];
  const issue = (path: (string | number)[], message: string) =>
    ctx.addIssue({ code: z.ZodIssueCode.custom, path, message });
  if (data.costAllocationMethod === "specific" && hasUnknownSaleAllocation(data.specificMatchings ?? [], data.transferLots ?? [])) {
    issue(["specificMatchings"], UNKNOWN_SALE_ALLOCATION_MESSAGE);
  }
  const sales = (data.transferLots ?? []).flatMap((t) => {
    const transferDate = toOptionalDate(t.transferDate);
    const allocations =
      data.costAllocationMethod === "specific"
        ? (data.specificMatchings ?? []).filter((m) => m.transferLotId === t.id)
        : undefined;
    return transferDate ? [{ transferDate, shareCount: t.shareCount, allocations }] : [];
  });
  const lots = acquisitionLots.flatMap((l) => {
    const acquisitionDate = toOptionalDate(l.acquisitionDate);
    return acquisitionDate ? [{ id: l.id, acquisitionDate, shareCount: l.shareCount }] : [];
  });
  // 읽을 수 없는 날짜는 스키마가 따로 막는다 — 빠진 행이 있으면 순번이 어긋나므로 보지 않는다
  if (sales.length !== (data.transferLots ?? []).length || lots.length !== acquisitionLots.length) return;
  const adjustments = (data.capitalAdjustments ?? []).flatMap((a) => {
    const eventDate = toOptionalDate(a.eventDate);
    return eventDate ? [{ ...a, eventDate }] : [];
  }) as NonNullable<StockTransferInput["capitalAdjustments"]>;

  const held = checkHeldShares(lots, adjustments, sales);
  for (const message of invalidAllocationMessages(held.invalidAllocations, lots, !isSingleSale)) {
    issue(["specificMatchings"], message);
  }
  // 자본조정이 없으면 수량은 기존 총수량·시점별 누적·매수 건별 합계 검사가 본다
  if (adjustments.length === 0) return;
  const short = held.shortfalls[0];
  if (short) {
    const sold = sales.reduce((s, t) => s + t.shareCount, 0);
    if (isSingleSale) issue(["transferLots", 0, "shareCount"], lotsOnlyShortfallMessage(sold, short.heldShares));
    else issue(["transferLots"], splitShortfallMessage(sold, short));
  }
  for (const over of held.overAllocations) {
    const i = lots.findIndex((l) => l.id === over.acquisitionLotId);
    issue(["specificMatchings"], isSingleSale ? lotsOnlyOverAllocationMessage(i, over) : splitOverAllocationMessage(i, over));
  }
}
