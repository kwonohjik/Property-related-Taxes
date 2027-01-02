/**
 * ⑧ — 분할 양도·일자별 다건의 보유 수량·개별법 배정 검사 (날짜별 보유 수량 leaf에 폼 값을 넘기는 어댑터)
 *
 * 작성 중인 행(일자·수량·비율 미입력)은 뺀다 — 그 칸의 필수 오류는 각 단계 validate가 따로 낸다.
 */

import { toOptionalDate } from "@/lib/api/date-coerce";
import { isSplitLotsMode } from "./stock-transfer-input-mode";
import { checkHeldShares, type HeldShareCheck } from "@/lib/tax-engine/stock-transfer/lot-held-shares";
import type { StockTransferFormData } from "@/lib/stores/calc-wizard-stock-store";

const parseI = (v: string | undefined) => parseInt((v ?? "").replace(/,/g, ""), 10) || 0;
const parseF = (v: string | undefined) => parseFloat((v ?? "").replace(/,/g, "")) || 0;
const toDate = (v: string | undefined) => toOptionalDate(v || undefined);

export function checkHeldSharesForm(form: StockTransferFormData): HeldShareCheck {
  const lots = (form.acquisitionLots || []).flatMap((l) => {
    const acquisitionDate = toDate(l.acquisitionDate);
    return acquisitionDate ? [{ id: l.id, acquisitionDate, shareCount: parseI(l.shareCount) }] : [];
  });
  const adjustments = (form.capitalAdjustments || []).flatMap((a) => {
    const eventDate = toDate(a.eventDate);
    const ratio = parseF(a.ratio);
    return eventDate && ratio > 0 ? [{ type: a.type, eventDate, ratio }] : [];
  });
  const specific = form.costAllocationMethod === "specific";
  // 일자가 빈 매수 건은 `lots`에 없다 — 그 배정을 넘기면 「목록에 없는 매수 건」이 된다
  const undatedLotIds = new Set((form.acquisitionLots || []).filter((l) => !toDate(l.acquisitionDate)).map((l) => l.id));
  const split = isSplitLotsMode(form);
  // 일자별 다건의 매도는 1단계 양도일·양도 주식수 1건이다 — 분할에서 남은 매도 행은 읽지 않는다
  const sales = split
    ? form.transferLots || []
    : [{ id: undefined, transferDate: form.transferDate, shareCount: form.shareCount }];
  // 일자 미입력 매도 건은 빼고 검사한 뒤, 결과의 순번을 화면 행 번호로 되돌린다
  const dated = sales.flatMap((t, row) => {
    const transferDate = toDate(t.transferDate);
    if (!transferDate) return [];
    const allocations = specific
      ? (form.specificMatchings || [])
          .filter((m) => !split || m.transferLotId === t.id)
          .map((m) => ({ acquisitionLotId: m.acquisitionLotId, shareCount: parseI(m.shareCount) }))
          .filter((m) => m.shareCount > 0 && !undatedLotIds.has(m.acquisitionLotId))
      : undefined;
    return [{ row, sale: { transferDate, shareCount: parseI(t.shareCount), allocations } }];
  });
  const result = checkHeldShares(lots, adjustments, dated.map((d) => d.sale));
  const toRow = <T extends { saleIndex: number }>(x: T): T => ({ ...x, saleIndex: dated[x.saleIndex].row });
  return {
    shortfalls: result.shortfalls.map(toRow),
    overAllocations: result.overAllocations.map(toRow),
    invalidAllocations: result.invalidAllocations.map(toRow),
  };
}
