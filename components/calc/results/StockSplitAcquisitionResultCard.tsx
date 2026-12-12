"use client";

/**
 * 분할로 취득한 주식의 1주당 취득가액 결과 (⑦, 소득세법 시행령 §163①5호 · 집행기준 97-163-9).
 * 엔진 echo(`result.splitAcquisitionDetail`(단건) · `result.lotSplitAcquisitionDetails`(lot — 「매수 #n」은 입력 순번 `lotIndex`))를 그대로 읽는다 — 화면에서 다시 계산하지 않는다.
 * 산식 세 줄은 ⑤ 입력 카드 미리보기와 같은 `SplitAcquisitionFormulaLines`다. 끝수 처리 표기는 `hasRemainder`일 때만 나온다.
 */
import type { StockTransferResult } from "@/lib/tax-engine/stock-transfer/types/stock-transfer.types";
import { SplitAcquisitionFormulaLines } from "@/components/calc/stock-transfer/SplitAcquisitionFormulaLines";

export function StockSplitAcquisitionResultCard({
  result,
}: {
  result: Pick<StockTransferResult, "splitAcquisitionDetail" | "lotSplitAcquisitionDetails">;
}) {
  const single = result.splitAcquisitionDetail;
  const lots = result.lotSplitAcquisitionDetails ?? [];
  if (!single && lots.length === 0) return null;
  return (
    <div
      className="rounded-xl border border-amber-200 bg-amber-50/40 px-5 py-4 space-y-3 text-sm text-slate-800 dark:border-amber-800 dark:bg-amber-950/30 dark:text-slate-200"
      data-testid="split-acq-result-card"
    >
      <p className="font-semibold text-amber-800 dark:text-amber-200">
        분할로 취득한 주식의 1주당 취득가액 (소득세법 시행령 §163①5호 · 집행기준 97-163-9)
      </p>
      {single && <SplitAcquisitionFormulaLines input={single.input} result={single} testIdPrefix="split-acq-result" />}
      {lots.map((d, i) => (
        <div key={d.lotId ?? i} className="space-y-2" data-testid={`split-acq-result-lot-${i}`}>
          <p className="text-xs font-semibold text-amber-800 dark:text-amber-200">매수 #{(d.lotIndex ?? i) + 1}</p>
          <SplitAcquisitionFormulaLines input={d.input} result={d} testIdPrefix={`split-acq-result-lot-${i}`} />
        </div>
      ))}
      <p className="text-xs text-slate-600 dark:text-slate-400">
        의제배당액·수령한 교부금은 입력값이며 분할의 적격 여부는 판정하지 않습니다. 합병(소령 §163①4호)·물적분할과 존속하는 분할법인 주식은 이 계산 대상이 아닙니다.
      </p>
    </div>
  );
}
