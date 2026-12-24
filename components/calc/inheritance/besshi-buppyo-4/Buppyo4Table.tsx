"use client";

/** 부표 4 표 — 열 정의(여러 단 머리글)와 줄을 받아 서식 표로 그린다. */

import { bp4Leaves, type Bp4Cell, type Bp4Col, type Bp4Row } from "./besshi-buppyo-4-table";

const BASE = "border border-black px-1 py-0.5 text-micro leading-tight align-middle";
const CELL: Record<Bp4Cell["kind"], string> = {
  label: `${BASE} text-center whitespace-pre-line`,
  center: `${BASE} text-center whitespace-nowrap`,
  text: `${BASE} text-left break-words`,
  amount: `${BASE} text-right font-mono tabular-nums whitespace-nowrap`,
  shaded: `${BASE} bg-gray-300 dark:bg-gray-300`,
};

const depth = (cols: Bp4Col[]): number =>
  Math.max(...cols.map((c) => ("children" in c ? 1 + depth(c.children) : 1)));

/** 머리글을 단별로 편다 — 하위 열이 없는 칸은 남은 단만큼 세로로 합친다 */
function headerRows(cols: Bp4Col[], total = depth(cols)): { label: string; colSpan: number; rowSpan: number }[][] {
  const rows: { label: string; colSpan: number; rowSpan: number }[][] = Array.from({ length: total }, () => []);
  const walk = (list: Bp4Col[], level: number) => {
    for (const c of list) {
      const group = "children" in c;
      rows[level].push({ label: c.label, colSpan: group ? bp4Leaves(c.children).length : 1, rowSpan: group ? 1 : total - level });
      if (group) walk(c.children, level + 1);
    }
  };
  walk(cols, 0);
  return rows;
}

export function Buppyo4Table({ cols, rows, title }: { cols: Bp4Col[]; rows: Bp4Row[]; title: string }) {
  return (
    <table className="w-full table-fixed border-collapse" aria-label={title}>
      <colgroup>
        {bp4Leaves(cols).map((c, i) => (
          <col key={i} style={{ width: `${c.w}%` }} />
        ))}
      </colgroup>
      <thead>
        {headerRows(cols).map((cells, i) => (
          <tr key={i}>
            {cells.map((c, j) => (
              <th
                key={j}
                colSpan={c.colSpan}
                rowSpan={c.rowSpan}
                className={`${BASE} whitespace-pre-line text-center font-medium`}
              >
                {c.label}
              </th>
            ))}
          </tr>
        ))}
      </thead>
      <tbody>
        {rows.map((r) => (
          <tr key={r.id} data-testid={`bp4-${r.id}`} className="print:break-inside-avoid">
            {r.cells.map((c, i) => (
              <td key={i} className={CELL[c.kind]}>
                {c.text || "\u00a0"}
              </td>
            ))}
          </tr>
        ))}
      </tbody>
    </table>
  );
}
