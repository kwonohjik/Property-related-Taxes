"use client";

/** 공공매입임대주택 건설용 토지 감면 상세 카드 (조특법 §97의10 — 15% / 종전 10%). 줄 구성은 §77의3 카드와 같다. */
import type { TransferTaxResult } from "@/lib/tax-engine/transfer-tax";
import { formatKRW } from "@/components/calc/inputs/CurrencyInput";
import { LawArticleModal } from "@/components/ui/law-article-modal";
import { Frac } from "@/components/calc/results/shared/FormulaParts";
import {
  AGGREGATE_BASIC_DEDUCTION_NOTE,
  AGGREGATE_RATED_REDUCIBLE_INCOME_LABEL,
  ELIGIBLE_INCOME_VS_FORM_NOTE,
  RATED_REDUCIBLE_INCOME_LABEL,
} from "@/components/calc/results/transfer/reduction-eligible-income";
import { ReductionStatutoryCapRow } from "@/components/calc/results/transfer/ReductionStatutoryCapRow";
import { ReductionDetailWarnings } from "@/components/calc/results/transfer/ReductionDetailWarnings";

const TITLE = "공공매입임대주택 건설용 토지 감면";

export function PublicRentalLand97_10DetailCard({
  detail: d,
  calculatedTax,
  taxBase,
  aggregatedContext = false,
  excludedByOverlap = false,
  appliedReductionAmount,
}: {
  detail: NonNullable<TransferTaxResult["publicRentalLandDetail"]>;
  calculatedTax?: number;
  taxBase?: number;
  /** 조특법 §127⑦로 배제된 후보 — 감면세액 줄을 감춘다 */
  excludedByOverlap?: boolean;
  /** §133 연간 · 5년 한도 반영 후 최종 감면세액 */
  appliedReductionAmount?: number;
  /** 다건 결과 — 감면세액은 합산 재계산에서 확정된다 */
  aggregatedContext?: boolean;
}) {
  if (!d.isEligible) {
    return (
      <div className="mx-2 my-2 rounded-md border border-dashed border-rose-300 bg-rose-50/70 dark:bg-rose-950/30 px-3 py-2 text-xs text-rose-900 dark:text-rose-200 space-y-1">
        <div className="flex flex-wrap items-center gap-1.5">
          <p className="font-medium">{TITLE} (조특법 §97의10) — 적용 불가</p>
          <LawArticleModal legalBasis="조세특례제한법 §97의10" label="§97의10" />
        </div>
        {d.notEligibleReason && <p>{d.notEligibleReason}</p>}
      </div>
    );
  }
  const rate = `${Math.round(d.reductionRate * 100)}%`;
  return (
    <div className="mx-2 my-2 rounded-md border border-dashed border-primary/30 bg-primary/5 px-3 py-2 text-xs space-y-1.5">
      <div className="flex flex-wrap items-center gap-1.5">
        <p className="font-medium text-primary">{TITLE} 상세 (조특법 §97의10)</p>
        <LawArticleModal legalBasis="조세특례제한법 §97의10" label="§97의10" />
        {d.rule === "amended" && <LawArticleModal legalBasis="조세특례제한법 §133" label="§133 종합한도" />}
      </div>
      <div className="space-y-0.5">
        <p className="text-muted-foreground">① 적용 감면율</p>
        <p>
          {rate}
          {d.rule === "amended" ? " — 개정규정(법률 제22152호)" : " — 종전 규정(종합한도에 합산하지 않음)"}
        </p>
      </div>
      <div className="space-y-0.5">
        <p className="text-muted-foreground">
          {aggregatedContext
            ? <>② {AGGREGATE_RATED_REDUCIBLE_INCOME_LABEL} = 양도소득금액 × 감면율 (기본공제 전)</>
            : <>② {RATED_REDUCIBLE_INCOME_LABEL} = (양도소득금액 − 기본공제) × 감면율</>}
        </p>
        <p className="font-medium">
          {formatKRW(d.taxableIncome ?? 0)} × {rate}{" = "}{formatKRW(d.reducibleIncome)}
        </p>
        <p className="text-muted-foreground">{aggregatedContext ? AGGREGATE_BASIC_DEDUCTION_NOTE : ELIGIBLE_INCOME_VS_FORM_NOTE}</p>
      </div>
      {excludedByOverlap ? (
        <p className="text-muted-foreground border-t border-primary/20 pt-1.5">
          ③ 감면세액 — 조특법 §127⑦ 중복배제로 <b>적용되지 않았습니다</b>
        </p>
      ) : aggregatedContext ? (
        <p className="text-muted-foreground border-t border-primary/20 pt-1.5">
          ③ 감면세액은 여러 건 합산 재계산 후 확정 — 「감면세액 합산 재계산 내역」 참조
        </p>
      ) : (
        <>
          <div className="space-y-0.5 border-t border-primary/20 pt-1.5">
            <p className="text-muted-foreground">③ 감면세액 = 산출세액 × <Frac top={RATED_REDUCIBLE_INCOME_LABEL} bottom="과세표준" /></p>
            <p className="font-medium">
              {formatKRW(calculatedTax ?? 0)} × <Frac top={formatKRW(d.reducibleIncome)} bottom={formatKRW(taxBase ?? 0)} />
              {" = "}{formatKRW(d.rawReductionAmount)}
            </p>
          </div>
          {d.cappedByAnnualLimit && d.appliedAnnualLimit !== undefined && (
            <div className="space-y-0.5">
              <p className="text-red-700 dark:text-red-400">※ 연간 한도 {formatKRW(d.appliedAnnualLimit)} 초과 → 한도 적용</p>
              <p className="font-medium">→ 적용 감면세액 (한도 후) = {formatKRW(d.reductionAmount)}</p>
            </div>
          )}
          <ReductionStatutoryCapRow detailAmount={d.reductionAmount} appliedAmount={appliedReductionAmount} />
        </>
      )}
      <ReductionDetailWarnings detail={d} />
    </div>
  );
}
