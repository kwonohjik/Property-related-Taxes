"use client";

/** 부표 1 「나. 상속세 과세가액 계산」 — ⑩~㉙. 인쇄에서는 표를 한 쪽에 둔다 */

import type { Buppyo1Data } from "@/lib/calc/besshi-buppyo-1-data";
import { HorizontalScrollContainer } from "@/components/calc/shared/HorizontalScrollContainer";
import { BP1, BP1_NA_GROUPS, BP1_NA_LAST, BP1_NA_WIDTHS as W, bp1Amount } from "./besshi-buppyo-1-table";

const BASE = "border border-black px-1.5 py-0.5 text-micro leading-tight align-middle print:py-0";
const GROUP = `${BASE} whitespace-pre-line break-keep text-center font-medium`;
const AMOUNT = `${BASE} text-right font-mono tabular-nums whitespace-nowrap`;

export function Buppyo1NaTable({ data }: { data: Buppyo1Data }) {
  return (
    <HorizontalScrollContainer scrollbarClassName="md:hidden" hint={null} contentPadding="p-0">
      <table className="w-full min-w-[560px] max-w-3xl table-fixed border-collapse print:min-w-0 print:break-inside-avoid" aria-label={BP1.na}>
        <colgroup>
          <col style={{ width: `${W.group}%` }} />
          <col style={{ width: `${W.no}%` }} />
          <col style={{ width: `${W.label}%` }} />
          <col style={{ width: `${W.amount}%` }} />
        </colgroup>
        <tbody>
          {BP1_NA_GROUPS.flatMap(({ group, rows }) =>
            rows.map((row, i) => (
              <tr key={row.box} data-testid={`bp1-b-${row.box}`}>
                {i === 0 && (
                  <th rowSpan={rows.length} scope="rowgroup" className={GROUP}>
                    {group}
                  </th>
                )}
                <td className={`${BASE} text-center`}>{row.no}</td>
                <td className={BASE}>{row.label}</td>
                <td className={AMOUNT}>{bp1Amount(data, row.box)}</td>
              </tr>
            )),
          )}
          {/* 서식의 ㉙ 줄은 묶음·번호·항목을 한 칸으로 쓴다 */}
          <tr data-testid={`bp1-b-${BP1_NA_LAST.box}`} className="font-semibold">
            <td className={`${BASE} text-center`} colSpan={3}>
              {`${BP1_NA_LAST.no} ${BP1_NA_LAST.label}`}
            </td>
            <td className={AMOUNT}>{bp1Amount(data, BP1_NA_LAST.box)}</td>
          </tr>
        </tbody>
      </table>
    </HorizontalScrollContainer>
  );
}
