"use client";

/**
 * 연도별 금액 스케줄 입력(날짜 + 금액 행 목록) — 현재가치 할인 공용 조각.
 *   채권: 연도별 회수금액(상증칙 §18의2②1호) — EstateBodyReceivable, testIdPrefix "receivable"
 *   채무: 연도별 상환금액(상증령 §58② 입회금·보증금 등) — PayablePvDialog, testIdPrefix "payable"
 * testid는 `${prefix}-row-${idx}`·`-date`·`-amount`·`-remove`·`${prefix}-row-add`(채권 E2E가 쓰는 이름 유지).
 */

import { CurrencyInput, parseAmount } from "@/components/calc/inputs/CurrencyInput";
import { DateInput } from "@/components/ui/date-input";

export interface PvScheduleFieldsProps {
  rows: ReadonlyArray<{ date: string; amount: number }>;
  onUpdate: (idx: number, patch: { date?: string; amount?: number }) => void;
  onAdd: () => void;
  onRemove: (idx: number) => void;
  testIdPrefix: string;
  /** 목록 제목 (예: 「연도별 회수 스케줄 (원본 + 이자상당액)」) */
  title: string;
  amountLabel: string;
  addLabel: string;
}

export function PvScheduleFields({
  rows,
  onUpdate,
  onAdd,
  onRemove,
  testIdPrefix,
  title,
  amountLabel,
  addLabel,
}: PvScheduleFieldsProps) {
  return (
    <>
      <p className="text-xs font-semibold text-amber-700 dark:text-amber-300">{title}</p>
      {rows.map((row, idx) => (
        <div
          key={idx}
          data-testid={`${testIdPrefix}-row-${idx}`}
          className="flex items-end gap-2 rounded-md border border-amber-200/70 bg-amber-50/30 dark:bg-amber-900/10 p-2"
        >
          <div className="flex-1">
            <DateInput
              value={row.date}
              onChange={(v) => onUpdate(idx, { date: v || "" })}
              data-testid={`${testIdPrefix}-row-${idx}-date`}
            />
          </div>
          <div className="flex-1">
            <CurrencyInput
              label={amountLabel}
              value={row.amount ? String(row.amount) : ""}
              onChange={(v) => onUpdate(idx, { amount: parseAmount(v) || 0 })}
              hideLabel
              data-testid={`${testIdPrefix}-row-${idx}-amount`}
            />
          </div>
          <button
            type="button"
            onClick={() => onRemove(idx)}
            data-testid={`${testIdPrefix}-row-${idx}-remove`}
            className="mb-1 rounded px-2 py-1 text-xs text-rose-700 hover:bg-rose-50 dark:text-rose-400"
          >
            ✕
          </button>
        </div>
      ))}
      <button
        type="button"
        onClick={onAdd}
        data-testid={`${testIdPrefix}-row-add`}
        className="rounded-md border border-amber-300 bg-amber-100/60 px-3 py-1.5 text-xs font-medium text-amber-800 hover:bg-amber-100 dark:text-amber-200 dark:bg-amber-900/40"
      >
        {addLabel}
      </button>
    </>
  );
}
