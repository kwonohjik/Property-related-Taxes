"use client";

/** §78⑨1호 결과 — 상증칙 별지 제25호의4서식 1번 표의 배열(해당 사업연도 → 4년 전 → 5년 평균) */

import { formatKRW } from "@/components/calc/inputs/CurrencyInput";
import { cn } from "@/lib/utils";
import { PRINT_LANDSCAPE_SHEET } from "@/lib/print/landscape-sheet";
import type { OperatingIncomeClauseResult } from "@/lib/tax-engine/types/public-interest-post-mgmt.types";

interface Column {
  key: string;
  title: string;
  sub: string;
  income: number;
  excluded: number;
  threshold: number;
  used: number;
  diff: string;
}

function diffText(shortfall: number, surplus: number): string {
  if (shortfall > 0) return `부족 ${formatKRW(shortfall)}`;
  return surplus > 0 ? `초과 ${formatKRW(surplus)}` : "0";
}

function columnsOf(r: OperatingIncomeClauseResult): Column[] {
  const rows = r.fiveYear ? [...r.fiveYear.rows].reverse() : [r];
  const columns: Column[] = rows.map((row, i) => ({
    key: i === 0 ? "current" : `prior${i}`,
    title: i === 0 ? "해당 사업연도" : `${i}년 전`,
    sub: `${row.incomeYearStart} 개시 · ${row.usePercent}%`,
    income: row.income,
    excluded: row.excluded,
    threshold: row.threshold,
    used: row.used,
    diff: diffText(row.threshold - row.used, row.used - row.threshold),
  }));
  if (r.fiveYear) {
    const { thresholdTotal, usedTotal, averageShortfall } = r.fiveYear;
    columns.push({
      key: "avg",
      title: "5년 평균",
      sub: "",
      income: Math.floor(r.fiveYear.rows.reduce((sum, row) => sum + row.income, 0) / 5),
      excluded: Math.floor(r.fiveYear.rows.reduce((sum, row) => sum + row.excluded, 0) / 5),
      threshold: Math.floor(thresholdTotal / 5),
      used: Math.floor(usedTotal / 5),
      diff: diffText(averageShortfall, Math.floor((usedTotal - thresholdTotal) / 5)),
    });
  }
  return columns;
}

function basisText(r: OperatingIncomeClauseResult): string {
  if (!r.fiveYear) return r.shortfall > 0 ? "해당 사업연도 미달액" : "해당 사업연도 기준을 채웠습니다 — 위반이 아닙니다";
  if (r.basis === "current") return "해당 사업연도와 5년 평균이 모두 미달 — 작은 금액인 해당 사업연도 미달액";
  if (r.basis === "fiveYearAverage") return "해당 사업연도와 5년 평균이 모두 미달 — 작은 금액인 5년 평균 미달액";
  return r.currentShortfall === 0
    ? "해당 사업연도 기준을 채웠습니다 — 위반이 아닙니다"
    : "5년 평균 미달액이 없습니다 — 위반이 아닙니다";
}

const LINES: { key: "income" | "excluded" | "threshold" | "used" | "diff"; label: string }[] = [
  { key: "income", label: "① 운용소득" },
  { key: "excluded", label: "①에서 뺀 금액 (§38⑨)" },
  { key: "threshold", label: "② 사용기준금액" },
  { key: "used", label: "③ 1년 내 사용실적" },
  { key: "diff", label: "④ 과부족액" },
];

export function OperatingIncomeResultTable({ result }: { result: OperatingIncomeClauseResult }) {
  const columns = columnsOf(result);
  const hasExclusion = columns.some((c) => c.excluded > 0);
  const lines = LINES.filter((l) => l.key !== "excluded" || hasExclusion);
  return (
    // 5년 평균 표(7열·자연폭 약 880px)는 A4 세로에 안 들어가 가로 쪽에 인쇄한다(RO2612 r2-aux-results-01 · 결정 D1)
    <div className={cn("rounded-lg border border-border bg-card p-4 space-y-3", result.fiveYear && PRINT_LANDSCAPE_SHEET)}>
      <p className="text-sm font-semibold">운용소득 사용 명세 (상증칙 별지 제25호의4서식 1번 배열)</p>
      <div className="overflow-x-auto print:overflow-visible">
        <table className="w-full text-xs" data-testid="pn-op-table">
          <thead>
            <tr className="border-b border-border">
              {/* 인쇄에서는 머리·구분 칸을 접어(금액 칸은 nowrap 유지) 가로 미지원 브라우저의 세로 쪽에서도 표 폭을 줄인다 */}
              <th className="py-1.5 pr-3 text-left font-medium whitespace-nowrap print:whitespace-normal">구분</th>
              {columns.map((c) => (
                <th key={c.key} className="py-1.5 pl-3 text-right font-medium whitespace-nowrap print:whitespace-normal">
                  {c.title}
                  {c.sub && <span className="block font-normal text-muted-foreground">{c.sub}</span>}
                </th>
              ))}
            </tr>
          </thead>
          <tbody>
            {lines.map((line) => (
              <tr key={line.key} className="border-b border-border">
                <td className="py-1.5 pr-3 whitespace-nowrap print:whitespace-normal">{line.label}</td>
                {columns.map((c) => (
                  <td key={c.key} className="py-1.5 pl-3 text-right font-mono tabular-nums whitespace-nowrap" data-testid={`pn-op-cell-${c.key}-${line.key}`}>
                    {line.key === "diff" ? c.diff : formatKRW(c[line.key])}
                  </td>
                ))}
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      <p className="text-caption text-muted-foreground">
        사업연도 날짜는 운용소득이 발생한 사업연도의 개시일입니다.
        {result.fiveYear && " 평균 열은 원 미만을 버리므로 ③ − ②와 ④가 1원 다를 수 있습니다."}
      </p>
      <dl className="space-y-1 text-sm">
        {result.fiveYear && (
          <>
            <div className="flex justify-between gap-3">
              <dt>해당 사업연도 미달액</dt>
              <dd className="font-mono tabular-nums whitespace-nowrap">{formatKRW(result.currentShortfall)}</dd>
            </div>
            <div className="flex justify-between gap-3">
              <dt>5년 평균 미달액</dt>
              <dd className="font-mono tabular-nums whitespace-nowrap">{formatKRW(result.fiveYear.averageShortfall)}</dd>
            </div>
          </>
        )}
        <div className="flex justify-between gap-3" data-testid="pn-op-applied">
          <dt>기준미달사용액 — {basisText(result)}</dt>
          <dd className="font-mono tabular-nums whitespace-nowrap">{formatKRW(result.shortfall)}</dd>
        </div>
        <div className="flex justify-between gap-3">
          <dt>1호 가산세 (기준미달사용액의 10%)</dt>
          <dd className="font-mono tabular-nums whitespace-nowrap">{formatKRW(result.penalty)}</dd>
        </div>
        <div className="flex justify-between gap-3 font-semibold" data-testid="pn-op-carry">
          <dt>다음 사업연도 운용소득에 가산할 금액 (기준미달사용액 − 1호 가산세)</dt>
          <dd className="font-mono tabular-nums whitespace-nowrap">{formatKRW(result.carryForward)}</dd>
        </div>
      </dl>
    </div>
  );
}
