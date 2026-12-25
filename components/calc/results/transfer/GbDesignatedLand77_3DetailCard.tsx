"use client";

/**
 * 개발제한구역 매수대상 토지 감면 상세 카드 (조특법 §77의3 — 40%/25% 세액감면)
 *
 * ⑦ 결과 카드 — 감면세액 산출근거를 변수값으로 노출.
 * 적격: 적용 호·감면율 → 감면대상소득 → 감면세액 산식.
 * 불적격: rose + 사유.
 */

import type { TransferTaxResult } from "@/lib/tax-engine/transfer-tax";
import { formatKRW } from "@/components/calc/inputs/CurrencyInput";
import { LawArticleModal } from "@/components/ui/law-article-modal";
import { Frac } from "@/components/calc/results/shared/FormulaParts";
import { RATED_REDUCIBLE_INCOME_LABEL } from "@/components/calc/results/transfer/reduction-eligible-income";
import { ELIGIBLE_INCOME_VS_FORM_NOTE } from "@/components/calc/results/transfer/reduction-eligible-income";
import { AGGREGATE_RATED_REDUCIBLE_INCOME_LABEL } from "@/components/calc/results/transfer/reduction-eligible-income";
import { AGGREGATE_BASIC_DEDUCTION_NOTE } from "@/components/calc/results/transfer/reduction-eligible-income";
import { ReductionStatutoryCapRow } from "@/components/calc/results/transfer/ReductionStatutoryCapRow";
import { ReductionDetailWarnings } from "@/components/calc/results/transfer/ReductionDetailWarnings";
import { ClauseReductionRows, ParcelJudgementRow, hasClauseReduction } from "@/components/calc/results/transfer/ReductionPartWiseRows";
import { TRANSFER } from "@/lib/tax-engine/legal-codes";

/**
 * 적용 항 인용 — ①구역 내 / ②해제 후는 엔진 echo(`branch`)로 가른다(R-c06-02).
 * 두 항의 감면율이 같아 세액으로는 구별할 수 없다. echo가 없는 종전 저장 결과는 항 번호 없이 조만 적는다.
 */
function appliedParagraphCitation(branch: NonNullable<TransferTaxResult["gbDesignatedLandDetail"]>["branch"]): string {
  if (branch === "released") return TRANSFER.REDUCTION_GB_DESIGNATED_LAND_RELEASED;
  if (branch === "in_zone") return TRANSFER.REDUCTION_GB_DESIGNATED_LAND_IN_ZONE;
  return TRANSFER.REDUCTION_GB_DESIGNATED_LAND;
}

export function GbDesignatedLand77_3DetailCard({
  detail: d,
  calculatedTax,
  taxBase,
  aggregatedContext = false,
  excludedByOverlap = false,
  appliedReductionAmount,
}: {
  detail: NonNullable<TransferTaxResult["gbDesignatedLandDetail"]>;
  calculatedTax?: number;
  taxBase?: number;
  /**
   * 조특법 §127⑦로 **배제된 후보**인가 — 승자가 아니면 감면세액 단정을 감춘다(#045).
   * 배제 사실 자체는 `ReductionOverlapExclusionBanner`가 카드 위에 적는다.
   */
  excludedByOverlap?: boolean;
  /**
   * §133 연간·5년 누적 한도 반영 후 **최종 적용 감면세액**.
   * detail의 `reductionAmount`(연간 한도까지만)보다 작으면 그 차이를 카드가 밝힌다(#046).
   */
  appliedReductionAmount?: number;
  /** 다건뷰: ③ 감면세액·capping을 숨기고 ①~② 구성만 표시. */
  aggregatedContext?: boolean;
}) {
  if (!d.isEligible) {
    return (
      <div className="mx-2 my-2 rounded-md border border-dashed border-rose-300 bg-rose-50/70 dark:bg-rose-950/30 px-3 py-2 text-xs text-rose-900 dark:text-rose-200 space-y-1">
        <div className="flex flex-wrap items-center gap-1.5">
          <p className="font-medium">개발제한구역 매수대상 토지 감면 (조특법 §77의3) — 적용 불가</p>
          <LawArticleModal legalBasis="조세특례제한법 §77의3" label="§77의3" />
        </div>
        {d.notEligibleReason && <p>{d.notEligibleReason}</p>}
      </div>
    );
  }
  const tiers = d.partWise?.parcels?.tiers;
  return (
    <div className="mx-2 my-2 rounded-md border border-dashed border-primary/30 bg-primary/5 px-3 py-2 text-xs space-y-1.5">
      <div className="flex flex-wrap items-center gap-1.5">
        <p className="font-medium text-primary">개발제한구역 매수대상 토지 감면 상세 (조특법 §77의3)</p>
        <LawArticleModal legalBasis="조세특례제한법 §77의3" label="§77의3" />
        <LawArticleModal legalBasis="조세특례제한법 §133" label="§133 종합한도" />
      </div>
      <div className="space-y-0.5">
        <p className="text-muted-foreground">
          ① 적용 감면율{tiers ? ` (${appliedParagraphCitation(d.branch)})` : d.appliedClause ? ` (${appliedParagraphCitation(d.branch)} ${d.appliedClause})` : ""}
        </p>
        {tiers ? (
          tiers.map((t) => <p key={t.rate}>{t.name} — {(t.rate * 100).toFixed(0)}% ({t.rate === 0.4 ? "1호" : "2호"})</p>)
        ) : (
          <p>{(d.reductionRate * 100).toFixed(0)}%</p>
        )}
      </div>
      {d.partWise && <ParcelJudgementRow partWise={d.partWise} criterion="개발제한구역 지정일 이전 취득 40% · 20년 이전 취득 25%" />}
      <div className="space-y-0.5">
        <p className="text-muted-foreground">
          {aggregatedContext
            ? <>② {AGGREGATE_RATED_REDUCIBLE_INCOME_LABEL} = 양도소득금액 × 감면율 (기본공제 전)</>
            : <>② {RATED_REDUCIBLE_INCOME_LABEL} = (양도소득금액 − 기본공제) × 감면율</>}
        </p>
        {tiers ? (
          <>
            {tiers.map((t) => (
              <p key={t.rate}>
                {t.name} = {t.basicDeduction > 0 ? <>({formatKRW(t.income)} − {formatKRW(t.basicDeduction)})</> : formatKRW(t.income)} × {(t.rate * 100).toFixed(0)}%
                {" = "}{formatKRW(t.reducibleIncome)}
              </p>
            ))}
            {tiers.length > 1 && <p className="font-medium">합계 {formatKRW(d.reducibleIncome)}</p>}
          </>
        ) : (() => {
          // base = 양도소득금액 − 기본공제. 엔진 echo(taxableIncome) 우선, 없으면 단건 taxBase(= 과세표준) fallback.
          const base = d.taxableIncome ?? taxBase;
          return base !== undefined ? (
            <p className="font-medium">
              {formatKRW(base)} × {(d.reductionRate * 100).toFixed(0)}%
              {" = "}{formatKRW(d.reducibleIncome)}
            </p>
          ) : (
            <p className="font-medium">{formatKRW(d.reducibleIncome)}</p>
          );
        })()}
        <p className="text-muted-foreground">{aggregatedContext ? AGGREGATE_BASIC_DEDUCTION_NOTE : ELIGIBLE_INCOME_VS_FORM_NOTE}</p>
      </div>
      {excludedByOverlap ? (
        <p className="text-muted-foreground border-t border-primary/20 pt-1.5">
          ③ 감면세액 — 조특법 §127⑦ 중복배제로 <b>적용되지 않았습니다</b>
        </p>
      ) : aggregatedContext ? (
        <p className="text-muted-foreground border-t border-primary/20 pt-1.5">
          ③ 감면세액은 여러 건 합산 재계산(§133 한도) 후 확정 — 「감면세액 합산 재계산 내역」 참조
        </p>
      ) : (
        <>
          <div className="space-y-0.5 border-t border-primary/20 pt-1.5">
            {hasClauseReduction(d.partWise) ? (
              <ClauseReductionRows no="③" partWise={d.partWise} reducibleIncome={d.reducibleIncome} amount={d.rawReductionAmount} ratedLabel={RATED_REDUCIBLE_INCOME_LABEL} />
            ) : (
              <>
                <p className="text-muted-foreground">③ 감면세액 = 산출세액 × <Frac top={RATED_REDUCIBLE_INCOME_LABEL} bottom="과세표준" /></p>
                <p className="font-medium">
                  {formatKRW(calculatedTax ?? 0)} × <Frac top={formatKRW(d.reducibleIncome)} bottom={formatKRW(taxBase ?? 0)} />
                  {" = "}{formatKRW(d.rawReductionAmount)}
                </p>
              </>
            )}
          </div>
          {d.cappedByAnnualLimit && (
            <div className="space-y-0.5">
              <p className="text-red-700 dark:text-red-400">※ 연간 한도 {formatKRW(d.appliedAnnualLimit)} 초과 → 한도 적용</p>
              <p className="font-medium">→ 적용 감면세액 (한도 후) = {formatKRW(d.reductionAmount)}</p>
            </div>
          )}
          <ReductionStatutoryCapRow
            detailAmount={d.reductionAmount}
            appliedAmount={appliedReductionAmount}
          />
        </>
      )}
      {/* 엔진이 채우는 경고 — 렌더러가 0개였다(결과탭 코드리뷰 #057). */}
      <ReductionDetailWarnings detail={d} />
    </div>
  );
}
