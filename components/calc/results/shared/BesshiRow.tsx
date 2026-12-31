"use client";

/**
 * BesshiRow / BesshiColumn — 신고서 양식(별지 제9·10호서식) 계산 표 공용 행 렌더러.
 *
 * 증여세 별지10호(`GiftTaxFilingFormTable`)에서 추출 → 상속세 별지9호
 * (`FilingForm9CoverSection`)와 공유(dual-truth 차단, [[ui_engine_dual_truth_avoidance]]).
 * 렌더 동작은 추출 전과 동일 — 호출처는 import 1줄만 변경.
 *
 * Design: docs/02-design/features/inheritance-filing-form-9-replica.ui.design.md §7
 */

import type { FilingFormRow } from "@/lib/tax-engine/types/inheritance-gift.types";
import { FormulaText } from "./FormulaParts";

function formatAmount(n: number): string {
  return n.toLocaleString("ko-KR");
}

export function BesshiRow({
  row,
  testIdPrefix,
  dateColumn = false,
}: {
  row: FilingFormRow;
  /** 같은 표에 일자 열이 있다 — 일자 칸이 없는 행은 구분 칸이 그 열까지 덮는다 */
  dateColumn?: boolean;
  /** 설정 시 금액 행 <tr>에 `${testIdPrefix}${row.number}` data-testid 부여 (별지9호 칸 동결) */
  testIdPrefix?: string;
}) {
  if (row.display === "header") {
    return (
      <tr className="bg-gray-100 dark:bg-gray-800 border-t border-b border-gray-400 dark:border-gray-600">
        <td
          colSpan={row.dateCell !== undefined ? 2 : dateColumn ? 4 : 3}
          className="py-1.5 px-2 text-center font-bold text-sm text-gray-800 dark:text-gray-100"
        >
          {row.label}
        </td>
        {row.dateCell !== undefined && (
          <>
            <td className="py-1.5 px-2 text-center text-xs font-semibold text-gray-800 dark:text-gray-100">
              {row.dateCell}
            </td>
            <td />
          </>
        )}
      </tr>
    );
  }
  return (
    <tr
      className="border-b border-gray-200 dark:border-gray-700"
      data-testid={testIdPrefix && row.number ? `${testIdPrefix}${row.number}` : undefined}
    >
      <td className="py-1.5 px-2 text-center w-10 font-semibold tabular-nums text-violet-700 dark:text-violet-300">
        {row.number}
      </td>
      <td
        colSpan={dateColumn && row.dateCell === undefined ? 2 : undefined}
        className="py-1.5 px-2 text-sm text-gray-900 dark:text-gray-100"
      >
        <span>{row.label}</span>
        {row.formula && row.display !== "rate" && (
          <span className="ml-1 text-micro text-gray-600 dark:text-gray-400">
            ({<FormulaText value={row.formula} />})
          </span>
        )}
      </td>
      {row.dateCell !== undefined && <td className="py-1.5 px-2 text-center text-xs">{row.dateCell}</td>}
      {/* 금액 칸: 고정폭(font-mono) + tabular-nums + 우측정렬 → 천·백만·십억 콤마 세로 정렬 */}
      <td className="py-1.5 px-2 text-right font-mono tabular-nums whitespace-nowrap">
        {row.display === "rate" ? (
          <span className="font-bold text-violet-700 dark:text-violet-300">
            {<FormulaText value={row.formula} />}
          </span>
        ) : row.display === "dash" ? (
          <span className="text-gray-600 dark:text-gray-400">—</span>
        ) : (
          <span className="text-gray-900 dark:text-gray-100">
            {formatAmount(row.amount)}
          </span>
        )}
      </td>
    </tr>
  );
}

export function BesshiColumn({
  rows,
  testIdPrefix,
}: {
  rows: FilingFormRow[];
  testIdPrefix?: string;
}) {
  const dateColumn = rows.some((r) => r.dateCell !== undefined);
  return (
    // 인쇄에서는 표를 감싼 div가 grid 항목이 된다 — 표가 grid의 직접 자식이면 쪽이 갈릴 때 되풀이되는 머리글 높이가
    // 격자 높이에 안 들어가 끝줄이 테두리 밖으로 나온다. 화면(contents)에서는 표가 그대로 grid 항목이다.
    <div className="contents print:block">
      <table className="w-full text-sm border-r border-gray-300 dark:border-gray-700 [:last-child>&]:border-r-0">
        <thead className="border-b-2 border-gray-400 dark:border-gray-600">
          <tr className="text-xs text-gray-600 dark:text-gray-400">
            <th className="py-1.5 px-2 text-center font-semibold w-10">번호</th>
            <th colSpan={dateColumn ? 2 : undefined} className="py-1.5 px-2 text-left font-semibold">구분</th>
            <th className="py-1.5 px-2 text-right font-semibold">금액</th>
          </tr>
        </thead>
        <tbody>
          {rows.map((row, i) => (
            <BesshiRow
              key={`${row.number}-${row.label}-${i}`}
              row={row}
              testIdPrefix={testIdPrefix}
              dateColumn={dateColumn}
            />
          ))}
        </tbody>
      </table>
    </div>
  );
}
