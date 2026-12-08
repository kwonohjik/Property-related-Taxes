"use client";

/**
 * 신고서 양식 표 — 열(`Column`)×행(`RowDef`) 격자 렌더러 (표 본체만).
 *
 * `FilingFormTable`(국내 양도세)에서 그대로 떼어 낸 것이다 — 국외자산 부동산 신고서 표(`ForeignFilingFormTable`)가 같은 격자를 쓴다.
 * 금액 칸은 `font-mono tabular-nums whitespace-nowrap text-right`(skill `amount-column-align`).
 * `wrapText`는 문자열 칸(소재지 등 긴 텍스트)만 줄바꿈을 허용한다 — 기본(국내)은 종전과 같이 모두 nowrap.
 */
import type { CSSProperties } from "react";
import { cn } from "@/lib/utils";
import { PRINT_PORTRAIT_BUDGET_PX, chunkColumnsForPrint } from "@/lib/print/landscape-sheet";
import { fmtCell } from "./FilingFormTableRowDefs";
import type { Column, RowDef } from "./FilingFormTableTypes";

const DEFAULT_ITEM_COL_PX = 160;
const DEFAULT_DATA_COL_PX = 130;

/**
 * 인쇄에서 A4 세로 폭을 넘는 격자인가 — 넘으면 감싸는 신고서 래퍼가 가로 쪽(`PRINT_LANDSCAPE_SHEET`)으로 간다
 * (RO2612 F1 · 결정 D1). 격자와 래퍼가 같은 판정을 쓰도록 여기 한 곳에 둔다.
 */
export function isFilingGridPrintWide(
  columnCount: number,
  itemColPx: number = DEFAULT_ITEM_COL_PX,
  dataColPx: number = DEFAULT_DATA_COL_PX,
): boolean {
  return itemColPx + dataColPx * columnCount > PRINT_PORTRAIT_BUDGET_PX;
}

export function FilingFormGrid({
  columns,
  rows,
  itemColPx = DEFAULT_ITEM_COL_PX,
  dataColPx = DEFAULT_DATA_COL_PX,
  wrapText = false,
}: {
  columns: Column[];
  rows: RowDef[];
  itemColPx?: number;
  dataColPx?: number;
  wrapText?: boolean;
}) {
  /**
   * 인쇄 — 가로 양식이면 표를 폭 100%·비율 열로 펼치고, 가로 예산(960px)마저 넘는 열 수(국내 160+130×7=1,070px —
   * 다건 합산 자산 6건부터)는 열을 묶음별 표로 나눠 인쇄한다(항목 열은 묶음마다 반복). 종전에는 스크롤 래퍼에
   * 잘려 마지막 자산 금액이 「1,79」처럼 찍혔다(RO2612 r2-print-layout-04 · r2-transfer-new-02).
   */
  const isPrintWide = isFilingGridPrintWide(columns.length, itemColPx, dataColPx);
  const printChunks = isPrintWide ? chunkColumnsForPrint(columns, () => dataColPx, itemColPx) : [columns];
  if (printChunks.length > 1) {
    return (
      <>
        <GridTable columns={columns} rows={rows} itemColPx={itemColPx} dataColPx={dataColPx} wrapText={wrapText} printWide className="print:hidden" />
        {printChunks.map((chunk, i) => (
          <div key={i} className="hidden print:block print:mt-2" data-testid="filing-form-print-chunk">
            <GridTable columns={chunk} rows={rows} itemColPx={itemColPx} dataColPx={dataColPx} wrapText={wrapText} printWide printCopy />
          </div>
        ))}
      </>
    );
  }
  return <GridTable columns={columns} rows={rows} itemColPx={itemColPx} dataColPx={dataColPx} wrapText={wrapText} printWide={isPrintWide} />;
}

function GridTable({
  columns,
  rows,
  itemColPx,
  dataColPx,
  wrapText,
  printWide,
  printCopy = false,
  className,
}: {
  columns: Column[];
  rows: RowDef[];
  itemColPx: number;
  dataColPx: number;
  wrapText: boolean;
  printWide: boolean;
  /** 인쇄 전용 묶음 사본 — 화면 표와 testid가 겹치지 않게 뺀다(e2e strict mode) */
  printCopy?: boolean;
  className?: string;
}) {
  // 화면은 종전과 같이 `width:auto` + 열 px. 인쇄 가로 양식은 `print:w-full!`로 표를 쪽 폭에 맞추고, 열은 CSS 변수에 둔
  // 비율 폭(`print:w-(--print-col-w)!`)으로 바꾼다 — 열 px를 남겨 두면 fixed 표가 열 합까지 다시 넓어진다.
  const tablePx = itemColPx + dataColPx * columns.length;
  const colStyle = (px: number) =>
    ({ width: `${px}px`, "--print-col-w": `${(px / tablePx) * 100}%` }) as CSSProperties;
  const colClass = printWide ? "print:w-(--print-col-w)!" : undefined;
  return (
    <table
      className={cn("text-xs border-collapse", printWide && "print:w-full!", className)}
      style={{ width: "auto", tableLayout: "fixed" }}
    >
      <colgroup>
        <col className={colClass} style={colStyle(itemColPx)} />
        {columns.map((c) => (
          <col key={c.key} className={colClass} style={colStyle(dataColPx)} />
        ))}
      </colgroup>
      <thead className="bg-slate-50 dark:bg-slate-800/50">
        <tr>
          <th className="text-left px-3 py-2 border-b border-r border-slate-200 font-semibold sticky left-0 bg-slate-50 dark:bg-slate-800/50 print:static">
            항목
          </th>
          {columns.map((c) => (
            <th
              key={c.key}
              className={cn(
                "text-right px-3 py-2 border-b border-r border-slate-200 font-semibold whitespace-nowrap",
                // 인쇄 비율 열에서는 열 머리(「양도 N번 (지분 50%)」)가 옆 칸으로 넘치지 않게 접는다 — 금액 칸은 nowrap 유지
                printWide && "print:whitespace-normal",
                c.key === "total" && "bg-slate-100 dark:bg-slate-800",
              )}
            >
              {c.label}
            </th>
          ))}
        </tr>
      </thead>
      <tbody>
        {rows.map((row, i) => (
          <tr
            key={i}
            className={cn(
              "border-b border-slate-100",
              row.highlight && "bg-amber-50/60 dark:bg-amber-950/30 font-semibold",
              row.separatorAfter && "border-b-2 border-slate-300",
            )}
          >
            <td
              className={cn(
                "px-3 py-1.5 border-r border-slate-200 sticky left-0 bg-white dark:bg-slate-900 print:static",
                row.indent && "pl-7 text-slate-600 dark:text-slate-400",
                row.highlight && "bg-amber-50/60 dark:bg-amber-950/30",
              )}
            >
              {row.label}
            </td>
            {columns.map((c) => {
              const note = row.notes?.[c.key];
              const roseNote = row.roseNotes?.[c.key];
              return (
                <td
                  key={c.key}
                  className={cn(
                    "px-3 py-1.5 text-right border-r border-slate-200 font-mono tabular-nums whitespace-nowrap",
                    wrapText && typeof row.values[c.key] === "string" && "whitespace-normal break-words",
                    c.key === "total" && "bg-slate-50/60 dark:bg-slate-800/40",
                    (note || roseNote) && "align-top",
                  )}
                >
                  {fmtCell(row.values[c.key])}
                  {roseNote && (
                    <div data-testid={printCopy ? undefined : "filing-rose-note"} className="text-micro font-sans font-normal text-rose-700 leading-tight mt-0.5 whitespace-normal text-right dark:text-rose-400">
                      {roseNote}
                    </div>
                  )}
                  {note && (
                    <div className="text-micro font-sans font-normal text-slate-600 dark:text-slate-400 leading-tight mt-0.5 whitespace-normal text-right">
                      {note}
                    </div>
                  )}
                </td>
              );
            })}
          </tr>
        ))}
      </tbody>
    </table>
  );
}
