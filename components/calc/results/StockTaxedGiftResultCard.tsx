"use client";

/**
 * 과세받은 증여재산가액 취득가액 가산·차감 결과 (⑦, 소득세법 시행령 §163⑩1호).
 * 엔진 echo(`result.taxedGiftAdjustmentDetail`)를 그대로 읽는다 — 화면에서 다시 계산하지 않는다.
 */
import type { StockTransferResult } from "@/lib/tax-engine/stock-transfer/types/stock-transfer.types";
import { TaxedGiftFormulaLines } from "@/components/calc/stock-transfer/TaxedGiftFormulaLines";
import { TAXED_GIFT_PROVISION_LABEL } from "@/lib/calc/stock-taxed-gift-163-10-form";

export function StockTaxedGiftResultCard({
  result,
}: {
  result: Pick<StockTransferResult, "taxedGiftAdjustmentDetail" | "priorAggregation">;
}) {
  const e = result.taxedGiftAdjustmentDetail;
  if (!e) return null;
  // echo 금액은 당회차분이다 — §158② 기신고분을 합산한 결과라면 라벨로 구분한다
  const merged = (result.priorAggregation?.acquisitionPrice ?? 0) > 0;
  return (
    <div
      className="rounded-xl border border-amber-200 bg-amber-50/40 px-5 py-4 space-y-2 text-sm text-slate-800 dark:border-amber-800 dark:bg-amber-950/30 dark:text-slate-200"
      data-testid="tg163-result-card"
    >
      <p className="font-semibold text-amber-800 dark:text-amber-200">
        과세받은 증여재산가액 취득가액 가산·차감 (소득세법 시행령 §163⑩1호)
      </p>
      <p className="text-xs text-slate-600 dark:text-slate-400">적용 조문: {TAXED_GIFT_PROVISION_LABEL[e.provision]}</p>
      <TaxedGiftFormulaLines
        amount={e.amount}
        soldShares={e.soldShares}
        targetShares={e.targetShares}
        signedDelta={e.signedDelta}
        acquisitionBefore={e.acquisitionBefore}
        deltaLabel={e.direction === "subtract" ? "취득가액에서 뺀 금액" : "취득가액에 더한 금액"}
        beforeLabel="가감 전 취득가액"
        totalLabel={merged ? "당회차 취득가액" : "취득가액"}
        testIdPrefix="tg163-result"
      />
      <p className="text-xs text-slate-600 dark:text-slate-400">취득가액에 이미 반영한 금액입니다. 원 미만은 버립니다.</p>
    </div>
  );
}
