"use client";

/**
 * NetAssetAdjustmentRowsInput — 순자산 ⑤·⑥·⑩~⑰ 칸별 행 단위 입력.
 *
 * 행이 있는 칸만 아래에 펼치고, 칸 금액은 엔진과 같은 함수의 행 합을 보여 준다. 표시 상태는 데이터에서 파생한다.
 * 첫 행을 만들 때 총액을 행으로 옮기고 총액은 0으로 쓴다 — 행을 모두 지워도 옛 총액이 되살아나지 않는다.
 * 설계: docs/00-pm/unlisted-net-asset-adjustments.plan.md §5.2
 */

import { useState } from "react";
import { CurrencyInput } from "@/components/calc/inputs/CurrencyInput";
import { parseAmount } from "@/components/calc/inputs/CurrencyInput";
import { ConfirmDialog } from "@/components/ui/confirm-dialog";
import { netAssetAdjustmentAmountIssue } from "@/lib/calc/net-asset-adjustment-validate";
import { netAssetAdjustmentRowsIssue } from "@/lib/calc/net-asset-adjustment-validate";
import { NET_ASSET_ADJUSTMENT_CELL_META } from "@/lib/tax-engine/property-valuation/net-asset-adjustment-rows";
import { NET_ASSET_ADJUSTMENT_ROWS_MAX } from "@/lib/tax-engine/property-valuation/net-asset-adjustment-rows";
import { netAssetAdjustmentRowAmount } from "@/lib/tax-engine/property-valuation/net-asset-adjustment-rows";
import { netAssetAdjustmentRowsOf } from "@/lib/tax-engine/property-valuation/net-asset-adjustment-rows";
import type { NetAssetAdjustmentCell } from "@/lib/tax-engine/property-valuation/net-asset-adjustment-rows";
import type { NetAssetAdjustmentRow } from "@/lib/tax-engine/property-valuation/net-asset-adjustment-rows";
import type { UnlistedNetAssetCalculation } from "@/lib/tax-engine/types/unlisted-stock-valuation.types";

export interface NetAssetAdjustmentRowsProps {
  cell: NetAssetAdjustmentCell;
  netAssetValueRaw: UnlistedNetAssetCalculation;
  onChange: (next: UnlistedNetAssetCalculation) => void;
}

function makeRow(cell: NetAssetAdjustmentCell, amount = 0): NetAssetAdjustmentRow {
  return {
    rowId:
      typeof crypto !== "undefined" && "randomUUID" in crypto
        ? crypto.randomUUID()
        : `adjust-${Date.now()}-${Math.random().toString(36).slice(2, 8)}`,
    cell,
    accountName: "",
    amount,
  };
}

const orUndefined = (rows: NetAssetAdjustmentRow[]) => (rows.length > 0 ? rows : undefined);
const won = (n: number) => `${n.toLocaleString("ko-KR")}원`;

/** 총액 입력 칸의 「행으로 입력」 — 칸 라벨 아래 */
export function AdjustmentRowsStartButton({ cell, netAssetValueRaw, onChange }: NetAssetAdjustmentRowsProps) {
  const rows = netAssetValueRaw.adjustmentRows ?? [];
  if (rows.some((r) => r.cell === cell)) return null;
  const meta = NET_ASSET_ADJUSTMENT_CELL_META[cell];
  return (
    <button
      type="button"
      data-testid={`adjust-start-${cell}`}
      aria-label={`${meta.cellNum} ${meta.name} 행으로 입력`}
      disabled={rows.length >= NET_ASSET_ADJUSTMENT_ROWS_MAX}
      onClick={() =>
        onChange({
          ...netAssetValueRaw,
          [cell]: 0,
          adjustmentRows: [...rows, makeRow(cell, netAssetValueRaw[cell])],
        })
      }
      className="mt-0.5 block text-micro text-violet-700 underline underline-offset-2 hover:text-violet-900 disabled:text-slate-400 disabled:no-underline dark:text-violet-300 dark:hover:text-violet-100"
    >
      행으로 입력
    </button>
  );
}

/** 행이 있는 칸 — 칸 아래 전체 폭 */
export function AdjustmentRowsPanel({ cell, netAssetValueRaw, onChange }: NetAssetAdjustmentRowsProps) {
  const [discardOpen, setDiscardOpen] = useState(false);
  const all = netAssetValueRaw.adjustmentRows ?? [];
  const rows = netAssetAdjustmentRowsOf(netAssetValueRaw, cell);
  if (rows.length === 0) return null;

  const meta = NET_ASSET_ADJUSTMENT_CELL_META[cell];
  const total = rows.reduce((sum, r) => sum + netAssetAdjustmentRowAmount(r), 0);
  const hasAmountIssue = rows.some((r) => netAssetAdjustmentAmountIssue(r) !== null);
  const issue = netAssetAdjustmentRowsIssue(rows);

  const setAll = (next: NetAssetAdjustmentRow[]) =>
    onChange({ ...netAssetValueRaw, adjustmentRows: orUndefined(next) });
  const updateRow = (rowId: string, patch: Partial<NetAssetAdjustmentRow>) =>
    setAll(all.map((r) => (r.rowId === rowId ? { ...r, ...patch } : r)));
  // 행 비움과 총액 이월을 한 번에 쓴다(두 콜백 연달아 호출 금지)
  const backToTotal = () =>
    onChange({ ...netAssetValueRaw, [cell]: total, adjustmentRows: orUndefined(all.filter((r) => r.cell !== cell)) });

  return (
    <div
      data-testid={`adjust-panel-${cell}`}
      className="my-1 space-y-2 rounded border border-violet-200 bg-violet-50/60 p-2 dark:border-violet-800 dark:bg-violet-950/40"
    >
      <div className="flex flex-wrap items-center justify-between gap-2">
        <p className="text-caption font-semibold text-violet-800 dark:text-violet-200">
          {meta.cellNum} {meta.name} 행 ({rows.length})
        </p>
        <div className="flex gap-2">
          <button
            type="button"
            data-testid={`adjust-to-total-${cell}`}
            disabled={hasAmountIssue}
            onClick={() => (rows.some((r) => r.accountName.trim() !== "") ? setDiscardOpen(true) : backToTotal())}
            className="text-micro rounded border border-violet-300 px-2 py-0.5 text-violet-800 hover:bg-violet-100 disabled:cursor-not-allowed disabled:opacity-50 dark:border-violet-700 dark:text-violet-200 dark:hover:bg-violet-900/40"
          >
            총액으로 되돌리기
          </button>
          <button
            type="button"
            data-testid={`adjust-row-add-${cell}`}
            disabled={all.length >= NET_ASSET_ADJUSTMENT_ROWS_MAX}
            onClick={() => setAll([...all, makeRow(cell)])}
            className="text-micro rounded bg-violet-700 px-2 py-0.5 text-white hover:bg-violet-800 disabled:cursor-not-allowed disabled:bg-slate-300"
          >
            + 행 추가
          </button>
        </div>
      </div>

      {rows.map((row, i) => (
        <div
          key={row.rowId}
          data-testid={`adjust-row-${cell}-${i}`}
          className="grid grid-cols-1 items-end gap-1.5 border-t border-violet-200 pt-1.5 sm:grid-cols-[1fr_1fr_1fr_auto] dark:border-violet-800"
        >
          <label className="space-y-0.5 text-micro text-gray-700 dark:text-gray-300">
            <span>과목</span>
            <input
              type="text"
              value={row.accountName}
              onChange={(e) => updateRow(row.rowId, { accountName: e.target.value })}
              className="h-8 w-full rounded border border-input bg-background px-2 text-sm"
            />
          </label>
          <div className="space-y-0.5 text-micro text-gray-700 dark:text-gray-300">
            <span>{meta.amountLabel}</span>
            <CurrencyInput
              label={`${meta.cellNum} ${i + 1}번째 행 ${meta.amountLabel}`}
              hideLabel
              hideUnit
              value={String(row.amount || "")}
              onChange={(v) => updateRow(row.rowId, { amount: parseAmount(v) })}
              placeholder="0"
            />
          </div>
          {meta.excludedLabel ? (
            <div className="space-y-0.5 text-micro text-gray-700 dark:text-gray-300">
              <span>넣지 않는 금액 — {meta.excludedLabel}</span>
              <CurrencyInput
                label={`${meta.cellNum} ${i + 1}번째 행 넣지 않는 금액`}
                hideLabel
                hideUnit
                value={String(row.excludedAmount || "")}
                onChange={(v) => updateRow(row.rowId, { excludedAmount: parseAmount(v) || undefined })}
                placeholder="0"
              />
            </div>
          ) : (
            <span />
          )}
          <button
            type="button"
            onClick={() => setAll(all.filter((r) => r.rowId !== row.rowId))}
            aria-label={`${meta.cellNum} ${i + 1}번째 행 삭제`}
            className="h-8 px-1 text-caption text-rose-700 hover:text-rose-800 dark:text-rose-300 dark:hover:text-rose-200"
          >
            ×
          </button>
        </div>
      ))}

      <p className="font-mono text-caption font-semibold tabular-nums text-violet-900 dark:text-violet-200">
        {meta.cellNum} 칸에 넣는 금액 <span data-testid={`adjust-total-${cell}`}>{won(total)}</span>
      </p>
      {issue && (
        <p data-testid={`adjust-error-${cell}`} className="text-caption text-rose-700 dark:text-rose-300">
          {issue.index === undefined ? "" : `${issue.index + 1}번째 행: `}
          {issue.message}
        </p>
      )}

      {discardOpen && (
        <ConfirmDialog
          open
          onOpenChange={setDiscardOpen}
          title={`${meta.cellNum} ${meta.name} 행을 지울까요?`}
          description={`행 ${rows.length}개의 과목과 내역이 사라지고, 지금 합계 ${won(total)}이 총액 칸으로 옮겨집니다.`}
          confirmLabel="지우고 총액으로 되돌리기"
          destructive
          onConfirm={backToTotal}
        />
      )}
    </div>
  );
}
