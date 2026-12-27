"use client";

/** 부표 5 한 장(영리법인 1곳) — A4 세로. 법인마다 새 쪽에 인쇄한다(작성방법 1). */

import type { Buppyo5Sheet as Buppyo5SheetData } from "@/lib/calc/besshi-buppyo-5-data";
import {
  BP5,
  BP5_GA_COLS,
  BP5_GA_HEADS,
  BP5_NA_COLS,
  bp5GaRows,
  bp5NaRows,
  bp5TotalRow,
  type Bp5Cell,
} from "./besshi-buppyo-5-table";

const BASE = "border border-black px-1 py-1 text-micro leading-tight align-middle";
const CELL: Record<Bp5Cell["kind"], string> = {
  center: `${BASE} text-center break-words`,
  text: `${BASE} text-center break-words`,
  amount: `${BASE} text-right font-mono tabular-nums whitespace-nowrap`,
};
const HEAD = `${BASE} whitespace-pre-line text-center font-medium`;
const SECTION_TITLE = "mb-1 mt-3 text-caption font-bold";

function Row({ testId, cells }: { testId: string; cells: Bp5Cell[] }) {
  return (
    <tr data-testid={testId} className="h-6 print:break-inside-avoid">
      {cells.map((c, i) => (
        <td key={i} colSpan={c.colSpan} className={CELL[c.kind]}>
          {c.text || "\u00a0"}
        </td>
      ))}
    </tr>
  );
}

export function Buppyo5Sheet({ sheet, index }: { sheet: Buppyo5SheetData; index: number }) {
  const gaRows = bp5GaRows(sheet);
  return (
    <div
      data-testid={`bp5-sheet-${index}`}
      className={`overflow-x-auto ${index > 0 ? "mt-4 print:mt-0 print:break-before-page" : "print-new-page-after-selection"}`}
    >
      <div className="min-w-[560px] bg-white dark:bg-white p-3 text-black print:min-w-0 print:p-0">
        <p className="text-micro">{BP5.subtitle}</p>
        <h4 className="my-2 text-center text-base font-bold">{BP5.title}</h4>

        <p className={SECTION_TITLE}>{BP5.ga}</p>
        <table className="w-full table-fixed border-collapse" aria-label={BP5.ga}>
          <colgroup>
            {BP5_GA_COLS.map((w, i) => (
              <col key={i} style={{ width: `${w}%` }} />
            ))}
          </colgroup>
          <tbody>
            {BP5_GA_HEADS.flatMap((heads, level) => [
              <tr key={`head-${level}`}>
                {heads.map((h) => (
                  <th key={h.text} colSpan={h.colSpan} className={HEAD}>
                    {h.text}
                  </th>
                ))}
              </tr>,
              <Row key={`value-${level}`} testId={`bp5-ga-${level + 1}`} cells={gaRows[level]} />,
            ])}
          </tbody>
        </table>

        <p className={SECTION_TITLE}>{BP5.na}</p>
        <table className="w-full table-fixed border-collapse" aria-label={BP5.na}>
          <colgroup>
            {BP5_NA_COLS.map((c) => (
              <col key={c.label} style={{ width: `${c.w}%` }} />
            ))}
          </colgroup>
          <thead>
            <tr>
              {BP5_NA_COLS.map((c) => (
                <th key={c.label} className={HEAD}>
                  {c.label}
                </th>
              ))}
            </tr>
          </thead>
          <tbody>
            {bp5NaRows(sheet).map((cells, i) => (
              <Row key={i} testId={`bp5-na-${i}`} cells={cells} />
            ))}
            <Row testId="bp5-na-total" cells={bp5TotalRow(sheet)} />
          </tbody>
        </table>

        <p className="mt-2 text-right text-micro">{BP5.footer}</p>
      </div>
    </div>
  );
}
