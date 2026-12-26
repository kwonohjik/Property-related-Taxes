"use client";

/** 부표 1 「가. 상속받은 총재산명세」 — 표 하나. 긴 목록은 인쇄에서 열 머리글(thead)을 쪽마다 반복한다 */

import { HorizontalScrollContainer } from "@/components/calc/shared/HorizontalScrollContainer";
import type { Buppyo1Data } from "@/lib/calc/besshi-buppyo-1-data";
import { BP1, BP1_GA_COLS, BP1_PLACE_COLS, bp1GaRows, bp1GaTotalRow, type Bp1Cell } from "./besshi-buppyo-1-table";

const BASE = "border border-black px-1 py-1 text-micro leading-tight align-middle print:py-0.5";
const CELL: Record<Bp1Cell["kind"], string> = {
  center: `${BASE} text-center break-words`,
  text: `${BASE} text-left break-words`,
  amount: `${BASE} text-right font-mono tabular-nums whitespace-nowrap`,
};
const WRAP_NUMBER = `${BASE} text-right font-mono tabular-nums break-all`;
const HEAD = `${BASE} break-keep text-center font-medium`;

function Row({ testId, cells }: { testId: string; cells: Bp1Cell[] }) {
  return (
    <tr data-testid={testId} className="h-6 print:h-5 print:break-inside-avoid">
      {cells.map((c, i) => (
        <td key={i} colSpan={c.colSpan} className={c.wrap ? WRAP_NUMBER : CELL[c.kind]}>
          {c.text || "\u00a0"}
        </td>
      ))}
    </tr>
  );
}

export function Buppyo1GaTable({ data }: { data: Buppyo1Data }) {
  const [placeStart, placeEnd] = BP1_PLACE_COLS;
  const outer = (col: (typeof BP1_GA_COLS)[number]) => (
    <th key={col.label} rowSpan={2} className={HEAD}>
      {col.label}
    </th>
  );
  return (
    <HorizontalScrollContainer hint={null} contentPadding="p-0">
      <table className="w-full min-w-[920px] table-fixed border-collapse print:min-w-0" aria-label={BP1.ga}>
        <colgroup>
          {BP1_GA_COLS.map((c, i) => (
            <col key={i} style={{ width: `${c.w}%` }} />
          ))}
        </colgroup>
        {/* Chromium은 break-inside: avoid인 머리글만 쪽마다 반복한다 */}
        <thead className="print:break-inside-avoid">
          <tr>
            {BP1_GA_COLS.slice(0, placeStart).map(outer)}
            <th colSpan={placeEnd - placeStart} className={HEAD}>
              {BP1.place}
            </th>
            {BP1_GA_COLS.slice(placeEnd).map(outer)}
          </tr>
          <tr>
            {BP1_GA_COLS.slice(placeStart, placeEnd).map((c, i) => (
              <th key={i} className={HEAD}>
                {c.label || "\u00a0"}
              </th>
            ))}
          </tr>
        </thead>
        <tbody>
          {bp1GaRows(data).map((cells, i) => (
            <Row key={i} testId={`bp1-row-${i}`} cells={cells} />
          ))}
          <Row testId="bp1-row-total" cells={bp1GaTotalRow(data)} />
        </tbody>
      </table>
    </HorizontalScrollContainer>
  );
}
