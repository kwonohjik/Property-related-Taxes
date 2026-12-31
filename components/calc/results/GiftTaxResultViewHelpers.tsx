"use client";

/**
 * GiftTaxResultViewHelpers — GiftTaxResultView 분리 헬퍼 컴포넌트 (800줄 정책)
 *
 * Row, LawBadge, AggregationExcludedCard — GiftTaxResultView.tsx에서 추출.
 */

import { formatKRW } from "@/components/calc/inputs/CurrencyInput";
import { FormulaText } from "@/components/calc/results/shared/FormulaParts";
import { LawArticleModal } from "@/components/ui/law-article-modal";
import type { ReactNode } from "react";

export function Row({
  label,
  value,
  sub = false,
  highlight = false,
  deduction = false,
}: {
  label: ReactNode;
  value: string;
  sub?: boolean;
  highlight?: boolean;
  deduction?: boolean;
}) {
  return (
    <div
      className={`flex items-center justify-between px-4 py-2.5 ${
        highlight ? "bg-muted/50 font-semibold" : ""
      } ${sub ? "pl-7" : ""}`}
    >
      <span className={sub ? "text-xs text-muted-foreground" : "text-sm"}>{label}</span>
      <span className={`font-mono text-sm ${deduction ? "text-blue-700 dark:text-blue-400" : ""}`}>
        {value}
      </span>
    </div>
  );
}

export function LawBadge({ law }: { law: string }) {
  return (
    <span className="inline-block text-xs px-2 py-0.5 rounded-full bg-emerald-100 dark:bg-emerald-900/40 text-emerald-700 dark:text-emerald-300 mr-1 mb-1">
      {law}
    </span>
  );
}

/** §55① 호별 제목·과세표준 문구 */
const AGG_EXCL_CLASS_TEXT = {
  general: { title: "", base: "§55①3호 과세표준 = 증여재산가액 − 3천만원" },
  nominee_trust: { title: "§45의2 명의신탁", base: "§55①1호 과세표준 = 명의신탁재산의 금액(3천만원 공제 없음)" },
  deemed_profit: { title: "§45의3·§45의4", base: "§55①2호 과세표준 = 증여의제이익(3천만원 공제 없음)" },
} as const;

/**
 * 합산배제증여재산 별도 스트림 카드 — §47① 개별 건별 과세 (A1.5).
 * 별지 서식은 일반 증여재산 기준이므로 합산배제분을 분리 표시한다. 문구는 §55① 호(`classes`)를 따른다.
 * `classes`가 없는 저장 이력은 호를 단정하지 않는다.
 */
export function AggregationExcludedCard({
  detail,
}: {
  detail: {
    finalTax: number;
    breakdown: { label: string; amount: number; note?: string; lawRef?: string }[];
    classes?: (keyof typeof AGG_EXCL_CLASS_TEXT)[];
  };
}) {
  const classes = detail.classes ?? [];
  const titleSuffix = classes.length === 1 ? AGG_EXCL_CLASS_TEXT[classes[0]].title : "";
  const baseText = classes.length
    ? classes.map((c) => AGG_EXCL_CLASS_TEXT[c].base).join(" · ")
    : "§55① 호별 과세표준(아래 내역)";
  return (
    <div
      className="rounded-lg border border-emerald-200 bg-emerald-50/50 p-4 dark:bg-emerald-950/40"
      data-testid="aggregation-excluded-card"
    >
      <div data-testid="aggregation-excluded-heading">
        <div className="flex items-center gap-2">
          <span className="text-sm font-semibold text-emerald-800 dark:text-emerald-200">
            {`합산배제증여재산${titleSuffix ? ` (${titleSuffix})` : ""} — 개별 건별 과세`}
          </span>
          <LawArticleModal legalBasis="상증법 §47" label="§47①" />
        </div>
        <p className="mt-1 text-xs text-emerald-700 dark:text-emerald-300">
          {`§47① 10년 합산 제외 · §53 증여재산공제 미적용 · ${baseText}`}
        </p>
      </div>
      <p
        className="mt-2 text-right font-mono text-2xl font-bold tabular-nums whitespace-nowrap text-emerald-900 dark:text-emerald-200"
        data-testid="aggregation-excluded-final-tax"
      >
        {formatKRW(detail.finalTax)}
      </p>
      <table className="mt-3 w-full text-sm">
        <tbody>
          {detail.breakdown.map((step, i) => (
            <tr key={i} className="border-t border-emerald-100">
              <td className="py-1.5 pr-2 text-muted-foreground">
                {step.label}
                {step.note ? (
                  <span className="ml-1 text-xs text-emerald-700 dark:text-emerald-400">(<FormulaText value={step.note} />)</span>
                ) : null}
              </td>
              <td className="py-1.5 text-right font-mono tabular-nums whitespace-nowrap">
                {formatKRW(step.amount)}
              </td>
              <td className="py-1.5 pl-2">
                {step.lawRef ? <LawArticleModal legalBasis={step.lawRef} /> : null}
              </td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}
