/** FacilityRightValuationCard — 회원권(시설물이용권) 취득가액 산식 (환산 · 매매사례 · 감정) */
import type { StockTransferResult } from "@/lib/tax-engine/stock-transfer/types/stock-transfer.types";
import { ToneCard } from "@/components/calc/shared/ToneCard";
import { Frac } from "@/components/calc/results/shared/FormulaParts";
import { SwapComparisonBlock } from "@/components/calc/results/StockTransferTaxResultViewHelpers";
import { stdPriceNameOf } from "@/lib/calc/stock-facility-std-price-labels";
import { STOCK_FACILITY_RIGHT } from "@/lib/tax-engine/legal-codes/stock-facility-right";

const n = (v: number) => v.toLocaleString("ko-KR");

export function FacilityRightValuationCard({ result }: { result: StockTransferResult }) {
  const d = result.valuationDetail;
  const sample = result.marketSampleDetail;
  if (!d || result.estimatedDeduction === undefined) return null;
  // 부칙 산식으로 구한 값은 고시된 시가표준액이 아니라 기준시가다
  const acqStdName = `취득 당시 ${stdPriceNameOf(result.facilityStdPriceDetail)}`;
  const deduction = (stdPrice: number | undefined) =>
    stdPrice !== undefined && (
      <p>
        개산공제 = {acqStdName} {n(stdPrice)} × 1% = <strong>{n(result.estimatedDeduction ?? 0)}</strong>
      </p>
    );

  if (d.method === "facility_standard_value") {
    return (
      <ToneCard
        tone="amber"
        title={`환산취득가액 산식 (소득세법 시행령 §176의2②1호 · ${STOCK_FACILITY_RIGHT.STANDARD_VALUE.replace("소득세법 시행령 ", "")})`}
      >
        <div data-testid="facility-valuation" className="space-y-1 text-xs tabular-nums text-amber-800 dark:text-amber-200">
          <p>
            환산취득가액 = 양도가액 {n(result.transferPrice)} ×{" "}
            <Frac
              top={`${acqStdName} ${n(d.conversionAcqStdPerShare ?? 0)}`}
              bottom={`양도 당시 시가표준액 ${n(d.conversionTransferStd ?? 0)}`}
            />{" "}
            = <strong>{n(result.acquisitionPrice)}</strong>
          </p>
          {deduction(d.conversionAcqStdPerShare)}
        </div>
        <SwapComparisonBlock result={result} />
      </ToneCard>
    );
  }
  if (!sample?.acquisitionApplied) return null;
  const label = sample.isAppraisal ? "감정가액" : "매매사례가액";
  return (
    <ToneCard tone="amber" title={`${label} (소득세법 시행령 §176의2③${sample.isAppraisal ? "2" : "1"}호)`}>
      <div data-testid="facility-valuation" className="space-y-1 text-xs tabular-nums text-amber-800 dark:text-amber-200">
        <p>
          취득가액 = {label} <strong>{n(result.acquisitionPrice)}</strong>
        </p>
        {deduction(d.acquisitionStdPriceTotal)}
      </div>
    </ToneCard>
  );
}
