"use client";

/**
 * 국외전출세를 납부한 주식의 취득가액 결과 (⑦, 소득세법 §118의17⑤).
 * 엔진 echo(`result.exitTaxReentryDetail`)를 그대로 읽는다 — 적용·미적용 사유 문장은 결과 경고(`exitTaxReentryMessage`)에도 같은 글로 실린다.
 */
import type { StockTransferResult } from "@/lib/tax-engine/stock-transfer/types/stock-transfer.types";

const fmt = (n: number): string => n.toLocaleString("ko-KR");

export function StockExitTaxReentryResultCard({ result }: { result: Pick<StockTransferResult, "exitTaxReentryDetail"> }) {
  const d = result.exitTaxReentryDetail;
  if (!d) return null;
  return (
    <div
      className="rounded-xl border border-amber-200 bg-amber-50/40 px-5 py-4 space-y-1 dark:border-amber-800 dark:bg-amber-950/30"
      data-testid="et-reentry-result-card"
    >
      <p className="font-semibold text-sm text-amber-800 dark:text-amber-200">
        국외전출세를 납부한 주식의 취득가액 — {d.applied ? "적용" : "미적용"} (소득세법 §118의17⑤)
      </p>
      <p className="text-sm font-mono tabular-nums text-slate-800 dark:text-slate-200">
        출국 당시 양도가액 {fmt(d.departureTransferPrice)} = 출국 당시 1주당 양도가액 {fmt(d.departurePricePerShare)} × 양도 주식수 {fmt(d.shareCount)}
      </p>
      <p className="text-sm font-mono tabular-nums text-slate-800 dark:text-slate-200">실제 양도가액 {fmt(d.actualTransferPrice)}</p>
      <p className="text-xs text-slate-600 dark:text-slate-400">
        {d.applied
          ? "실제 양도가액이 출국 당시 양도가액 이상이라 출국 당시 양도가액을 취득가액으로 했습니다."
          : d.reason === "price_lower"
            ? "실제 양도가액이 출국 당시 양도가액보다 낮아 입력한 취득가액으로 계산했습니다."
            : d.reason === "within_5_years"
              ? "출국일부터 5년 이내에 다시 입국해 입력한 취득가액으로 계산했습니다."
              : d.reason === "within_10_years_study"
                ? "유학으로 출국해 10년 이내에 다시 입국했으므로 입력한 취득가액으로 계산했습니다."
                : "2027.1.1. 전에 다시 입국해 입력한 취득가액으로 계산했습니다."}
      </p>
    </div>
  );
}
