"use client";

/** 계정 계산 산출근거 — 모달·표 아래 카드 공용. 값은 엔진 `evaluateAccountCalc` 한 곳에서 나온다. */

import { ToneCard } from "@/components/calc/shared/ToneCard";
import { evaluateAccountCalc } from "@/lib/tax-engine/property-valuation/account-valuation";
import type { EvaluationDeltaRow } from "@/lib/tax-engine/property-valuation/evaluation-delta";
import { ACCOUNT_CALC_LABEL } from "./account-calc-options";

const fmt = (n: number) => (n < 0 ? `△${Math.abs(n).toLocaleString("ko-KR")}` : n.toLocaleString("ko-KR"));

export function AccountCalcBreakdown({ row, evaluationDate, testId }: { row: EvaluationDeltaRow; evaluationDate?: Date | string; testId?: string }) {
  if (!row.calc) return null;
  const out = evaluateAccountCalc(row.calc, evaluationDate);
  if (out.status !== "computed") return null;
  return (
    <div className="space-y-1 text-xs">
      <ul className="space-y-0.5">
        {out.lines.map((l, i) => (
          <li key={i} className="flex justify-between gap-2">
            <span>{l.label}</span>
            <span className="font-mono tabular-nums whitespace-nowrap">{fmt(l.amount)}원</span>
          </li>
        ))}
      </ul>
      <p className="flex justify-between gap-2 border-t border-emerald-200 pt-1 font-semibold dark:border-emerald-800">
        <span>상증법 평가액 ({out.lawRef})</span>
        <span className="font-mono tabular-nums whitespace-nowrap" data-testid={testId}>
          {fmt(out.value)}원
        </span>
      </p>
    </div>
  );
}

export function AccountCalcBreakdownCard({ rows, evaluationDate }: { rows: EvaluationDeltaRow[]; evaluationDate?: Date | string }) {
  const computed = rows.filter((r) => r.calc && evaluateAccountCalc(r.calc, evaluationDate).status === "computed");
  if (computed.length === 0) return null;
  return (
    <ToneCard tone="emerald" title="계정과목별 평가액 산출근거">
      <div className="space-y-3" data-testid="delta-calc-breakdown-card">
        {computed.map((r) => (
          <div key={r.rowId} className="space-y-1">
            <p className="text-xs font-semibold text-emerald-900 dark:text-emerald-200">
              {r.accountName || "계정과목 미입력"} — {ACCOUNT_CALC_LABEL[r.calc!.kind]}
            </p>
            <AccountCalcBreakdown row={r} evaluationDate={evaluationDate} />
          </div>
        ))}
      </div>
    </ToneCard>
  );
}
