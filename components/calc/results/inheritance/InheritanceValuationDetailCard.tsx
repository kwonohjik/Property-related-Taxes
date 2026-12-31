"use client";

/**
 * InheritanceValuationDetailCard — 상속세 결과 「재산 평가 내역」 카드.
 * InheritanceTaxResultView에서 분리(800줄 정책).
 */

import { useState } from "react";
import { formatKRW } from "@/components/calc/inputs/CurrencyInput";
import { expandToggleClass } from "../shared/ExpandToggleButton";
import { expandToggleLabel } from "../shared/ExpandToggleButton";
import { IntangibleScheduleTable } from "../IntangibleScheduleTable";
import type { EstateItem } from "@/lib/tax-engine/types/inheritance-gift.types";
import type { InheritanceTaxResult } from "@/lib/tax-engine/types/inheritance-gift.types";

export function InheritanceValuationDetailCard({
  result,
  estateItems,
  assetNameById,
}: {
  result: InheritanceTaxResult;
  estateItems?: EstateItem[];
  /** 자산 id → 표시명(내부 id 노출 방지) */
  assetNameById: Map<string, string>;
}) {
  const [showValuation, setShowValuation] = useState(false);
  return (
    <div className="border rounded-xl overflow-hidden print:break-inside-avoid">
      <button
        type="button"
        onClick={() => setShowValuation((v) => !v)}
        className="w-full flex items-center justify-between px-4 py-3 bg-muted/30 hover:bg-muted/50 transition-colors text-sm font-medium"
      >
        <span>재산 평가 내역 ({result.valuationResults.length}건)</span>
        <span className={expandToggleClass("slate")}>{expandToggleLabel(showValuation)}</span>
      </button>
      {/* 인쇄 시 자동 펼침 (print-only-css-toggle) — 언마운트하면 인쇄물이 빈 껍데기가 된다.
          같은 결과뷰의 형제 8곳이 이미 이 패턴이다(HeirAllocationSummaryTable 등). (IG-071) */}
      <div className={showValuation ? "" : "hidden print:block"}>
        <div className="divide-y divide-border text-xs">
          {result.valuationResults.map((vr, i) => (
            <div key={i} className="px-4 py-2.5 space-y-0.5">
              <div className="flex justify-between font-medium text-sm">
                <span>{assetNameById.get(vr.estateItemId) ?? "재산"}</span>
                <span>{formatKRW(vr.valuatedAmount)}</span>
              </div>
              <p className="text-gray-600 dark:text-gray-400">
                평가방법:{" "}
                {{
                  market_value: "시가",
                  appraisal: "감정평가",
                  standard_price: "보충적 평가",
                  similar_sales: "유사매매사례",
                  acquisition_cost: "취득가액",
                  book_value: "장부가액",
                  deposit_statutory: "예금·적금 법정평가",
                  crypto_statutory: "가상자산 법정평가",
                  collective_investment_statutory: "집합투자증권 기준가격",
                }[vr.method]}
              </p>
              {/* 전환사채등(§58의2)은 method가 standard_price라 category로 가른다 — 1호가목·2호다목 등 큰 가액 비교 근거 */}
              {(vr.method === "deposit_statutory" ||
                vr.method === "collective_investment_statutory" ||
                estateItems?.find((it) => it.id === vr.estateItemId)?.category === "convertible_bond" ||
                vr.intangibleSchedule != null) &&
                vr.breakdown.length > 0 && (
                <div className="mt-1 space-y-0.5" data-testid="valuation-breakdown">
                  {vr.breakdown.map((bd, k) => (
                    <div key={k} className="flex justify-between gap-3 text-gray-600 dark:text-gray-400">
                      <span>{bd.label}</span>
                      <span className="text-right font-mono tabular-nums whitespace-nowrap">{formatKRW(bd.amount)}</span>
                    </div>
                  ))}
                  {vr.intangibleSchedule && <IntangibleScheduleTable schedule={vr.intangibleSchedule} />}
                </div>
              )}
              {vr.warnings.map((w, j) => (
                <p key={j} className="text-amber-700 dark:text-amber-400">
                  {w}
                </p>
              ))}
            </div>
          ))}
        </div>
      </div>
    </div>
  );
}
