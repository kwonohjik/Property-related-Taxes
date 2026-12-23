/** 재개발 환산 결과 — §164⑦ 산식 괄호 단서(§164⑧ 준용)로 취득당시 주택가격을 산정한 산식. 값은 전부 엔진 echo다. */
import type { RedevelopmentValuationMeta } from "@/lib/tax-engine/types/transfer-redevelopment.types";
import { FLine, Frac } from "@/components/calc/results/shared/FormulaParts";
import { fmt } from "./RedevDetailRow";

const Num = ({ v }: { v: number }) => <span className="font-mono tabular-nums whitespace-nowrap">{fmt(Math.floor(v))}</span>;

export function RedevSec164_8ProvisoDetail({ step1 }: { step1: RedevelopmentValuationMeta["preDisclosureStep1"] }) {
  const p = step1?.sec164_8;
  if (!step1 || !p) return null;
  return (
    <div className="mt-1 space-y-1" data-testid="redev-sec164-8-proviso-detail">
      <FLine>
        전기 합계 기준시가 = 전기 공시지가 <Num v={p.priorLandPricePerSqm} /> × 면적 {step1.landArea}㎡ + 전기 건물 기준시가{" "}
        <Num v={p.priorBuildingStdPrice} /> = <Num v={p.priorSum} />
      </FLine>
      <FLine>
        §164⑧ 준용 분모 = 취득시 합계 <Num v={step1.sumAtAcq} /> + (취득시 합계 <Num v={step1.sumAtAcq} /> − 전기 합계{" "}
        <Num v={p.priorSum} />) × <Frac top={`보유월수 ${p.holdingMonths}`} bottom={`조정월수 ${p.adjustMonths}`} /> ={" "}
        <Num v={p.denominator} />
        {p.capApplied && " (보유월수가 조정월수를 넘어 비율은 100%)"}
      </FLine>
      <FLine>
        취득당시 주택가격 = 최초공시 주택가격 <Num v={step1.firstDisclosureHousingPrice} /> ×{" "}
        <Frac
          top={<>취득시 합계 <Num v={step1.sumAtAcq} /></>}
          bottom={<>§164⑧ 준용 분모 <Num v={p.denominator} /></>}
        />{" "}
        = <Num v={step1.computedAcquisitionHousingPrice} />
      </FLine>
    </div>
  );
}
