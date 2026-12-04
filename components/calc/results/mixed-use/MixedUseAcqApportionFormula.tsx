/**
 * ⑦ 겸용주택 취득가액 총액 안분(법 §100②) 산식 — 실거래가·감정/매매사례 총액 경로.
 * 엔진 echo(`acquisitionApportionment`)를 그대로 그린다(재도출 금지). 종전에는 환산 산식 줄로 떨어져
 * 「주택 양도가액 × 취득시 개별주택공시가격 0 (미공시) / 양도시 개별주택공시가격」이 나왔다.
 * `MixedUseCalculationSections.tsx`가 748줄이라 경로 판정까지 여기 둔다.
 */
import type { MixedUseGainBreakdown } from "@/lib/tax-engine/types/transfer-mixed-use.types";
import { TRANSFER } from "@/lib/tax-engine/legal-codes/transfer";
import { fmtPlain, Frac, FLine } from "@/components/calc/results/mixed-use/MixedUseResultCardParts";

/** 총액 안분 경로가 아니거나 echo가 없으면(그 echo 전에 저장된 이력) null — 호출부가 종전 분기로 넘어간다. */
export function acqApportionFormula(breakdown: MixedUseGainBreakdown, side: "housing" | "commercial") {
  const route = breakdown.calculationRoute.acquisitionConversionRoute;
  const ap = breakdown.acquisitionApportionment;
  if (!ap || (route !== "section97_actual" && route !== "section176_2_appraisal_sales")) return null;
  const totalLabel = route === "section97_actual" ? "취득 실거래가" : "감정가액·매매사례가액";
  const part = side === "housing" ? "주택분" : "상가분";
  return (
    <FLine>
      {TRANSFER.SPLIT_DECLARED_VALUE}: {totalLabel} 총액 {fmtPlain(ap.totalAcqPrice)} ×{" "}
      <Frac
        top={`취득시 ${part} 기준시가 ${fmtPlain(side === "housing" ? ap.housingStd : ap.commercialStd)}`}
        bottom={`취득시 기준시가 합계 ${fmtPlain(ap.housingStd + ap.commercialStd)}`}
      />
      {side === "commercial" ? " (주택분을 뺀 잔액)" : ""}
    </FLine>
  );
}
