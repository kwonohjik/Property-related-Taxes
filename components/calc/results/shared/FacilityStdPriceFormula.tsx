/** 회원권 기준시가 산식 — 입력 화면의 미리보기와 결과 카드가 같은 식을 보여준다 */
import { FLine } from "@/components/calc/results/shared/FormulaParts";
import { Frac } from "@/components/calc/results/shared/FormulaParts";
import { facilityFormulaLines } from "@/lib/calc/stock-facility-std-price-labels";
import type { FacilityStdPriceDetail } from "@/lib/tax-engine/stock-transfer/types/facility-std-price.types";

export function FacilityStdPriceFormula({ detail }: { detail: FacilityStdPriceDetail }) {
  return (
    <>
      {facilityFormulaLines(detail).map((l) => (
        <FLine key={l.name}>
          {l.name} = {l.base} × <Frac top={l.top} bottom={l.bottom} /> ={" "}
          <strong>{l.value.toLocaleString("ko-KR")}</strong>
        </FLine>
      ))}
    </>
  );
}
