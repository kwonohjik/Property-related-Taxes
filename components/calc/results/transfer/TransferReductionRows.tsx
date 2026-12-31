"use client";

/**
 * 양도세 결과뷰 — §99의3 신축주택·공익사업 수용(§77) 감면 상세 카드.
 * TransferTaxResultView → ReductionDetailCards에서 조건부 렌더.
 * 순수 표시 컴포넌트 — 계산 로직 없음, prop만 렌더 (계산과정 변수값 노출용).
 */

import type { TransferTaxResult } from "@/lib/tax-engine/transfer-tax";
import { formatKRW } from "@/components/calc/inputs/CurrencyInput";
import { LawArticleModal } from "@/components/ui/law-article-modal";
import { expropriationPartNames } from "@/lib/tax-engine/public-expropriation-reduction";
import { NEW_99_3_ADDENDA_6762, NEW_HOUSING_SUB_ARTICLE } from "@/lib/tax-engine/legal-codes/transfer-house";
import { Frac, FormulaText } from "@/components/calc/results/shared/FormulaParts";
import { ReductionDetailWarnings } from "@/components/calc/results/transfer/ReductionDetailWarnings";
import { ReductionStatutoryCapRow } from "@/components/calc/results/transfer/ReductionStatutoryCapRow";
import { RATED_REDUCIBLE_INCOME_LABEL } from "@/components/calc/results/transfer/reduction-eligible-income";
import { ELIGIBLE_INCOME_VS_FORM_NOTE } from "@/components/calc/results/transfer/reduction-eligible-income";
import { AGGREGATE_RATED_REDUCIBLE_INCOME_LABEL } from "@/components/calc/results/transfer/reduction-eligible-income";
import { AGGREGATE_BASIC_DEDUCTION_NOTE } from "@/components/calc/results/transfer/reduction-eligible-income";
import { AggregateAppliedNote } from "@/components/calc/results/transfer/IncomeDeductionDetailCard";
import { AggregateRuralSurtaxNote } from "@/components/calc/results/transfer/IncomeDeductionDetailCard";

/**
 * §99의3 시기 축 안내 — 종전 규정 적용 근거(부칙 §29①·②)와 착공 여부 확인 필요 (NH-01).
 * 순수 표시 — 판정은 엔진(`resolveNew993Era`)이 정해 `priorRuleBasis`·`needsConstructionStartConfirmation`으로 내려준다.
 */
function New993EraNotes({ detail: d }: { detail: NonNullable<TransferTaxResult["new993Detail"]> }) {
  if (!d.priorRuleBasis && !d.needsConstructionStartConfirmation) return null;
  return (
    <div className="space-y-0.5" data-testid="new993-era-notes">
      {d.priorRuleBasis === "addenda_29_1" && (
        <p className="text-muted-foreground" data-testid="new993-era-prior-29-1">
          2003.1.1. 전 계약·사용승인분이라 종전 규정을 적용했습니다 — 가격 급등 지역 제외가 없고, 고급주택은 계약·승인일 당시 기준입니다 ({NEW_99_3_ADDENDA_6762.PRIOR_CONTRACT_OR_APPROVAL}).
        </p>
      )}
      {d.priorRuleBasis === "addenda_29_2" && (
        <p className="text-muted-foreground" data-testid="new993-era-prior-29-2">
          2003.1.1. 전에 공사에 착수하고 2003.6.30.까지 사용승인을 받은 자기건설 주택이라 종전 규정을 적용했습니다 — 가격 급등 지역 제외가 없고, 고급주택은 종전 기준입니다 ({NEW_99_3_ADDENDA_6762.PRIOR_CONSTRUCTION_STARTED}).
        </p>
      )}
      {d.needsConstructionStartConfirmation && (
        <p className="font-medium text-amber-800 dark:text-amber-300" data-testid="new993-era-confirm">
          확인 필요: 2003.1.1. 전 공사 착수 여부가 확인되지 않아 개정규정(가격 급등 지역 제외 · 양도 당시 고가주택 기준)으로 계산했습니다. 착공 전이면 종전 규정이 적용됩니다 ({NEW_99_3_ADDENDA_6762.PRIOR_CONSTRUCTION_STARTED}).
        </p>
      )}
    </div>
  );
}

/**
 * 5년 기준 머리말 — 재개발·재건축 변형은 5년 이내 양도도 안분한다(조특령 §99의3② 1호 단서 · NH-66).
 * 변형 여부는 엔진 echo(`previousHouseStdPriceApplied`)로 판별한다 — 엔진이 변형일 때만 세팅한다.
 * 내부 부호 케이스(`signCase`)는 화면에 말하지 않는다(NH-68) — 부호별 해석은 산식 단계가 한국어로 적는다.
 */
function new993PeriodHeadline(d: NonNullable<TransferTaxResult["new993Detail"]>): string {
  const variant = d.previousHouseStdPriceApplied != null;
  if (d.isWithin5Years) {
    return variant
      ? `5년 이내 양도 — 재개발·재건축 신축주택은 종전주택 취득 당시 기준시가를 분모에 써서 안분 (${NEW_HOUSING_SUB_ARTICLE.NEW_99_3_INCOME} 1호 단서)`
      : "5년 이내 양도 — 양도소득금액 전액 차감";
  }
  return "5년 후 양도 — 5년간 발생분 안분 산식";
}

/** §99의3 신축주택 과세특례 상세 (적용/불가 양쪽) */
export function New993DetailCard({
  detail: d,
  aggregateApplied,
}: {
  detail: NonNullable<TransferTaxResult["new993Detail"]>;
  /** 함께 양도·다건 자산별 — 합산 엔진이 실제로 뺀 금액(NH-64). 넘기면 감면 양도소득금액을 이 값으로 찍고 단건 감면세액·농특세 줄을 합산 안내로 바꾼다. */
  aggregateApplied?: number;
}) {
  if (!d.isEligible) {
    return (
      <div className="mx-2 my-2 rounded-md border border-dashed border-amber-300 bg-amber-50 dark:bg-amber-950/30 px-3 py-2 text-xs text-amber-900 dark:text-amber-200 space-y-1">
        <p className="font-medium">조특법 §99의3 신축주택 과세특례 — 적용 불가</p>
        <div className="flex flex-wrap items-center gap-1.5">
          <LawArticleModal legalBasis="조세특례제한법 §99의3" label="§99의3 신축주택" />
          <LawArticleModal legalBasis="조세특례제한법 시행령 §99의3" label="조특령 §99의3" />
        </div>
        <ul className="list-disc list-inside space-y-0.5">
          {d.ineligibleReasons.map((r, i) => (
            <li key={i}>{r.message}</li>
          ))}
        </ul>
        <New993EraNotes detail={d} />
        {/* 확인 필요 고지 — 「모름」으로 고급주택 처리(NH-02) 등 */}
        <ReductionDetailWarnings detail={d} />
      </div>
    );
  }
  return (
    <div className="mx-2 my-2 rounded-md border border-dashed border-primary/30 bg-primary/5 px-3 py-2 text-xs space-y-1.5">
      <p className="font-medium text-primary">조특법 §99의3 신축주택 과세특례 (양도소득금액 차감 방식)</p>
      <div className="flex flex-wrap items-center gap-1.5">
        <LawArticleModal legalBasis="조세특례제한법 §99의3" label="§99의3 신축주택" />
        <LawArticleModal legalBasis="조세특례제한법 시행령 §99의3" label="조특령 §99의3" />
        <LawArticleModal legalBasis="농어촌특별세법 §5" label="농특세법 §5" />
      </div>
      <New993EraNotes detail={d} />
      {/* 2015.12.31. 이전 양도 종전 규정 고지(NH-49) */}
      <ReductionDetailWarnings detail={d} />
      <p className="text-muted-foreground">
        {new993PeriodHeadline(d)}
      </p>
      <div className="space-y-0.5">
        {d.formulaSteps.map((s, i) => (
          <p key={i}>
            <span className="text-muted-foreground">{s.label}: </span>
            {s.formula ? <FormulaText value={s.formula} /> : formatKRW(typeof s.value === "number" ? s.value : 0)}
          </p>
        ))}
      </div>
      <div className="border-t border-primary/20 pt-1.5 space-y-0.5">
        <p>감면 양도소득금액 = {formatKRW(aggregateApplied ?? d.reducibleTransferIncome)}</p>
        <AggregateAppliedNote single={d.reducibleTransferIncome} applied={aggregateApplied} />
        {aggregateApplied === undefined && (
          <>
            <p>양도세 감면세액 = {formatKRW(d.taxReductionForRuralSurtax)}</p>
            <p className="font-medium">농어촌특별세 (20%) = {formatKRW(d.ruralSurtax)}</p>
          </>
        )}
      </div>
      {aggregateApplied !== undefined && d.ruralSurtax > 0 && <AggregateRuralSurtaxNote />}
    </div>
  );
}

/**
 * §77 감면율 세트 배지 라벨.
 *
 * 🔴 `current_2018`을 「**현행** 감면율」이라 부르지 않는다 (2026-09-07 UI 리뷰).
 *    2020~2024년 사례를 계산한 사용자가 「현행」이라는 말을 보고 그 요율이 지금도 유효한
 *    현행법이라 오인했다 — 실제 현행은 2025 개정율이다. **적용 기간을 그대로 적는다.**
 *
 * 🔴 기간은 엔진 분류 범위다(R-c09-05 · 2026-11-22). 엔진은 `current_2018`에 양도일 **하한을 두지 않는다** —
 *    2025-01-01 이후 양도는 `amended_2025`, 부칙 제53조 대상(고시 ≤ 2015-12-31 · 양도 ≤ 2017-12-31)은 `legacy`,
 *    그 밖이 모두 `current_2018`이다(`public-expropriation-reduction.ts` 「감면율 결정」). 10 / 15 / 30 / 40은
 *    법률 제13560호(2016-01-01 시행) 본문 요율이라 2016·2017년 양도분(고시 2016년 이후)도 이 세트다
 *    (MST 177204 · 193377 §77① 실독). 종전 라벨 「2018.1.1.~」은 그 양도분에 맞지 않았다.
 */
const RATE_SET_LABEL: Record<string, string> = {
  amended_2025: "2025 개정율 (2025.1.1. 이후 양도 · 현금 15% / 채권 20~45%)",
  current_2018: "2016 감면율 (2016.1.1.~2024.12.31. 양도 · 종전 감면율 대상 제외 · 현금 10% / 채권 15~40%)",
  legacy: "종전 감면율 (법률 제13560호 부칙 제53조)",
};

/** 공익사업 수용 감면 상세 (조특법 §77) */
export function PublicExpropriationDetailCard({
  detail: d,
  calculatedTax,
  taxBase,
  aggregatedContext = false,
  excludedByOverlap = false,
  appliedReductionAmount,
}: {
  detail: NonNullable<TransferTaxResult["publicExpropriationDetail"]>;
  /** 단건 컨텍스트에서만 사용 (⑤ 산식 분모·분자). 다건(집계)에선 생략. */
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
  /** 다건뷰: ⑤ 감면세액·capping을 숨기고 ①~④ 구성만 표시 (최종액은 §133 합산 재계산 카드가 담당). */
  aggregatedContext?: boolean;
}) {
  // 적용 불가 — 사유를 표시한다(§77의2·§77의3 카드와 동일 규약).
  // 종전에는 `ReductionDetailCards`가 `?.isEligible` 게이트로 카드를 통째로 숨겨,
  // 감면을 입력했는데도 **왜 적용되지 않았는지 알 수 없었다**.
  if (!d.isEligible) {
    return (
      <div className="mx-2 my-2 rounded-md border border-dashed border-rose-300 bg-rose-50/70 dark:bg-rose-950/30 px-3 py-2 text-xs text-rose-900 dark:text-rose-200 space-y-1">
        <div className="flex flex-wrap items-center gap-1.5">
          <p className="font-medium">공익사업 수용 감면 (조특법 §77) — 적용 불가</p>
          <LawArticleModal legalBasis="조세특례제한법 §77" label="§77" />
        </div>
        {d.notEligibleReason && <p>{d.notEligibleReason}</p>}
      </div>
    );
  }
  const bd = d.breakdown;
  // 집계 카드는 기본공제 전이다(`AGGREGATE_BASIC_DEDUCTION_NOTE`). 값이 실제로 0일 때만 그렇게 적는다.
  const preBasic = aggregatedContext && bd.basicDeductionOnCash === 0 && bd.basicDeductionOnBond === 0;
  return (
    <div className="mx-2 my-2 rounded-md border border-dashed border-primary/30 bg-primary/5 px-3 py-2 text-xs space-y-1.5">
      <div className="flex flex-wrap items-center gap-1.5">
        <p className="font-medium text-primary">공익사업 수용 감면 상세 (조특법 §77)</p>
        <LawArticleModal legalBasis="조세특례제한법 §77" label="§77" />
        <LawArticleModal legalBasis="조세특례제한법 §133" label="§133 종합한도" />
      </div>
      <p className="text-muted-foreground">적용 감면율: {RATE_SET_LABEL[d.rateSetApplied] ?? d.rateSetApplied}</p>
      <div className="space-y-0.5">
        <p className="text-muted-foreground">① 보상 구성</p>
        <p>현금보상 {formatKRW(bd.cashAmount)} · 채권보상 {formatKRW(bd.bondAmount)}</p>
      </div>
      {d.partWise && (
        <div className="space-y-0.5" data-testid="expropriation-part-wise">
          <p className="text-muted-foreground">{d.partWise.parcels ? "필지별 판정 (사업인정고시일부터 소급 2년 이전 취득)" : "토지·건물 파트별 판정 (사업인정고시일부터 소급 2년 이전 취득 — 확인 필요)"}</p>
          <p>
            감면대상 {expropriationPartNames(d.partWise).eligible} 양도소득금액 {formatKRW(d.partWise.eligibleIncome)} · 감면 제외{" "}
            {expropriationPartNames(d.partWise).excluded} {formatKRW(d.partWise.excludedIncome)}
            {d.partWise.basicDeductionOnExcluded > 0 && (
              <> (기본공제 −{formatKRW(d.partWise.basicDeductionOnExcluded)}는 감면 제외분에서 먼저 공제 — 「소득세법」 §103②)</>
            )}
          </p>
        </div>
      )}
      <div className="space-y-0.5">
        <p className="text-muted-foreground">② {d.partWise ? "감면대상 " : ""}양도소득금액 안분 (보상액 비율)</p>
        <p>현금분 소득 {formatKRW(bd.cashIncome)} · 채권분 소득 {formatKRW(bd.bondIncome)}</p>
      </div>
      {(bd.basicDeductionOnCash > 0 || bd.basicDeductionOnBond > 0) && (
        <div className="space-y-0.5">
          <p className="text-muted-foreground">③ 기본공제 배정 (§103② — 감면율 낮은 자산 우선)</p>
          <p>
            {bd.basicDeductionOnCash > 0 && <>현금분 −{formatKRW(bd.basicDeductionOnCash)}</>}
            {bd.basicDeductionOnCash > 0 && bd.basicDeductionOnBond > 0 && " · "}
            {bd.basicDeductionOnBond > 0 && <>채권분 −{formatKRW(bd.basicDeductionOnBond)}</>}
          </p>
        </div>
      )}
      <div className="space-y-0.5">
        <p className="text-muted-foreground">
          {preBasic ? "④ 자산별 감면금액 = 보상분 소득 × 감면율 (기본공제 전)" : "④ 자산별 감면금액 = (보상분 소득 − 기본공제) × 감면율"}
        </p>
        <p>
          현금 = {preBasic ? formatKRW(bd.cashIncome) : <>({formatKRW(bd.cashIncome)} − {formatKRW(bd.basicDeductionOnCash)})</>} × {(bd.cashRate * 100).toFixed(0)}%
          {" = "}{formatKRW(bd.cashReduction)}
        </p>
        <p>
          채권 = {preBasic ? formatKRW(bd.bondIncome) : <>({formatKRW(bd.bondIncome)} − {formatKRW(bd.basicDeductionOnBond)})</>} × {(bd.bondRate * 100).toFixed(0)}%
          {" = "}{formatKRW(bd.bondReduction)}
        </p>
        <p className="font-medium">
          {preBasic ? AGGREGATE_RATED_REDUCIBLE_INCOME_LABEL : RATED_REDUCIBLE_INCOME_LABEL} = 현금 {formatKRW(bd.cashReduction)} + 채권 {formatKRW(bd.bondReduction)}
          {" = "}{formatKRW(bd.reducibleIncome)}
        </p>
        <p className="text-muted-foreground">{preBasic ? AGGREGATE_BASIC_DEDUCTION_NOTE : ELIGIBLE_INCOME_VS_FORM_NOTE}</p>
      </div>
      {excludedByOverlap ? (
        <p className="text-muted-foreground border-t border-primary/20 pt-1.5">
          ⑤ 감면세액 — 조특법 §127⑦ 중복배제로 <b>적용되지 않았습니다</b>
        </p>
      ) : aggregatedContext ? (
        <p className="text-muted-foreground border-t border-primary/20 pt-1.5">
          ⑤ 감면세액은 여러 건 합산 재계산(§133 한도) 후 확정 — 「감면세액 합산 재계산 내역」 참조
        </p>
      ) : (
        <>
          <div className="space-y-0.5 border-t border-primary/20 pt-1.5">
            {d.partWise?.clauseBasis ? (
              <>
                <p className="text-muted-foreground">
                  ⑤ 감면세액 = {d.partWise.parcels ? "감면대상 필지가" : `${expropriationPartNames(d.partWise).eligible}이`} 속한 호의 산출세액 ×{" "}
                  <Frac top={RATED_REDUCIBLE_INCOME_LABEL} bottom="그 호의 과세표준" />
                </p>
                <p className="text-muted-foreground" data-testid="expropriation-clause-basis">
                  {d.partWise.parcels ? "필지가 서로 다른 세율의 호에 속해 감면대상 필지의 호로" : "토지·건물이 서로 다른 세율의 호에 속해 감면대상 파트의 호로"} 계산합니다(호별 산정 — 재산세과-3820)
                </p>
                {(d.partWise.clauseReductions ?? [{ ...d.partWise.clauseBasis, reducibleIncome: bd.reducibleIncome, amount: d.rawReductionAmount }]).map((c, i) => (
                  <p key={i} className="font-medium" data-testid="expropriation-clause-row">
                    {formatKRW(c.calculatedTax)} × <Frac top={formatKRW(c.reducibleIncome)} bottom={formatKRW(c.taxBase)} />
                    {" = "}{formatKRW(c.amount)}
                  </p>
                ))}
                {d.partWise.clauseReductions && <p className="font-medium">호별 합계 {formatKRW(d.rawReductionAmount)}</p>}
              </>
            ) : (
              <>
                <p className="text-muted-foreground">⑤ 감면세액 = 산출세액 × <Frac top={RATED_REDUCIBLE_INCOME_LABEL} bottom="과세표준" /></p>
                <p className="font-medium">
                  {formatKRW(calculatedTax ?? 0)} × <Frac top={formatKRW(bd.reducibleIncome)} bottom={formatKRW(taxBase ?? 0)} />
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
      {d.useLegacyRates && (
        <p className="text-amber-700 dark:text-amber-300">※ 조특법 법률 제13560호(2015-12-15 일부개정) 부칙 제53조 종전 감면율 적용 (2015-12-31 이전 고시 + 2017-12-31 이전 양도)</p>
      )}
      {/* 엔진이 채우는 나머지 경고 — 렌더러가 0개였다(결과탭 코드리뷰 #057).
          위 두 줄이 이미 말한 사실(연간 한도·종전 감면율)은 leaf가 걸러낸다. */}
      <ReductionDetailWarnings detail={d} />
    </div>
  );
}
