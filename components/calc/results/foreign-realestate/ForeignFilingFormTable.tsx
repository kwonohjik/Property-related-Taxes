"use client";

/**
 * 국외자산 부동산 신고서 표 — 별지 제84호서식(양도소득과세표준 신고 및 납부계산서)을 국내 부동산과 같은 격자로 보인다.
 *
 * 값 매핑은 순수 함수 `buildForeignFilingForm`이 한다(엔진 값만 읽음). 이 컴포넌트는 머리글과 공용 격자(`FilingFormGrid`)만 맡는다.
 * 신고서 양식에는 항목명과 값만 둔다(2026-12-18 사용자 요청) — 칸 주석·표 아래 안내는 결과 「확인·안내」 영역(`ForeignResultNotices`)의
 * 「신고서 항목 주석」으로 옮겼다(`foreignFilingAnnotationLines`).
 * 선택 출력 leaf `form-table`의 본문 — 감싸기(`PrintSection`)는 결과 카드가 한다.
 */
import { FilingFormGrid, isFilingGridPrintWide } from "@/components/calc/results/transfer/FilingFormGrid";
import { PRINT_LANDSCAPE_SHEET } from "@/lib/print/landscape-sheet";
import { TONE } from "@/components/calc/shared/tones";
import { cn } from "@/lib/utils";
import type { ForeignRealEstateResult } from "@/lib/tax-engine/foreign-realestate";
import { FOREIGN_FILING_SUBTITLE, buildForeignFilingForm, type ForeignFilingMeta } from "./foreign-filing-form";

const FOREIGN_ITEM_COL_PX = 230;
const FOREIGN_DATA_COL_PX = 150;

export function ForeignFilingFormTable({
  result,
  meta,
}: {
  result: ForeignRealEstateResult;
  /** 자산별(입력 순서) 소재지국·소재지 표시값 — 없으면 해당 칸은 비운다 */
  meta?: ForeignFilingMeta;
}) {
  const form = buildForeignFilingForm(result, meta);
  return (
    <div
      data-testid="foreign-filing-form"
      data-print-section="foreign-form-table"
      className={cn(
        "rounded-xl border-2 border-slate-300 bg-white dark:bg-slate-900 overflow-hidden print:border print:border-black print:overflow-visible",
        // 열이 A4 세로 폭을 넘으면 가로 쪽에 인쇄한다(RO2612 F1 · 결정 D1) — 격자와 같은 열 폭으로 판정
        isFilingGridPrintWide(form.columns.length, FOREIGN_ITEM_COL_PX, FOREIGN_DATA_COL_PX) && PRINT_LANDSCAPE_SHEET,
      )}
    >
      <div className="overflow-x-auto print:overflow-visible">
        <div className="inline-block min-w-full print:block">
          <div className="px-4 py-3 border-b border-slate-300 bg-slate-100 dark:bg-slate-800 print:bg-white">
            <div className="flex items-center gap-2 flex-wrap">
              <h3 className="text-sm font-bold text-slate-800 dark:text-slate-100">신고서 양식 — 국외자산 부동산</h3>
              <span className={cn("inline-flex items-center rounded-full px-2 py-0.5 text-caption font-bold", TONE.sky.chip)}>
                별지 제84호서식
              </span>
            </div>
            <p className="text-caption text-slate-600 dark:text-slate-400 mt-0.5">
              {FOREIGN_FILING_SUBTITLE}
            </p>
          </div>
          <FilingFormGrid
            columns={form.columns}
            rows={form.rows}
            itemColPx={FOREIGN_ITEM_COL_PX}
            dataColPx={FOREIGN_DATA_COL_PX}
            wrapText
          />
        </div>
      </div>
    </div>
  );
}
