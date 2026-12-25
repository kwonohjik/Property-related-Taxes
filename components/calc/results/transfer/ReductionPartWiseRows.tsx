/** §77 계열 감면 카드 공용 — 필지별 · 토지·건물별 판정 줄과 호별 감면세액 산식(엔진 echo `partWise`를 그대로 보인다). */
import type { ReductionPartWise } from "@/lib/tax-engine/public-expropriation-reduction";
import { expropriationPartNames } from "@/lib/tax-engine/public-expropriation-reduction";
import { formatKRW } from "@/components/calc/inputs/CurrencyInput";
import { Frac } from "@/components/calc/results/shared/FormulaParts";

export function ParcelJudgementRow({ partWise: pw, criterion }: { partWise: ReductionPartWise; criterion: string }) {
  const { eligible, excluded } = expropriationPartNames(pw);
  return (
    <div className="space-y-0.5" data-testid="reduction-part-wise">
      <p className="text-muted-foreground">{pw.eligiblePart === "split" ? "토지·건물별 판정" : "필지별 판정"} ({criterion}{pw.eligiblePart === "split" ? " — 확인 필요" : ""})</p>
      <p>
        감면대상 {eligible} 양도소득금액 {formatKRW(pw.eligibleIncome)}
        {excluded && <> · 감면 제외 {excluded} {formatKRW(pw.excludedIncome)}</>}
        {pw.basicDeductionOnExcluded > 0 && (
          <> (기본공제 −{formatKRW(pw.basicDeductionOnExcluded)}는 감면 제외분에서 먼저 공제 — 「소득세법」 §103②)</>
        )}
      </p>
    </div>
  );
}

/** 감면 필지의 호가 따로 있을 때의 감면세액 — 없으면 `null`(카드가 자산 전체 산식을 보인다). */
export function hasClauseReduction(pw: ReductionPartWise | undefined): pw is ReductionPartWise {
  return pw?.clauseBasis !== undefined || pw?.clauseReductions !== undefined;
}

export function ClauseReductionRows({ no, partWise: pw, reducibleIncome, amount, ratedLabel }: {
  no: string;
  partWise: ReductionPartWise;
  reducibleIncome: number;
  amount: number;
  ratedLabel: string;
}) {
  const rows = pw.clauseReductions ?? (pw.clauseBasis ? [{ ...pw.clauseBasis, reducibleIncome, amount }] : []);
  return (
    <>
      <p className="text-muted-foreground">
        {no} 감면세액 = 감면대상 {pw.eligiblePart === "split" ? pw.parcels?.eligibleName + "이" : "필지가"} 속한 호의 산출세액 × <Frac top={ratedLabel} bottom="그 호의 과세표준" />
      </p>
      <p className="text-muted-foreground">{pw.eligiblePart === "split" ? "토지·건물이 서로 다른 세율의 호에 속해 감면대상 파트의" : "필지가 서로 다른 세율의 호에 속해 감면대상 필지의"} 호로 계산합니다(호별 산정 — 재산세과-3820)</p>
      {rows.map((c, i) => (
        <p key={i} className="font-medium" data-testid="reduction-clause-row">
          {formatKRW(c.calculatedTax)} × <Frac top={formatKRW(c.reducibleIncome)} bottom={formatKRW(c.taxBase)} />
          {" = "}{formatKRW(c.amount)}
        </p>
      ))}
      {rows.length > 1 && <p className="font-medium">합계 {formatKRW(amount)}</p>}
    </>
  );
}
