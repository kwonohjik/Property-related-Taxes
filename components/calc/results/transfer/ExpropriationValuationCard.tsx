import type { TransferTaxResult } from "@/lib/tax-engine/types/transfer.types";
import { formatKRW } from "@/components/calc/inputs/CurrencyInput";
import { ToneCard } from "@/components/calc/shared/ToneCard";
import { TRANSFER } from "@/lib/tax-engine/legal-codes";

/**
 * 공익수용 양도당시 기준시가 차감 특례 산출근거 (**소득세법 시행령 §164⑨ 1호**).
 * min[기준시가, 보상 ㎡당, 보상산정 기초] × 면적 = 환산 분모.
 *
 * ※ 종전 "집행기준 99-164-12" 표기는 국세청 행정규칙 — 법령 근거는 시행령 §164⑨이다(2026-07-16 정정).
 */
/** 첫 후보(양도당시 기준시가 ㎡당) 라벨 — 엔진 echo `standardKind`(법 §99①1호 가·나·다목). echo가 없는 옛 결과는 종전 라벨. */
const STANDARD_LABEL = {
  land: "개별공시지가",
  building: "건물 기준시가 (국세청 고시)",
  commercial_building: "오피스텔·상업용 건물 기준시가 (국세청 고시 ㎡당)",
  legacy: "공시지가",
} as const;

export function ExpropriationValuationCard({
  detail,
}: {
  detail: NonNullable<TransferTaxResult["expropriationValuationDetail"]>;
}) {
  const buildingPart = detail.buildingStandardTotal;
  // 토지에 §164⑧ 환산이 함께 걸리면 비교 대상은 환산 전 공시지가가 아니라 환산액(총액)이다(엔진 echo · V-18). 건물은 토지분 차액만 빼므로 종전과 같이 공시지가와 비교한다.
  const sec164_8Total = buildingPart === undefined ? detail.sec164_8StandardTotal : undefined;
  const baseApplied = sec164_8Total !== undefined && detail.denominator === sec164_8Total;
  const rows = [
    sec164_8Total !== undefined
      ? { label: `양도당시 기준시가 총액 (${TRANSFER.SAME_ADJ_PERIOD_BASE} 환산)`, value: sec164_8Total, total: true }
      : { label: STANDARD_LABEL[detail.standardKind ?? "legacy"], value: detail.perSqmCandidates.standard },
    { label: "보상 ㎡당가액", value: detail.perSqmCandidates.compensation },
    { label: "보상산정 기초 기준시가", value: detail.perSqmCandidates.basis },
  ];
  // 두 후보가 같은 금액이면 두 행 모두 「적용」으로 표시되므로 동일 금액임을 함께 적는다.
  // 「건물(토지 제외)」 — 특례는 토지분만 낮추고 건물분은 그대로 더한다(엔진 echo). 종전 엔진이 저장한 결과에는 없다.
  const isChosenRow = (r: { value: number; total?: boolean }) => (r.total ? baseApplied : !baseApplied && r.value === detail.chosenPerSqm);
  const tie = rows.filter(isChosenRow).length > 1;
  return (
    // R-c03-04 — 톤은 `ToneCard`(tones.ts 단일 소스), 조문은 법령 상수(verify:legal 추적 대상)에서 가져온다.
    <ToneCard tone="amber" title={`공익수용 양도당시 기준시가 특례 (${TRANSFER.EXPROPRIATION_VALUATION_CLAUSE_1})`} bodyClassName="space-y-0">
      <p className="mt-1 text-xs leading-relaxed text-amber-700 dark:text-amber-400">
        {buildingPart !== undefined
          ? "수용(2009.02.04 이후) 건물의 환산취득가액 계산 시 양도당시 기준시가의 토지분은 아래 셋 중 가장 작은 금액을 적용하고, 건물분은 줄이지 않고 그대로 더합니다."
          : "수용(2009.02.04 이후) 자산의 환산취득가액 계산 시 양도당시 기준시가는 아래 셋 중 가장 작은 금액을 적용합니다."}
      </p>
      <table className="mt-3 w-full text-sm">
        <tbody>
          {rows.map((r) => {
            const isChosen = isChosenRow(r);
            return (
              <tr key={r.label} className={isChosen ? "font-semibold text-amber-900 dark:text-amber-200" : ""}>
                <td className="py-0.5">
                  {r.label}
                  {isChosen && <span className="ml-1 text-xs">← 적용(최솟값{tie ? " · 동일 금액" : ""})</span>}
                </td>
                <td className="py-0.5 text-right font-mono tabular-nums whitespace-nowrap">
                  {formatKRW(r.value)}
                  {r.total ? "" : " / ㎡"}
                </td>
              </tr>
            );
          })}
        </tbody>
      </table>
      <p className="mt-3 border-t border-amber-200 pt-2 text-sm dark:border-amber-900/50">
        {buildingPart !== undefined ? "토지분" : "적용 기준시가"}{" "}
        {!baseApplied && (
          <>
            <b className="font-mono tabular-nums">{formatKRW(detail.chosenPerSqm)}</b> / ㎡ ×{" "}
            면적 {detail.area}㎡{" "}
            {buildingPart !== undefined && (
              <>
                + 건물분{detail.sec164_8StandardTotal !== undefined ? "(시행령 §164⑧ 환산으로 오른 금액 포함)" : ""}{" "}
                <b className="font-mono tabular-nums">{formatKRW(buildingPart)}</b>{" "}
              </>
            )}
            ={" "}
          </>
        )}
        <b className="font-mono tabular-nums">{formatKRW(detail.denominator)}</b>{" "}
        <span className="text-xs text-muted-foreground">(환산취득가액 분모)</span>
      </p>
    </ToneCard>
  );
}
