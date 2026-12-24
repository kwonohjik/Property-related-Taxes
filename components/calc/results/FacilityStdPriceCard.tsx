/** FacilityStdPriceCard — 회원권의 취득 당시 기준시가를 산식으로 구한 내역. 산식을 쓴 종목에만 나온다 */
import type { StockTransferResult } from "@/lib/tax-engine/stock-transfer/types/stock-transfer.types";
import { ToneCard } from "@/components/calc/shared/ToneCard";
import { FacilityStdPriceFormula } from "@/components/calc/results/shared/FacilityStdPriceFormula";
import { FACILITY_METHOD_TEXT } from "@/lib/calc/stock-facility-std-price-labels";
import { stdPriceNameOf } from "@/lib/calc/stock-facility-std-price-labels";

export function FacilityStdPriceCard({ result, itemLabel }: { result: StockTransferResult; itemLabel?: string }) {
  const d = result.facilityStdPriceDetail;
  if (!d) return null;
  const title = `${itemLabel ? `${itemLabel} — ` : ""}${d.subject === "donor" ? "증여자 " : ""}취득 당시 ${stdPriceNameOf(d)} 산식 (${FACILITY_METHOD_TEXT[d.method].law})`;
  return (
    <ToneCard tone="amber" title={title}>
      <div data-testid="facility-std-price" className="space-y-1 text-xs tabular-nums text-amber-800 dark:text-amber-200">
        <FacilityStdPriceFormula detail={d} />
        {d.indexSource === "manual" && <p>생산자물가지수는 직접 입력한 값입니다.</p>}
        {d.subject === "donor" && result.carryoverDetail?.outcome !== "applied" && (
          <p>이월과세를 적용하지 않아 이 값은 결정세액 비교에만 썼습니다.</p>
        )}
      </div>
    </ToneCard>
  );
}
