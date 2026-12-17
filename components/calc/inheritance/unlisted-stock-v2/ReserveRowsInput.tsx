"use client";

/**
 * ReserveRowsInput — 순자산 ③ 법인세법상 유보금액 행 단위 입력 (PR-0c · D-8)
 *
 * 제50호(을) 과목별 기말잔액 + 처리(㉠/㉡/㉢/포함). 행이 있으면 ③ = 「포함」 행 합(엔진 `resolveCorpTaxReserved`),
 * 행이 없으면 순자산 표의 ③ 총액 칸을 쓴다. 합산은 엔진 함수를 그대로 읽는다(화면에 술어를 복제하지 않는다).
 * 근거: 「평가심의위원회 운영 규정」 별지 제4호 서식 부표3 제2쪽 작성방법 3.
 * 설계: docs/02-design/features/unlisted-stock-pdf-auto-valuation.ui.design.md §3
 */

import { useMemo, useState } from "react";
import { ToggleCard } from "@/components/calc/inputs/ToggleCard";
import { RadioCardGroup, type RadioCardOption } from "@/components/calc/inputs/RadioCardGroup";
import { CurrencyInput, parseAmount } from "@/components/calc/inputs/CurrencyInput";
import { ToneCard } from "@/components/calc/shared/ToneCard";
import { ConfirmDialog } from "@/components/ui/confirm-dialog";
import {
  CORP_TAX_RESERVED_ROWS_MAX,
  resolveCorpTaxReserved,
  type CorpTaxReservedRow,
  type CorpTaxReservedTreatment,
} from "@/lib/tax-engine/property-valuation/corp-tax-reserved";
import { corpTaxReservedRowsIssue } from "@/lib/calc/corp-tax-reserved-validate";
import type { UnlistedNetAssetCalculation } from "@/lib/tax-engine/types/unlisted-stock-valuation.types";

const TREATMENT_OPTIONS: RadioCardOption<CorpTaxReservedTreatment>[] = [
  { value: "excluded_insurance_reserve", label: "㉠ 뺌 · 보험 책임준비금 등", description: "보험업법 책임준비금·비상위험준비금 부인 유보" },
  { value: "excluded_allowance", label: "㉡ 뺌 · 제충당금·제준비금", description: "제충당금·제준비금 부인 유보" },
  { value: "excluded_valued_asset", label: "㉢ 뺌 · 상증령으로 평가한 자산", description: "상증령으로 평가한 자산의 가액에 포함된 부인 유보" },
  { value: "included", label: "포함 · 그 밖의 유보", description: "그 밖의 유보" },
];

function makeRow(): CorpTaxReservedRow {
  return {
    rowId:
      typeof crypto !== "undefined" && "randomUUID" in crypto
        ? crypto.randomUUID()
        : `reserve-${Date.now()}-${Math.random().toString(36).slice(2, 8)}`,
    accountName: "",
    endingBalance: 0,
  };
}

const won = (n: number) => `${n < 0 ? "△" : ""}${Math.abs(n).toLocaleString("ko-KR")}원`;

export interface ReserveRowsInputProps {
  netAssetValueRaw: UnlistedNetAssetCalculation;
  onChange: (next: UnlistedNetAssetCalculation) => void;
}

export function ReserveRowsInput({ netAssetValueRaw, onChange }: ReserveRowsInputProps) {
  const rows = useMemo(() => netAssetValueRaw.corpTaxReservedRows ?? [], [netAssetValueRaw.corpTaxReservedRows]);
  // 표시 상태는 데이터에서 파생한다(보험법인 토글 IG-059 선례) — 이력 채움으로 행이 들어와도 ON으로 보인다
  const [userOpened, setUserOpened] = useState(false);
  const [discardOpen, setDiscardOpen] = useState(false);
  const rowMode = rows.length > 0 || userOpened;
  const resolution = useMemo(() => resolveCorpTaxReserved(netAssetValueRaw), [netAssetValueRaw]);
  const issue = corpTaxReservedRowsIssue(rows);
  const hasRowData = rows.some((r) => r.accountName.trim() !== "" || r.endingBalance !== 0);

  function setRows(next: CorpTaxReservedRow[] | undefined) {
    onChange({ ...netAssetValueRaw, corpTaxReservedRows: next && next.length > 0 ? next : undefined });
  }
  function updateRow(rowId: string, patch: Partial<CorpTaxReservedRow>) {
    setRows(rows.map((r) => (r.rowId === rowId ? { ...r, ...patch } : r)));
  }

  function toggle(next: boolean) {
    if (!next && hasRowData) {
      setDiscardOpen(true);
      return;
    }
    setUserOpened(next);
    if (next && rows.length === 0) setRows([makeRow()]);
    // 빈 행뿐이면 확인 없이 정리 — 행 모드 전에 넣은 총액은 그대로 둔다
    else if (!next && rows.length > 0) setRows(undefined);
  }

  return (
    <>
      <ToggleCard
        tone="violet"
        title="③ 유보금액 행 단위 입력"
        description={
          rowMode
            ? "제50호(을) 과목별 기말잔액과 ③에서 빼는 유보인지를 입력"
            : "총액 직접 입력 중 (과목별로 입력하려면 토글 ON)"
        }
        checked={rowMode}
        onCheckedChange={toggle}
        variant="card"
        data-testid="reserve-rows-toggle"
      >
        <div className="space-y-2 rounded border border-violet-200 bg-violet-50/60 p-2 dark:bg-violet-950/40">
          <p className="text-caption text-violet-700 dark:text-violet-300">
            ㉠·㉡·㉢은 평가서 작성방법이 ③에서 빼라고 정한 유보입니다(「평가심의위원회 운영 규정」 별지 제4호 서식
            부표3 작성방법 3). 평가차액 행으로 다시 평가한 자산·예금의 유보는 ㉢입니다. 퇴직연금부담금처럼 ㉠~㉢에
            이름이 없는 과목은 근거가 확인되지 않았습니다.
          </p>
          <div className="flex items-center justify-between">
            <p className="text-caption font-semibold text-violet-800 dark:text-violet-200">
              유보 행 ({rows.length}/{CORP_TAX_RESERVED_ROWS_MAX})
            </p>
            <button
              type="button"
              data-testid="reserve-row-add"
              onClick={() => setRows([...rows, makeRow()])}
              disabled={rows.length >= CORP_TAX_RESERVED_ROWS_MAX}
              className="text-micro rounded bg-violet-700 text-white px-2 py-0.5 hover:bg-violet-800 disabled:bg-slate-300 disabled:cursor-not-allowed"
            >
              + 유보 행 추가
            </button>
          </div>
          {rows.length === 0 && (
            <p className="text-micro text-violet-700 py-1 text-center dark:text-violet-300">
              행이 없으면 위 ③ 총액 칸의 금액을 씁니다.
            </p>
          )}
          {rows.map((row) => (
            <div key={row.rowId} className="space-y-1 border-t border-violet-200 pt-1.5 first:border-t-0 first:pt-0">
              <div className="grid grid-cols-[1fr_1fr_auto] items-center gap-1.5">
                <input
                  type="text"
                  data-testid={`reserve-row-account-${row.rowId}`}
                  value={row.accountName}
                  onChange={(e) => updateRow(row.rowId, { accountName: e.target.value })}
                  placeholder="과목"
                  aria-label="과목"
                  className="h-8 rounded border border-input bg-background px-2 text-sm"
                />
                <CurrencyInput
                  label="기말잔액"
                  hideLabel
                  hideUnit
                  allowNegative
                  data-testid={`reserve-row-balance-${row.rowId}`}
                  value={String(row.endingBalance || "")}
                  onChange={(v) => updateRow(row.rowId, { endingBalance: parseAmount(v) })}
                  placeholder="기말잔액(△는 -)"
                />
                <button
                  type="button"
                  data-testid={`reserve-row-remove-${row.rowId}`}
                  onClick={() => setRows(rows.filter((r) => r.rowId !== row.rowId))}
                  aria-label="행 삭제"
                  className="text-caption text-rose-700 hover:text-rose-800 dark:text-rose-300 dark:hover:text-rose-200 px-1"
                >
                  ×
                </button>
              </div>
              <RadioCardGroup<CorpTaxReservedTreatment>
                name={`reserve-treatment-${row.rowId}`}
                aria-label="③에서 빼는 유보인가"
                layout="inline"
                tone="violet"
                value={row.treatment ?? ""}
                onChange={(treatment) => updateRow(row.rowId, { treatment })}
                options={TREATMENT_OPTIONS.map((o) => ({ ...o, testId: `reserve-row-treatment-${row.rowId}-${o.value}` }))}
              />
            </div>
          ))}
          {resolution.source === "rows" && (
            <p
              data-testid="reserve-rows-summary"
              className="text-caption font-semibold text-violet-900 dark:text-violet-200 font-mono tabular-nums"
            >
              행 합계 <span data-testid="reserve-rows-total">{won(resolution.rowsTotal)}</span> − 빼는 행(㉠·㉡·㉢){" "}
              <span data-testid="reserve-rows-excluded">{won(resolution.excludedTotal)}</span> = ③ 산입액{" "}
              <span data-testid="reserve-rows-amount">{won(resolution.amount)}</span>
            </p>
          )}
          {issue && (
            <ToneCard tone="rose" className="py-2">
              <p data-testid="reserve-rows-error" className="text-caption">
                {issue.index === undefined ? "" : `${issue.index + 1}번째 행: `}
                {issue.message}
              </p>
            </ToneCard>
          )}
        </div>
      </ToggleCard>

      <ConfirmDialog
        open={discardOpen}
        onOpenChange={setDiscardOpen}
        title="유보금액 행 입력을 폐기할까요?"
        description={`입력한 행 ${rows.length}개가 모두 삭제되고 총액 입력으로 돌아갑니다. 지금 계산된 ③ 산입액(${won(
          resolution.amount,
        )})이 총액 칸으로 이월됩니다. 행별로 고른 처리(㉠·㉡·㉢·포함)는 사라집니다.`}
        confirmLabel="삭제하고 총액 모드로"
        destructive
        onConfirm={() => {
          setUserOpened(false);
          // 행 비움과 총액 이월을 한 번에 쓴다(두 콜백 연달아 호출 금지 — U-11)
          onChange({ ...netAssetValueRaw, corpTaxReservedRows: undefined, corpTaxReservedAmount: resolution.amount });
        }}
      />
    </>
  );
}
