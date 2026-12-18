"use client";

/**
 * 양도소득세 신고서 양식 표 — 렌더 컴포넌트
 *
 * 계산 헬퍼·타입은 FilingFormTableHelpers.ts 로 분리 (800줄 정책).
 *
 * 신고서 양식에는 항목명과 값만 둔다(2026-12-18 사용자 요청). 종전 표 아래 「※」 각주(합산 참고 칸 안내)·구분기재 미입력 안내·
 * 「§159 채무비율 안분」 배지 tooltip은 뺐다 — 칸 주석은 상세명세서 「신고서 항목 주석」(`filing-annotations.ts`)이,
 * 구분기재 안분·부담부증여 취득가액 산식은 상세명세서 양도가액·취득가액 항목과 부담부증여 명세가 싣는다.
 */

import { cn } from "@/lib/utils";
import { TONE } from "@/components/calc/shared/tones";
import {
  type FilingFormTableProps,
  deriveColumns,
  buildRows,
} from "./FilingFormTableHelpers";
import { FilingFormGrid, isFilingGridPrintWide } from "./FilingFormGrid";
import { PRINT_LANDSCAPE_SHEET } from "@/lib/print/landscape-sheet";

export type { FilingFormTableProps as FilingFormTableProps };

export function FilingFormTable({
  result,
  formData,
  asset,
  transferPriceOverride,
  aggregate,
  onPrint,
  acquisitionDateLabel,
  acquisitionDateOverride,
  title = "신고서 양식",
  subtitle = "양도소득세 신고서 항목별 자산-분할 계산 내역",
  adopted,
  redevSubject,
  redevSettlementDirection,
}: FilingFormTableProps) {
  const { columns, mode } = deriveColumns(result, aggregate, redevSubject, redevSettlementDirection);
  const rows = buildRows(
    result,
    mode,
    formData,
    asset,
    transferPriceOverride,
    acquisitionDateLabel,
    acquisitionDateOverride,
    aggregate,
  );
  return (
    <div
      data-print-section="form-table"
      className={cn(
        "rounded-xl border-2 bg-white dark:bg-slate-900 overflow-hidden print:border print:border-black print:overflow-visible",
        // 열이 A4 세로 폭을 넘으면 가로 쪽에 인쇄한다(RO2612 F1 · 결정 D1) — 판정은 격자와 같은 함수
        isFilingGridPrintWide(columns.length) && PRINT_LANDSCAPE_SHEET,
        adopted === true
          ? "border-emerald-400"
          : adopted === false
            ? "border-zinc-200 opacity-80"
            : "border-slate-300",
      )}
    >
      <div className="overflow-x-auto print:overflow-visible">
        {/* inline-block으로 헤더+테이블을 묶어 동일 폭으로 유지 — 인쇄에서는 block(표가 쪽 폭 100%로 펼쳐진다) */}
        <div className="inline-block min-w-full print:block">
          <div className={cn(
            "px-4 py-3 border-b print:bg-white",
            adopted === true
              ? "bg-emerald-50 border-emerald-300 dark:bg-emerald-950/40"
              : adopted === false
                ? "bg-zinc-50 dark:bg-zinc-800/20 border-zinc-200 dark:border-zinc-700"
                : "bg-slate-100 dark:bg-slate-800 border-slate-300",
          )}>
            <div className="flex items-start justify-between gap-2">
              <div className="flex items-center gap-2 flex-wrap">
                <h3 className={cn(
                  "text-sm font-bold",
                  adopted === true
                    ? "text-emerald-800 dark:text-emerald-200"
                    : adopted === false
                      ? "text-zinc-600 dark:text-zinc-400"
                      : "text-slate-800 dark:text-slate-100",
                )}>
                  {title}
                </h3>
                {adopted === true && (
                  <span className={cn("inline-flex items-center gap-1 rounded-full px-2 py-0.5 text-caption font-bold", TONE.emerald.chip)}>
                    ✓ 신고 채택
                  </span>
                )}
                {adopted === false && (
                  <span className="inline-flex items-center rounded-full bg-zinc-200 px-2 py-0.5 text-caption font-medium text-zinc-600">
                    참고
                  </span>
                )}
              </div>
              {onPrint && (
                <button
                  type="button"
                  onClick={onPrint}
                  className="print:hidden shrink-0 rounded-md border border-slate-300 px-2.5 py-1 text-xs font-medium hover:bg-slate-200 transition-colors text-slate-700 dark:border-slate-600 dark:text-slate-300 dark:hover:bg-slate-700"
                >
                  🧾 PDF
                </button>
              )}
            </div>
            <p className="text-caption text-slate-600 dark:text-slate-400 mt-0.5">{subtitle}</p>
          </div>

          {/* 열 수에 따라 테이블 폭 자동 조정 */}
          <FilingFormGrid columns={columns} rows={rows} />
        </div>
      </div>
    </div>
  );
}
