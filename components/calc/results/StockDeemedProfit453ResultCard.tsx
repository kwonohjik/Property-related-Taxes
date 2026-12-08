"use client";

/**
 * 상증법 §45의3~§45의5 증여의제이익 취득가액 가산 결과 (⑦, 소득세법 시행령 §163⑩1호).
 * 엔진 echo(`result.deemedProfit453Addition`)를 그대로 읽는다 — 화면에서 다시 계산하지 않는다.
 */
import type { StockTransferResult } from "@/lib/tax-engine/stock-transfer/types/stock-transfer.types";
import { Frac } from "@/components/calc/results/shared/FormulaParts";

const fmt = (n: number): string => n.toLocaleString("ko-KR");

export function StockDeemedProfit453ResultCard({ result }: { result: Pick<StockTransferResult, "deemedProfit453Addition"> }) {
  const e = result.deemedProfit453Addition;
  if (!e) return null;
  return (
    <div
      className="rounded-xl border border-amber-200 bg-amber-50/40 px-5 py-4 space-y-1 dark:border-amber-800 dark:bg-amber-950/30"
      data-testid="dp453-result-card"
    >
      <p className="font-semibold text-sm text-amber-800 dark:text-amber-200">증여의제이익 취득가액 가산 (소득세법 시행령 §163⑩1호)</p>
      <p className="text-sm font-mono tabular-nums text-slate-800 dark:text-slate-200" data-testid="dp453-result-formula">
        가산액 {fmt(e.addition)} = 증여의제이익 {fmt(e.deemedProfit)} ×{" "}
        <Frac top={`양도 주식수 ${fmt(e.soldShares)}`} bottom={`보유 주식수 ${fmt(e.heldShares)}`} />
      </p>
      <p className="text-xs text-slate-600 dark:text-slate-400">
        취득가액에 이미 더한 금액입니다. 원 미만은 버립니다.
      </p>
    </div>
  );
}
