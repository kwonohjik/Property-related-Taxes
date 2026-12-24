"use client";

/**
 * ⑦ 매수자 부담 양도소득세 합산 카드 — 값·문구는 엔진 echo(`buyerPaidTaxAddition`)와 표시 leaf에서만 온다(새로 계산하지 않는다).
 * 확인 필요 고지(답이 둘·농어촌특별세)는 결과 `warnings`로 「확인이 필요한 사항」 카드가 보이므로 여기서 되풀이하지 않는다.
 */
import { ToneCard } from "@/components/calc/shared/ToneCard";
import { TONE } from "@/components/calc/shared/tones";
import { FormulaText } from "@/components/calc/results/shared/FormulaParts";
import {
  BUYER_PAID_TAX_SCOPE_LABELS,
  buyerPaidTaxBasis,
  buyerPaidTaxFormula,
  buyerPaidTaxMethodLine,
} from "@/lib/tax-engine/transfer-buyer-paid-tax-display";
import type { BuyerPaidTaxAddition } from "@/lib/tax-engine/transfer-buyer-paid-tax";

export function BuyerPaidTaxCard({ echo }: { echo: BuyerPaidTaxAddition | undefined }) {
  if (!echo) return null;
  const rows: [string, number][] = [
    ["매매대금", echo.contractPrice],
    ["매매대금만으로 계산한 세액", echo.taxBeforeAddition],
    ["매수자 부담세액", echo.buyerPaidTax],
    ["합산 양도가액", echo.adjustedTransferPrice],
  ];
  return (
    <ToneCard tone="emerald" title="매수자가 부담하는 양도소득세 합산" bodyClassName="space-y-1.5">
      <div className="space-y-1.5" data-testid="buyer-paid-tax-card">
        <p className="text-xs">{buyerPaidTaxMethodLine(echo)}</p>
        <p className="text-xs tabular-nums" data-testid="buyer-paid-tax-formula">
          <FormulaText value={buyerPaidTaxFormula(echo)} />
        </p>
        <dl>
          {rows.map(([label, amount]) => (
            <div key={label} className="flex items-baseline justify-between gap-3 border-t border-border/50 py-0.5 text-xs">
              <dt>{label}</dt>
              <dd className="shrink-0 whitespace-nowrap text-right font-mono tabular-nums">{amount.toLocaleString("ko-KR")}</dd>
            </div>
          ))}
        </dl>
        <p className="text-caption text-muted-foreground">매수자가 부담하는 세금: {BUYER_PAID_TAX_SCOPE_LABELS[echo.scope]}</p>
        <p className="text-caption text-muted-foreground">
          <span className={`mr-1 inline-flex items-center rounded-full px-2 py-0.5 text-caption font-semibold ${TONE.emerald.chip}`}>근거</span>
          {buyerPaidTaxBasis(echo)}
        </p>
      </div>
    </ToneCard>
  );
}
