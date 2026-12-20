"use client";

import { DateInput } from "@/components/ui/date-input";
import type { NblBusinessUsePeriod } from "@/lib/stores/calc-wizard-store";

export interface BusinessUsePeriodsInputProps {
  periods: NblBusinessUsePeriod[];
  onChange: (periods: NblBusinessUsePeriod[]) => void;
  label?: string;
  /** 검증 오류 → 입력칸 이동 앵커 접두 — 행의 날짜칸이 `${fieldPrefix}.${i}.startDate`·`.endDate`가 된다 */
  fieldPrefix?: string;
  /**
   * 「+ 기간 추가」 행의 기본 사용 형태(표시용 메모 — 엔진은 읽지 않는다). 기본 「자경」은 농지용이라 별장 화면에서는
   * 「별장 사용」을 넘긴다(NBL2611-V8-VL08).
   */
  defaultUsageType?: string;
}

export function BusinessUsePeriodsInput({
  periods,
  onChange,
  label = "사업용 사용기간",
  fieldPrefix,
  defaultUsageType = "자경",
}: BusinessUsePeriodsInputProps) {
  function addPeriod() {
    onChange([...periods, { startDate: "", endDate: "", usageType: defaultUsageType }]);
  }

  function removePeriod(i: number) {
    onChange(periods.filter((_, idx) => idx !== i));
  }

  function updatePeriod(i: number, patch: Partial<NblBusinessUsePeriod>) {
    onChange(periods.map((p, idx) => (idx === i ? { ...p, ...patch } : p)));
  }

  return (
    <div className="space-y-2">
      {periods.length === 0 && (
        <p className="text-xs text-muted-foreground">등록된 기간이 없습니다.</p>
      )}
      {periods.map((p, i) => (
        <div
          key={i}
          className="grid grid-cols-1 sm:grid-cols-[1fr_1fr_1fr_auto] gap-2 items-end rounded-md border px-3 py-2 bg-muted/30"
        >
          <div className="space-y-1">
            <label className="block text-xs text-muted-foreground">시작일</label>
            <DateInput value={p.startDate} onChange={(v) => updatePeriod(i, { startDate: v })} data-field={fieldPrefix ? `${fieldPrefix}.${i}.startDate` : undefined} />
          </div>
          <div className="space-y-1">
            <label className="block text-xs text-muted-foreground">종료일 (이 날까지 셉니다)</label>
            <DateInput value={p.endDate} onChange={(v) => updatePeriod(i, { endDate: v })} data-field={fieldPrefix ? `${fieldPrefix}.${i}.endDate` : undefined} />
          </div>
          <div className="space-y-1">
            <label className="block text-xs text-muted-foreground">사용 형태</label>
            <input
              type="text"
              value={p.usageType}
              onChange={(e) => updatePeriod(i, { usageType: e.target.value })}
              placeholder={defaultUsageType}
              className="w-full rounded-md border border-input bg-background px-2 py-1.5 text-sm focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
            />
          </div>
          <button
            type="button"
            onClick={() => removePeriod(i)}
            className="text-xs text-destructive hover:text-destructive/80 px-2 py-1.5 rounded border border-destructive/30 hover:bg-destructive/10 transition-colors"
            aria-label={`${label} ${i + 1}번 삭제`}
          >
            삭제
          </button>
        </div>
      ))}
      <button
        type="button"
        onClick={addPeriod}
        className="text-xs text-primary hover:text-primary/80 px-3 py-1.5 rounded border border-primary/30 hover:bg-primary/10 transition-colors"
      >
        + 기간 추가
      </button>
    </div>
  );
}
