"use client";

/**
 * AccountCalcDialog — 평가차액 행의 계정과목별 상증법 평가액 계산.
 * 입력은 행의 `calc`에 바로 쓴다(초안 없음). 평가액은 엔진 `evaluateAccountCalc`가 도출하고 표는 읽기 전용으로 보인다.
 * 계획서: docs/00-pm/unlisted-eval-delta-account-methods.plan.md
 */

import { useState } from "react";
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { ConfirmDialog } from "@/components/ui/confirm-dialog";
import { FieldCard } from "@/components/calc/inputs/FieldCard";
import { ToneCard } from "@/components/calc/shared/ToneCard";
import { accountCalcIssue } from "@/lib/calc/account-calc-validate";
import { ASSET_CALC_KINDS, LIABILITY_CALC_KINDS } from "@/lib/tax-engine/property-valuation/account-valuation";
import type { AccountCalcKind } from "@/lib/tax-engine/property-valuation/account-valuation";
import type { EvaluationDeltaRow } from "@/lib/tax-engine/property-valuation/evaluation-delta";
import { parseISO } from "@/lib/tax-engine/utc-date";
import { AccountCalcBreakdown } from "./AccountCalcBreakdown";
import { AccountCalcFields } from "./AccountCalcFields";
import { ACCOUNT_CALC_LABEL, ACCOUNT_CALC_NOTE } from "./account-calc-options";

export interface AccountCalcDialogProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  row: EvaluationDeltaRow;
  evaluationDate?: Date | string;
  taxKind: "inheritance" | "gift";
  onChange: (patch: Partial<EvaluationDeltaRow>) => void;
}

function toISO(v: Date | string | undefined): string | undefined {
  if (v == null || v === "") return undefined;
  const d = v instanceof Date ? v : parseISO(v);
  return Number.isNaN(d.getTime()) ? undefined : d.toISOString().slice(0, 10);
}

export function AccountCalcDialog({ open, onOpenChange, row, evaluationDate, taxKind, onChange }: AccountCalcDialogProps) {
  const [confirmManual, setConfirmManual] = useState(false);
  const calc = row.calc;
  const iso = toISO(evaluationDate);
  const kinds: readonly AccountCalcKind[] = row.category === "asset" ? ASSET_CALC_KINDS : LIABILITY_CALC_KINDS;
  const issue = accountCalcIssue(row, iso);
  const note = calc && ACCOUNT_CALC_NOTE[calc.kind];

  function selectKind(kind: AccountCalcKind | "") {
    if (kind) return onChange({ calc: { ...calc, kind } });
    const hasInput = Object.entries(calc ?? {}).some(([k, v]) => k !== "kind" && v !== undefined);
    if (hasInput) setConfirmManual(true);
    else onChange({ calc: undefined });
  }

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="sm:max-w-2xl max-h-[85vh] overflow-y-auto" data-testid={`delta-calc-dialog-${row.rowId}`}>
        <DialogHeader>
          <DialogTitle>평가액 계산 — {row.accountName || "계정과목 미입력"}</DialogTitle>
          <DialogDescription>
            계정 종류를 고르면 상증법 평가액을 계산해 표의 평가액 칸에 넣습니다. 시가를 알면 「직접 입력」으로 시가를 넣습니다.
          </DialogDescription>
        </DialogHeader>
        <div className="space-y-3">
          <FieldCard label="계정 종류">
            <select
              aria-label="계정 종류"
              data-testid={`delta-calc-kind-${row.rowId}`}
              value={calc?.kind ?? ""}
              onChange={(e) => selectKind(e.target.value as AccountCalcKind | "")}
              className="w-full rounded-md border border-input bg-background px-3 py-2 text-sm"
            >
              <option value="">직접 입력</option>
              {kinds.map((k) => (
                <option key={k} value={k}>
                  {ACCOUNT_CALC_LABEL[k]}
                </option>
              ))}
            </select>
          </FieldCard>
          {note && (
            <ToneCard tone="amber" className="py-2">
              <p className="text-xs">{note}</p>
            </ToneCard>
          )}
          {calc && (
            <AccountCalcFields
              key={calc.kind}
              rowId={row.rowId}
              calc={calc}
              evaluationISO={iso}
              taxKind={taxKind}
              onPatch={(patch) => onChange({ calc: { ...calc, ...patch } })}
            />
          )}
          {issue ? (
            <ToneCard tone="rose" className="py-2">
              <p className="text-xs">{issue.message}</p>
            </ToneCard>
          ) : (
            <AccountCalcBreakdown row={row} evaluationDate={evaluationDate} testId={`delta-calc-value-${row.rowId}`} />
          )}
        </div>
        {/* 이 모달 «안»에 둔다 — 형제로 두면 닫힌 확인창이 바깥 모달의 중첩 열림 상태를 지워 Escape 한 번에 둘 다 닫힌다 */}
        <ConfirmDialog
          open={confirmManual}
          onOpenChange={setConfirmManual}
          title="계산 입력을 지울까요?"
          description={`이 행의 계산 입력이 지워지고 평가액 칸은 계산 전에 넣은 금액(${row.evaluationAmount.toLocaleString("ko-KR")}원)으로 돌아갑니다.`}
          confirmLabel="지우고 직접 입력"
          destructive
          onConfirm={() => onChange({ calc: undefined })}
        />
      </DialogContent>
    </Dialog>
  );
}
