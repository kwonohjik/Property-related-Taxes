"use client";

/**
 * PayablePvDialog — 부채 평가차액 행의 상증법 평가액 방식 (상증령 §58② 입회금·보증금 등 채무가액, 2010.2.18.~)
 *
 *   직접 입력(manual)    : 5년 이내 — 원본 + 미지급이자를 표의 평가액 칸에 직접 입력(상증칙 §18의2②2호)
 *   장기 현가할인        : 연도별 상환금액(원본 + 이자상당액) ÷ (1+적정할인율)ⁿ 합계(§18의2②1호·§18의3)
 *   시설물이용권 5년 간주: 회수기간 미정 입회금·보증금 → 평가기준일부터 5년 뒤 1회 상환으로 보고 할인(1호 후단)
 *
 * 입력은 행에 바로 쓴다(초안 상태 없음). 평가액은 엔진 `evaluatePayablePV`가 도출하고 표는 읽기 전용으로 보인다.
 */

import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { CurrencyInput, parseAmount } from "@/components/calc/inputs/CurrencyInput";
import { FieldCard } from "@/components/calc/inputs/FieldCard";
import { RadioCardGroup } from "@/components/calc/inputs/RadioCardGroup";
import { ToneCard } from "@/components/calc/shared/ToneCard";
import { PvScheduleFields } from "@/components/calc/shared/PvScheduleFields";
import type { EvaluationDeltaRow } from "@/lib/tax-engine/property-valuation/evaluation-delta";
import {
  evaluatePayablePV,
  PAYABLE_BEFORE_START_MESSAGE,
  PAYABLE_NO_DATE_MESSAGE,
  type PayableValuationMethod,
} from "@/lib/tax-engine/property-valuation-payable";
import { PayablePvBreakdown } from "./PayablePvBreakdownCard";

export interface PayablePvDialogProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  row: EvaluationDeltaRow;
  /** 평가기준일(입력 → 상속개시일·증여일) */
  evaluationDate?: Date | string;
  onChange: (patch: Partial<EvaluationDeltaRow>) => void;
}

export function PayablePvDialog({ open, onOpenChange, row, evaluationDate, onChange }: PayablePvDialogProps) {
  const method: PayableValuationMethod = row.valuationMethod ?? "manual";
  const schedule = row.payableSchedule ?? [];
  // 시행일·평가기준일 판정은 엔진과 같은 함수(현가 방식이 아니어도 날짜 상태만 본다)
  const dateStatus = evaluatePayablePV({ valuationMethod: "deemed_5y" }, evaluationDate).status;
  const pvBlocked = dateStatus === "before_start" || dateStatus === "no_date";
  const blockedReason = dateStatus === "no_date" ? PAYABLE_NO_DATE_MESSAGE : PAYABLE_BEFORE_START_MESSAGE;

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="max-w-xl max-h-[85vh] overflow-y-auto" data-testid={`payable-pv-dialog-${row.rowId}`}>
        <DialogHeader>
          <DialogTitle>부채 평가액 — {row.accountName || "계정과목 미입력"}</DialogTitle>
          <DialogDescription>
            입회금·보증금 등 채무는 상환기간이 5년을 넘으면 현재가치로 할인해 평가합니다 (상증령 §58②, 2010.2.18. 이후
            상속·증여분).
          </DialogDescription>
        </DialogHeader>

        <div className="space-y-3">
          <RadioCardGroup<PayableValuationMethod>
            name={`payable-method-${row.rowId}`}
            value={method}
            onChange={(v) => onChange({ valuationMethod: v })}
            tone="amber"
            aria-label="부채 평가액 방식"
            data-testid={`payable-method-${row.rowId}`}
            options={[
              {
                value: "manual",
                label: "직접 입력",
                description: "상환기간 5년 이내 — 원본 + 평가기준일까지 미지급이자를 표의 평가액 칸에 입력",
                testId: `payable-method-${row.rowId}-manual`,
              },
              {
                value: "pv_schedule",
                label: "장기 현가할인",
                description: "상환기간 5년 초과 — 연도별 상환금액을 적정할인율로 할인한 합계",
                disabled: pvBlocked && method !== "pv_schedule",
                hint: pvBlocked ? blockedReason : undefined,
                testId: `payable-method-${row.rowId}-pv_schedule`,
              },
              {
                value: "deemed_5y",
                label: "시설물이용권 입회금·보증금 — 상환기간 미정 (5년 간주)",
                description: "골프장·콘도 등 회원 입회금·보증금으로 반환 기한이 정해지지 않았으면 평가기준일부터 5년 뒤 상환으로 봅니다",
                disabled: pvBlocked && method !== "deemed_5y",
                hint: pvBlocked ? blockedReason : undefined,
                testId: `payable-method-${row.rowId}-deemed_5y`,
              },
            ]}
          />

          {method !== "manual" && pvBlocked && (
            <ToneCard tone="rose">
              <p role="alert" className="text-xs" data-testid={`payable-blocked-${row.rowId}`}>
                {blockedReason}
              </p>
            </ToneCard>
          )}

          {method === "deemed_5y" && (
            <FieldCard label="입회금·보증금 원본 가액" unit="원" hint="평가기준일 현재 반환할 입회금·보증금 원본">
              <CurrencyInput
                label="입회금·보증금 원본 가액"
                value={row.payablePrincipal ? String(row.payablePrincipal) : ""}
                onChange={(v) => onChange({ payablePrincipal: parseAmount(v) || undefined })}
                hideLabel
                hideUnit
                data-testid={`payable-principal-${row.rowId}`}
              />
            </FieldCard>
          )}

          {method === "pv_schedule" && (
            <div className="space-y-2">
              <PvScheduleFields
                rows={schedule.map((s) => ({ date: s.repayDate, amount: s.amount }))}
                onUpdate={(idx, p) =>
                  onChange({
                    payableSchedule: schedule.map((s, i) =>
                      i === idx
                        ? {
                            repayDate: p.date !== undefined ? p.date : s.repayDate,
                            amount: p.amount !== undefined ? p.amount : s.amount,
                          }
                        : s,
                    ),
                  })
                }
                onAdd={() => onChange({ payableSchedule: [...schedule, { repayDate: "", amount: 0 }] })}
                onRemove={(idx) => onChange({ payableSchedule: schedule.filter((_, i) => i !== idx) })}
                testIdPrefix="payable"
                title="연도별 상환 스케줄 (원본 + 이자상당액)"
                amountLabel="상환금액"
                addLabel="+ 상환 연도 추가"
              />
            </div>
          )}

          {method !== "manual" && !pvBlocked && <PayablePvBreakdown row={row} evaluationDate={evaluationDate} />}
        </div>
      </DialogContent>
    </Dialog>
  );
}
