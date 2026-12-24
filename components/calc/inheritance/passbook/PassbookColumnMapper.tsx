"use client";

/** 머리글을 알아보지 못했거나 잘못 읽은 표 — 사용자가 열의 뜻을 직접 고른다. 자동으로 읽은 열·단위가 있으면 거기서 시작한다 */
import { useState } from "react";
import { Button } from "@/components/ui/button";
import { detectColumns, detectUnit, mapFromRoles, rolesFromMap, type ColumnRole } from "@/lib/bank-statement/detect-columns";
import type { ColumnMap, StatementTable } from "@/lib/bank-statement/types";

const ROLES: [ColumnRole | "", string][] = [
  ["", "안 씀"],
  ["date", "날짜"],
  ["time", "시각"],
  ["withdrawal", "출금"],
  ["deposit", "입금"],
  ["amount", "금액(입출금 한 열)"],
  ["type", "입출금 구분"],
  ["balance", "잔액"],
  ["memo", "적요"],
];
const UNITS = [
  [1, "원"],
  [1_000, "천원"],
  [1_000_000, "백만원"],
] as const;
const SELECT = "rounded-md border border-input bg-background px-1.5 py-1 text-xs";

export function PassbookColumnMapper({ table, onSubmit }: { table: StatementTable; onSubmit: (map: ColumnMap) => void }) {
  const width = Math.max(...table.rows.map((r) => r.length));
  const [initial] = useState(() => detectColumns(table.rows, table.defaultUnit));
  const [roles, setRoles] = useState<(ColumnRole | null)[]>(() => (initial ? rolesFromMap(initial, width) : Array(width).fill(null)));
  const [unit, setUnit] = useState<number>(() => initial?.unit ?? detectUnit(table.rows, 60, table.defaultUnit));
  const map = mapFromRoles(roles, unit);
  const preview = table.rows.filter((r) => r.some(Boolean)).slice(0, 12);

  return (
    <div className="space-y-2" data-testid={`passbook-map-${table.key}`}>
      <p className="text-xs">
        「{table.source}」의 {initial ? "열을 다시 고르세요." : "머리글을 알아보지 못했습니다."} 날짜 하나와 출금·입금(한 열이면 금액과 구분)을 고르세요.
        잔액을 고르면 읽은 값이 맞는지 검산합니다. 통장이 나란히 있으면 통장마다 잔액 열까지 고르세요.
      </p>
      <div className="overflow-x-auto rounded-md border border-border">
        <table className="text-xs">
          <thead>
            <tr>
              {roles.map((role, c) => (
                <th key={c} className="border-b border-border p-1">
                  <select
                    aria-label={`${c + 1}번째 열`}
                    className={SELECT}
                    value={role ?? ""}
                    onChange={(e) => setRoles((prev) => prev.map((r, i) => (i === c ? ((e.target.value || null) as ColumnRole | null) : r)))}
                  >
                    {ROLES.map(([v, label]) => (
                      <option key={v} value={v}>{label}</option>
                    ))}
                  </select>
                </th>
              ))}
            </tr>
          </thead>
          <tbody>
            {preview.map((row, r) => (
              <tr key={r} className="border-b border-border">
                {roles.map((_, c) => (
                  <td key={c} className="whitespace-nowrap px-2 py-1">{row[c]}</td>
                ))}
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      <div className="flex flex-wrap items-center gap-3">
        <label className="flex items-center gap-1.5 text-xs">
          금액 단위
          <select className={SELECT} value={unit} onChange={(e) => setUnit(Number(e.target.value))}>
            {UNITS.map(([v, label]) => (
              <option key={v} value={v}>{label}</option>
            ))}
          </select>
        </label>
        <Button
          type="button"
          size="sm"
          disabled={!map}
          onClick={() => map && onSubmit(map)}
        >
          이 열로 읽기
        </Button>
      </div>
    </div>
  );
}
