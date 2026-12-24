"use client";

/**
 * 평가차액 자산 행 — 평가 방법(D-10) + §55① 후단 장부가액 하한 입력(PR-0b).
 *
 * 순서는 엔진 순서를 따른다: 평가 방법 → (보충적이면) §55① 장부가액 → 정당한 사유 → 적용액(엔진 도출값, 읽기 전용).
 * 적용액·차액은 부모가 넘긴 `resolvedRow`(엔진 `resolveEvaluationDelta`의 행)만 읽는다 — 여기서 하한을 다시 계산하지 않는다.
 * 문제 표시는 ⑧·⑫와 같은 leaf(`bookFloorIssue`)·같은 문구다.
 *
 * 설계: docs/02-design/features/unlisted-stock-pdf-auto-valuation.ui.design.md §2
 */

import { CurrencyInput, parseAmount } from "@/components/calc/inputs/CurrencyInput";
import { RadioCardGroup } from "@/components/calc/inputs/RadioCardGroup";
import { ToneCard } from "@/components/calc/shared/ToneCard";
import { Button } from "@/components/ui/button";
import { bookFloorIssue } from "@/lib/calc/book-floor-validate";
import type { AssetValuationBasis } from "@/lib/tax-engine/property-valuation/evaluation-delta";
import type { BookFloorJustification } from "@/lib/tax-engine/property-valuation/evaluation-delta";
import type { EvaluationDeltaRow } from "@/lib/tax-engine/property-valuation/evaluation-delta";
import type { EvaluationDeltaResultRow } from "@/lib/tax-engine/property-valuation/evaluation-delta";
import { effectiveAssetBasis } from "@/lib/tax-engine/property-valuation/evaluation-delta";
import { hasSection55BookFloorRule } from "@/lib/tax-engine/property-valuation/section-55-book-floor-era";
import { parseISO } from "@/lib/tax-engine/utc-date";
import { NO_FLOOR_REASON } from "./account-calc/account-calc-options";

const BASIS_OPTIONS: { value: Exclude<AssetValuationBasis, "unset">; label: string }[] = [
  { value: "supplementary", label: "보충적 §60③·§66" },
  { value: "market", label: "시가" },
  { value: "other", label: "기타" },
];
const JUSTIFICATION_OPTIONS: { value: BookFloorJustification; label: string }[] = [
  { value: "justified", label: "있음" },
  { value: "not_justified", label: "없음" },
];

function toISO(v: Date | string | undefined): string | undefined {
  if (v == null || v === "") return undefined;
  const d = v instanceof Date ? v : parseISO(v);
  return Number.isNaN(d.getTime()) ? undefined : d.toISOString().slice(0, 10);
}

export interface BookFloorRowFieldsProps {
  row: EvaluationDeltaRow;
  /** 엔진 `resolveEvaluationDelta().assetRows`의 같은 행 — 적용액 단일 출처 */
  resolvedRow: EvaluationDeltaResultRow | undefined;
  evaluationDate?: Date | string;
  onPatch: (patch: Partial<EvaluationDeltaRow>) => void;
}

export function BookFloorRowFields({ row, resolvedRow, evaluationDate, onPatch }: BookFloorRowFieldsProps) {
  const iso = toISO(evaluationDate);
  const ruleInForce = hasSection55BookFloorRule(iso ? parseISO(iso) : undefined);
  const issue = bookFloorIssue(row, iso);
  const basis = effectiveAssetBasis(row);
  // 계정 계산 행의 하한 적용 전 평가액(도출값). 직접 입력 행은 입력값과 같다
  const evaluationAmount = resolvedRow?.enteredEvaluationAmount ?? resolvedRow?.evaluationAmount ?? row.evaluationAmount;
  const floor = row.bookFloor?.statutoryBookAmount;

  function selectBasis(next: Exclude<AssetValuationBasis, "unset">) {
    // 보충적이 아니면 하한 입력을 함께 지운다 — 숨은 칸에 값이 남지 않게
    onPatch(next === "supplementary" ? { assetValuationBasis: next, bookFloor: row.bookFloor ?? {} } : { assetValuationBasis: next, bookFloor: undefined });
  }

  return (
    <div className="space-y-1.5 pl-1" data-testid={`delta-floor-${row.rowId}`}>
      {row.calc && NO_FLOOR_REASON[row.calc.kind] && (
        <p className="text-micro text-sky-800 dark:text-sky-200" data-testid={`delta-calc-nofloor-${row.rowId}`}>
          {NO_FLOOR_REASON[row.calc.kind]}
        </p>
      )}
      {!row.calc && (
      <div className="flex flex-wrap items-center gap-2">
        <span className="text-caption text-sky-800 dark:text-sky-200">평가 방법</span>
        <RadioCardGroup<Exclude<AssetValuationBasis, "unset">>
          name={`delta-basis-${row.rowId}`}
          layout="inline"
          tone="sky"
          aria-label="평가 방법"
          value={basis === "supplementary" || basis === "market" || basis === "other" ? basis : ""}
          onChange={selectBasis}
          options={BASIS_OPTIONS.map((o) => ({ ...o, testId: `delta-basis-${row.rowId}-${o.value}` }))}
        />
      </div>
      )}
      {basis === undefined && (
        <p className="text-micro text-slate-600 dark:text-slate-400" data-testid={`delta-basis-legacy-${row.rowId}`}>
          평가 방법 미지정(이전 입력) — 장부가액 하한 없이 계산합니다. 보충적 평가 자산이면 「보충적」을 고르세요.
        </p>
      )}

      {basis === "supplementary" && ruleInForce && (
        <div className="space-y-1.5 rounded border border-amber-200 bg-amber-50/50 p-2 dark:border-amber-800 dark:bg-amber-950/30">
          <p className="text-micro text-amber-800 dark:text-amber-200">
            평가액이 §55① 장부가액보다 작으면 정당한 사유가 있을 때만 평가액을 씁니다 (상증령 §55① 후단)
          </p>
          <div className="flex items-end gap-2">
            <div className="min-w-0 flex-1">
              <CurrencyInput
                label="§55① 장부가액"
                value={floor === undefined ? "" : String(floor)}
                onChange={(v) =>
                  onPatch({ bookFloor: { ...row.bookFloor, statutoryBookAmount: v.trim() === "" ? undefined : parseAmount(v) } })
                }
                hint="취득가액에서 감가상각누계액을 뺀 금액입니다(감가상각 대상이 아니면 취득가액). 재무상태표 금액이 아닙니다(대법원 2024두41069). 상각부인액이 있는 자산은 회계상·세무상 누계 중 무엇을 쓰는지 근거가 확인되지 않았습니다."
                hideUnit
                data-testid={`delta-floor-statutory-book-${row.rowId}`}
              />
            </div>
            <Button
              type="button"
              variant="outline"
              size="xs"
              data-testid={`delta-floor-copy-book-${row.rowId}`}
              onClick={() => onPatch({ bookFloor: { ...row.bookFloor, statutoryBookAmount: row.bookAmount } })}
            >
              재무상태표 금액과 같음
            </Button>
          </div>
          <div className="flex flex-wrap items-center gap-2">
            <span className="text-caption text-amber-900 dark:text-amber-200">장부가액보다 적은 정당한 사유</span>
            <RadioCardGroup<BookFloorJustification>
              name={`delta-floor-reason-${row.rowId}`}
              layout="inline"
              tone="amber"
              aria-label="장부가액보다 적은 정당한 사유"
              value={row.bookFloor?.justification ?? ""}
              onChange={(justification) => onPatch({ bookFloor: { ...row.bookFloor, justification } })}
              options={JUSTIFICATION_OPTIONS.map((o) => ({ ...o, testId: `delta-floor-reason-${row.rowId}-${o.value}` }))}
            />
          </div>
          {floor !== undefined && evaluationAmount >= floor && (
            <p className="text-micro text-amber-800 dark:text-amber-200">
              평가액이 장부가액 이상이면 사유와 관계없이 평가액을 씁니다.
            </p>
          )}
          {resolvedRow?.bookFloorApplied && (
            <div
              className="rounded border border-amber-300 bg-amber-50 px-3 py-2 text-xs font-mono tabular-nums text-right text-amber-900 dark:border-amber-700 dark:bg-amber-950/40 dark:text-amber-200"
              data-testid={`delta-floor-applied-${row.rowId}`}
            >
              적용액 {resolvedRow.evaluationAmount.toLocaleString("ko-KR")}원 — 장부가액 하한 적용({row.calc ? "계산" : "입력"} 평가액{" "}
              {(resolvedRow.enteredEvaluationAmount ?? 0).toLocaleString("ko-KR")}원)
            </div>
          )}
        </div>
      )}

      {issue && (
        <ToneCard tone="rose" className="py-2">
          <p data-testid={`delta-floor-error-${row.rowId}`} role="alert" className="text-caption">
            {issue.message}
          </p>
        </ToneCard>
      )}
    </div>
  );
}
