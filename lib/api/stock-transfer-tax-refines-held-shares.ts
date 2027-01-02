/**
 * ⑫ — 자본조정이 있는 일자별 다건(매도 1건)의 보유 수량 검사. ⑧ step2와 같은 leaf·문구를 쓴다.
 *
 * 넘는 주식은 매칭되지 않아 양도가액 총액의 일부만 과세된다(소득세법 §96①) — 엔진은 경고만 낸다.
 */
import { z } from "zod";
import { toOptionalDate } from "./date-coerce";
import {
  checkHeldShares,
  lotsOnlyOverAllocationMessage,
  lotsOnlyShortfallMessage,
} from "@/lib/tax-engine/stock-transfer/lot-held-shares";
import type { StockTransferInput } from "@/lib/tax-engine/stock-transfer/types/stock-transfer.types";

interface HeldSharesData {
  acquisitionLots?: { id?: string; acquisitionDate: string | Date; shareCount: number }[];
  transferLots?: { transferDate: string | Date; shareCount: number }[];
  capitalAdjustments?: { type: string; eventDate: string | Date; ratio: number }[];
  costAllocationMethod?: string;
  specificMatchings?: { acquisitionLotId: string; shareCount: number }[];
}

export function refineLotsOnlyHeldShares(data: HeldSharesData, ctx: z.RefinementCtx): void {
  const sale = data.transferLots?.[0];
  const transferDate = toOptionalDate(sale?.transferDate);
  if (!sale || !transferDate || !data.capitalAdjustments?.length) return;
  const lots = (data.acquisitionLots ?? []).flatMap((l) => {
    const acquisitionDate = toOptionalDate(l.acquisitionDate);
    return acquisitionDate ? [{ id: l.id, acquisitionDate, shareCount: l.shareCount }] : [];
  });
  const adjustments = data.capitalAdjustments.flatMap((a) => {
    const eventDate = toOptionalDate(a.eventDate);
    return eventDate ? [{ ...a, eventDate }] : [];
  }) as NonNullable<StockTransferInput["capitalAdjustments"]>;
  const allocations = data.costAllocationMethod === "specific" ? (data.specificMatchings ?? []) : undefined;
  const held = checkHeldShares(lots, adjustments, [{ transferDate, shareCount: sale.shareCount, allocations }]);
  for (const s of held.shortfalls) {
    ctx.addIssue({ code: z.ZodIssueCode.custom, path: ["transferLots", 0, "shareCount"], message: lotsOnlyShortfallMessage(sale.shareCount, s.heldShares) });
  }
  for (const o of held.overAllocations) {
    const i = (data.acquisitionLots ?? []).findIndex((l) => l.id === o.acquisitionLotId);
    ctx.addIssue({ code: z.ZodIssueCode.custom, path: ["specificMatchings"], message: lotsOnlyOverAllocationMessage(i, o) });
  }
}
