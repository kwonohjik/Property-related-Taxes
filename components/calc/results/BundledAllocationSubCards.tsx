/**
 * 일괄양도 결과 — **자산 카드 · 합산 세액 요약** 서브 컴포넌트.
 *
 * `BundledAllocationCard.tsx`에서 분리했다(800줄 정책). 그 파일은 전체 배치를 맡고,
 * 여기는 개별 카드와 요약 표만 맡는다. 방향은 한쪽뿐이다.
 */
"use client";

import { lthdDeductionNameOf } from "@/lib/tax-engine/legal-codes/transfer-lthd-exclusion";
import { LOCAL_TAX_DIRECT_LABEL, LOCAL_TAX_REFERENCE_LABEL } from "@/components/calc/results/transfer/local-income-tax-display";
import { penaltyMethodSums } from "@/lib/tax-engine/penalty-method-of-properties";
import { cn } from "@/lib/utils";
import { ReductionDetailCards } from "@/components/calc/results/transfer/ReductionDetailCards";
import { ValuationDetailCards } from "@/components/calc/results/transfer/ValuationDetailCards";
import { CompanionRightExemptionNote } from "@/components/calc/results/transfer/CompanionRightExemptionNote";
import { Article89ExceptionBasisLine } from "@/components/calc/results/shared/Article89ExceptionBasisLine";
import { LandExclusionExemptBasisCard } from "@/components/calc/results/shared/LandExclusionExemptBasisCard";
import { SelfRebuildBasisNote } from "@/components/calc/results/shared/SelfRebuildBasisNote";
import type { AggregateTransferResult, PerPropertyBreakdown } from "@/lib/tax-engine/transfer-tax-aggregate";
import { formatKRW } from "@/components/calc/inputs/CurrencyInput";
import { reductionTypeLabelOf } from "@/lib/tax-engine/transfer-reduction-type-labels";
import type { HouseRefRow } from "@/components/calc/results/transfer/count-exclusion-house-ref";
import { LocalIncomePenaltyNotice } from "@/components/calc/results/shared/LocalIncomePenaltyNotice";
import { comparativeTaxView } from "@/components/calc/results/transfer/comparative-tax-display";
import { describeComparativeDecision } from "@/components/calc/results/transfer/comparative-tax-display";
import { groupRateReproduces } from "@/components/calc/results/transfer/comparative-tax-display";
import { filingNontaxableIncomeOf } from "@/components/calc/results/transfer/DetailedStatementRhPartialFormulas";
import { filingTaxableGainOf } from "@/components/calc/results/transfer/DetailedStatementRhPartialFormulas";
import { effectiveGrossGain } from "@/components/calc/results/transfer/exempt-gross-gain";
import { multiProrationStep } from "@/components/calc/results/transfer/multi-gain-formula";
import { sumFilingStageGains } from "@/components/calc/results/transfer/DetailedStatementRhPartialFormulas";
import { aggregateNontaxableIncomeLabel } from "@/components/calc/results/transfer/DetailedStatementRhPartialFormulas";
import { nontaxableIncomeLabel } from "@/lib/tax-engine/transfer-tax/rental-housing-exception/display-labels";
import type { NblCarryoverDeemedBeforeGift } from "@/lib/calc/nbl-carryover-deemed-before-gift";



// ─── 자산별 카드 ──────────────────────────────────────────────

export function Row({ label, value, sub = false, highlight = false, className }: {
  label: string;
  value: string;
  sub?: boolean;
  highlight?: boolean;
  className?: string;
}) {
  return (
    <tr className={cn(highlight ? "bg-muted/40 font-semibold" : "", className)}>
      <td className={`py-1.5 pr-3 text-sm ${sub ? "pl-5 text-muted-foreground text-xs" : "font-medium"}`}>
        {label}
      </td>
      <td className="py-1.5 text-right text-sm font-mono tabular-nums">{value}</td>
    </tr>
  );
}

export function Divider() {
  return (
    <tr>
      <td colSpan={2} className="py-0">
        <div className="border-t border-border/60" />
      </td>
    </tr>
  );
}

export function PropertyCard({
  breakdown,
  ownership,
  assetKind,
  exemptionNote,
  saleSplitActual,
  phdApartment,
  nblCarryoverDeemed,
  houses,
  transferDate,
}: {
  breakdown: PerPropertyBreakdown;
  ownership?: { numerator: number; denominator: number };
  /** 안분 결과의 자산 종류 — 토지·건물 분리 안내 문구 분기용(자산별로 다르다). */
  assetKind?: string;
  /** §166⑧ 예외 근거 문구 — 엔진 미전송이라 폼에서 읽어 내려온다(계획서 §15.3). */
  exemptionNote?: string;
  /** 사용자가 양도가액 구분 방식을 «구분 기재»로 골랐는가 — 엔진 미전송이라 폼에서 읽어 내려온다. */
  saleSplitActual?: boolean;
  /** PHD(§164⑦ 환산) 주택 종류가 공동주택인가 — 엔진 미전송(표시 축)이라 폼(`phdHousingType`)에서 읽어 내려온다. */
  phdApartment?: boolean;
  /** 이월과세 토지 × 양도일 의제일 ≤ 증여 등기접수일 고지 — 폼 사실이라 호출부가 만든다(`nblCarryoverDeemedBeforeGift`). */
  nblCarryoverDeemed?: NblCarryoverDeemedBeforeGift;
  /**
   * 명부 — 조특법 주택 수 제외 카드에 「보유 주택 N」을 붙인다(단건·다건과 같은 prop).
   * 일괄은 단건과 **같은 폼**이라 `formData.houses`이고, 엔진 detail의 행 id도 그 명부를 가리킨다.
   */
  houses?: readonly HouseRefRow[];
  /** 양도일(YYYY-MM-DD) — 일괄은 단건과 같은 폼이라 `formData.transferDate` */
  transferDate?: string;
}) {
  // 지분 모드(분자 < 분모) 시 "지분 X%" 라벨 표시. 단독 소유(분자 === 분모)는 미표시.
  const isFractional =
    ownership !== undefined &&
    ownership.denominator > 0 &&
    ownership.numerator > 0 &&
    ownership.numerator < ownership.denominator;
  const ratioPct = isFractional
    ? ((ownership.numerator / ownership.denominator) * 100).toFixed(2).replace(/\.?0+$/, "")
    : null;
  // 다건 건별 상세와 같은 leaf — 전체 양도차익과 안분 후 과세분이 다르면 「과세대상」 행을 나눈다(재개발의 `transferGain`은 이미 안분 후 값이다).
  const grossGain = effectiveGrossGain(breakdown);
  const taxableGain = filingTaxableGainOf(breakdown);

  return (
    <div className="border rounded-md p-3 space-y-1">
      <div className="flex items-center gap-2 mb-2 flex-wrap">
        <span className="font-medium text-sm">{breakdown.propertyLabel}</span>
        {isFractional && (
          <span className="text-xs px-1.5 py-0.5 rounded bg-amber-100 text-amber-800 font-semibold">
            지분 {ratioPct}% ({ownership.numerator}/{ownership.denominator})
          </span>
        )}
        {breakdown.isExempt && (
          <span className="text-xs px-1.5 py-0.5 rounded bg-green-100 text-green-800">비과세</span>
        )}
        {breakdown.reductionAmount > 0 && !breakdown.isExempt && (
          <span className="text-xs px-1.5 py-0.5 rounded bg-blue-100 text-blue-800">감면</span>
        )}
      </div>
      <table className="w-full">
        <tbody>
          {!breakdown.isExempt && (
            <>
              <Row label="양도차익" value={formatKRW(grossGain)} sub />
              {taxableGain !== grossGain && (
                <Row label={multiProrationStep(breakdown.steps, taxableGain)?.label ?? "과세대상 양도차익 (비과세분 제외 후)"} value={formatKRW(taxableGain)} sub />
              )}
              <Row label={lthdDeductionNameOf(transferDate) === "장기보유특별공제" ? "장특공" : lthdDeductionNameOf(transferDate)} value={`△${formatKRW(breakdown.longTermHoldingDeduction)}`} sub />
              {/* §155⑳ 부분과세 자산은 단건 규약(§161① 양도소득금액 단계) — 같은 화면 합산 신고서 표·다건 아코디언과 같은 leaf(R-c06-04). */}
              <Row label="양도소득금액" value={formatKRW(breakdown.income + filingNontaxableIncomeOf(breakdown))} />
              {filingNontaxableIncomeOf(breakdown) > 0 && (
                <Row
                  label={nontaxableIncomeLabel(breakdown.rentalHousingScenarioId)}
                  value={`△${formatKRW(filingNontaxableIncomeOf(breakdown))}`}
                  sub
                />
              )}
            </>
          )}
          {breakdown.isExempt && (
            <Row
              label={breakdown.exemptReason ?? "비과세"}
              value="해당 없음"
              sub
            />
          )}
        </tbody>
      </table>
      {/* §154⑧1호 통산(헐고 다시 지은 주택) 근거 — 자산 단계에만 있고 합산 단계에는 없다. */}
      <SelfRebuildBasisNote steps={breakdown.steps} />
      {/* §89② 예외(§156의2·§156의3)로 받은 비과세·고가 부분 비과세의 근거 — 단건 결과·다건 카드와 같은 줄(겸용은 파트 카드마다 echo가 온다).
          부수토지 비과세 제외(G-2·G-3) 자산은 그 줄을 품은 비과세 사유 카드를 대신 그린다(단건·다건과 같은 카드). */}
      {breakdown.housingLandExemptExclusion ? (
        <LandExclusionExemptBasisCard result={breakdown} />
      ) : (
        <Article89ExceptionBasisLine applied={breakdown.article89ExceptionApplied} className="text-xs text-emerald-700 dark:text-emerald-400" />
      )}
      {/*
        감면·취득가액 산출근거 — 단건 결과 화면과 **같은 컴포넌트**를 재사용한다.
        종전에는 집계가 Detail을 버려서 "감면" 배지만 뜨고 근거를 볼 수 없었다.

        ⚠️ `calculatedTax`·`taxBase`는 자산별 **참고값**(`refCalculatedTax`·`taxBaseShare`)을
           넘긴다 — 일괄은 합산 과세표준으로 세액을 산출하므로 자산별 값과 다르다.
           타입 정의(`PerPropertyBreakdown`)가 두 필드를 "다건 컨텍스트, 참고"로 명시한다.

        🔴 그래서 `aggregatedContext`가 **필수**다(2026-08-28 · 결과탭 코드리뷰 #044).
           종전에는 이 prop이 빠져 §77 계열 카드가 참고값으로 「⑤ 감면세액 = 산출세액 ×
           감면대상소득/과세표준」을 단정했다. 그 값은 실제 적용액이 아니다 — 일괄도 다건과
           같이 §133 합산 재계산 경로를 타므로 최종 감면세액은 「합산 과세 내역」의
           `reductionBreakdown` 행이 낸다. 실측(2자산 §77): 카드 2장 합 65,388,000 vs
           실제 적용 71,156,446. 게다가 분자·분모는 집계 참고값인데 결과값은 단건 엔진 값이라
           **카드가 찍는 등식 자체가 성립하지 않았다**.
      */}
      {/* 컴패니언 조합원입주권 §89①4호 — 비과세·고가 안분 근거(단건은 RedevelopmentDetailCard가 설명한다) */}
      <CompanionRightExemptionNote detail={breakdown.redevelopmentDetail} transferPrice={breakdown.transferPrice} />
      <ReductionDetailCards
        result={breakdown}
        calculatedTax={breakdown.refCalculatedTax}
        taxBase={breakdown.taxBaseShare}
        longTermHoldingDeduction={breakdown.longTermHoldingDeduction}
        aggregatedContext
        appliedReductionType={breakdown.reductionType}
        incomeDeductionApplied={breakdown.isExempt ? undefined : breakdown.incomeDeductionReducible}
        houses={houses}
      />
      {/*
        평가·판정 산출근거 (R1-a) — 상가 환산 §164⑥·비사업용토지·다주택 중과·PHD 등.
        금액 prop은 **자산별 안분값**을 넘긴다(단건의 총계약가와 의미가 다르다).
      */}
      <ValuationDetailCards
        result={breakdown}
        transferPrice={breakdown.transferPrice}
        transferGain={breakdown.transferGain}
        longTermDeduction={breakdown.longTermHoldingDeduction}
        taxableIncome={breakdown.incomeAfterOffset}
        assetKind={assetKind}
        isExempt={breakdown.isExempt}
        {...(exemptionNote ? { exemptionNote } : {})}
        nblCarryoverDeemed={nblCarryoverDeemed}
        {...(saleSplitActual ? { saleSplitActual } : {})}
        phdApartment={phdApartment}
        bundledItemLabel={breakdown.propertyLabel}
        houses={houses}
        transferDate={transferDate}
      />
    </div>
  );
}

// ─── 합산 과세 내역 카드 ──────────────────────────────────────

export function AggregatedTaxSummary({ aggregated }: { aggregated: AggregateTransferResult }) {
  const hasMultipleGroups = aggregated.groupTaxes.length > 1;
  // §104⑤ 전체 누진(방법 A) 채택이면 세율군별 세율은 산출세액의 근거가 아니다(방법 B의 근거) — R-c01-02.
  const comparative = comparativeTaxView(aggregated);
  const generalAdopted = comparative?.applied === "general" ? comparative : null;
  // 엔진 totalTax에 들어 있는 농특세 납부지연가산세·지방소득세 가산세 — 행이 없으면 행 합이 총납부세액과 어긋난다(R-c01-01).
  const ruralPenalty = aggregated.ruralSurtaxDelayedPenalty ?? 0;
  const localPenalty = aggregated.localIncomePenalty ?? 0;

  // aggregated.penaltyTax = 자산별 §114조의2 + 자산별 신고불성실/납부지연 합계
  const totalPenalty = aggregated.penaltyTax;
  const buildingPenaltySum = aggregated.properties.reduce(
    (s, p) => s + (p.penaltyTax ?? 0),
    0,
  );
  const filingDelayedSum = aggregated.properties.reduce(
    (s, p) => s + (p.filingDelayedPenaltyTax ?? 0),
    0,
  );
  const nationalTax = aggregated.determinedTax + totalPenalty;
  // §90② 소득금액차감 감면(§99의3 등) — 엔진은 이 금액을 뺀 소득으로 과세표준을 낸다. 행이 없으면 검산이 끊긴다(R-c01-06).
  const incomeDeduction = aggregated.properties.reduce((s, p) => s + (p.incomeDeductionReducible ?? 0), 0);
  // §155⑳ 부분과세 자산의 비과세 양도소득금액 — 단건 규약(§161①)으로 양도소득금액에 포함하고 별도 행으로 뺀다(다건 요약 카드와 같은 leaf · R-c06-04).
  const filingStage = sumFilingStageGains(aggregated.properties);

  return (
    <div className="rounded-lg border bg-card p-4 shadow-sm">
      <h3 className="font-semibold text-base mb-3">합산 과세 내역</h3>
      <table className="w-full">
        <tbody>
          {/* 양도소득금액 합산 */}
          <Row
            label="양도소득금액 (합산)"
            value={formatKRW(aggregated.totalIncomeAfterOffset + filingStage.nontaxableIncome)}
          />

          {filingStage.nontaxableIncome > 0 && (
            <Row
              label={aggregateNontaxableIncomeLabel(aggregated.properties)}
              value={`△${formatKRW(filingStage.nontaxableIncome)}`}
              sub
            />
          )}

          {incomeDeduction > 0 && (
            <Row label="소득금액 감면대상" value={`△${formatKRW(incomeDeduction)}`} sub />
          )}

          {/* 기본공제 */}
          {aggregated.basicDeduction > 0 && (
            <Row
              label="기본공제"
              value={`△${formatKRW(aggregated.basicDeduction)}`}
              sub
            />
          )}

          <Divider />

          {/* 과세표준 */}
          <Row label="과세표준" value={formatKRW(aggregated.taxBase)} highlight />

          {/* 세율 */}
          {generalAdopted ? (
            <>
              <Row label="세율" value="전체 누진세율" />
              <Row label="· 방법 A 전체 누진세율 적용" value={formatKRW(generalAdopted.methodA)} sub />
              <Row label="· 방법 B 세율군별 분리 산출" value={formatKRW(generalAdopted.methodB)} sub />
              <tr>
                <td colSpan={2} className="pb-1.5 pl-5 text-caption text-muted-foreground">
                  {describeComparativeDecision(generalAdopted)}(소득세법 §104⑤ 비교과세).
                </td>
              </tr>
            </>
          ) : hasMultipleGroups ? (
            <>
              <Row label="세율" value="세율군별 복합" />
              {aggregated.groupTaxes.map((g) => (
                <Row
                  key={g.group}
                  label={`· ${g.group === "progressive" ? "일반 누진" : g.group === "short_term" ? "단기보유" : g.group === "multi_house_surcharge" ? "다주택 중과" : g.group === "non_business_land" ? "비사업용토지" : "미등기"} (과표 ${formatKRW(g.groupTaxBase)})`}
                  value={
                    // 군 메타가 군 세액을 재현하지 못하면(한 군에 호가 둘 이상) 최고세율을 근거처럼 적지 않는다 — 형제 `groupRateText`와 같은 검산.
                    groupRateReproduces(g)
                      ? `${(g.appliedRate * 100).toFixed(0)}%${g.surchargeRate ? ` (중과 ${(g.surchargeRate * 100).toFixed(0)}%p 포함)` : ""}`
                      : "호별 합계"
                  }
                  sub
                />
              ))}
            </>
          ) : aggregated.groupTaxes.length === 1 && !groupRateReproduces(aggregated.groupTaxes[0]) ? (
            // 한 군에 호가 둘 이상이면 군 메타는 표시용 최고세율이라 산출세액을 재현하지 못한다(R-c01-02 형제).
            <Row label="세율" value="호별 합계" />
          ) : aggregated.groupTaxes.length === 1 ? (
            // `appliedRate`는 이미 중과 포함 실효세율이다 — `surchargeRate`를 더하면 이중 계상(상세명세서·신고서와 같은 정정, O-18).
            <Row
              label={`세율${aggregated.groupTaxes[0].surchargeRate ? ` (중과 ${(aggregated.groupTaxes[0].surchargeRate * 100).toFixed(0)}%p 포함)` : ""}`}
              value={`${(aggregated.groupTaxes[0].appliedRate * 100).toFixed(0)}%`}
            />
          ) : null}

          <Divider />

          {/* 산출세액 */}
          <Row label="산출세액" value={formatKRW(aggregated.calculatedTax)} />

          {/* 세액공제·감면 */}
          {aggregated.reductionAmount > 0 && (
            <>
              <Row
                label="세액공제·감면"
                value={`△${formatKRW(aggregated.reductionAmount)}`}
              />
              {aggregated.reductionBreakdown.length > 0
                ? aggregated.reductionBreakdown.map((entry) => (
                    <Row
                      key={entry.type}
                      label={`· ${reductionTypeLabelOf(entry.type)}${entry.cappedByLimit ? ` (한도 ${formatKRW(entry.annualLimit)})` : ""}`}
                      value={`△${formatKRW(entry.cappedAggregateReduction)}`}
                      sub
                    />
                  ))
                : null}
            </>
          )}

          <Divider />

          {/* 결정세액 */}
          <Row label="결정세액" value={formatKRW(aggregated.determinedTax)} highlight />

          {/* 가산세 — 자산별 합계 */}
          {totalPenalty > 0 && (
            <>
              <Row label="가산세" value={`+ ${formatKRW(totalPenalty)}`} />
              {buildingPenaltySum > 0 && (() => {
                // 산정방식별 행 — 감정가액 건물 파트(비부담부증여 환산 경로 · 부담부증여 K-7)를 「환산취득가액」으로 적던 라벨을 바로잡는다(Q-13).
                const m = penaltyMethodSums(aggregated.properties);
                return (
                  <>
                    {m.estimated.tax > 0 && (
                      <Row
                        label={`· 환산취득가액 가산세 (소득세법 §114조의2 ①)${m.estimated.basis > 0 ? ` = 건물 환산취득가 ${formatKRW(m.estimated.basis)} × 5%` : ""}`}
                        value={formatKRW(m.estimated.tax)}
                        sub
                      />
                    )}
                    {m.appraisal.tax > 0 && (
                      <Row
                        label={`· 감정가액 가산세 (소득세법 §114조의2 ①)${m.appraisal.basis > 0 ? ` = 건물 감정가액 ${formatKRW(m.appraisal.basis)} × 5%` : ""}`}
                        value={formatKRW(m.appraisal.tax)}
                        sub
                      />
                    )}
                  </>
                );
              })()}
              {filingDelayedSum > 0 && (
                <Row label="· 신고불성실·납부지연 가산세" value={formatKRW(filingDelayedSum)} sub />
              )}
              {/**
               * 신고서 단위 가산세 (F17) — 일반건물처럼 **자산 1건이 카드 여러 장으로 쪼개지는**
               * 경로는 자산별이 아니라 신고 단위로 1회 계산된다. 그래서 위 `filingDelayedSum`
               * (자산별 합)에는 잡히지 않는다 — 합계만 바뀌고 내역이 비면 사용자는 근거를 못 본다.
               */}
              {(() => {
                const fu = aggregated.filingUnitPenaltyDetail;
                if (!fu || fu.totalPenalty <= 0) return null;
                const rate = fu.filingPenalty?.penaltyRate;
                return (
                  <Row
                    label={`· 신고불성실·납부지연 가산세 (신고서 단위${
                      rate ? ` · ${(rate * 100).toFixed(0)}%` : ""
                    })`}
                    value={formatKRW(fu.totalPenalty)}
                    sub
                  />
                );
              })()}
            </>
          )}

          <Divider />

          {/* 국세 납부세액 */}
          <Row label="국세 납부세액" value={formatKRW(nationalTax)} />

          {/**
           * 지방세 납부세액 — 🔴 G-16.
           *
           * 종전 라벨 「결정세액+가산세 × 10%」는 바로 위 「가산세」 행(국세기본법 §47의2~§47의4
           * 포함 **총액**)이 과세표준에 든다고 읽혔다. 엔진 base는 §114조의2분뿐이다
           * (`transfer-tax-aggregate.ts` STEP M-10). 축 설명은 `local-income-tax-display.ts`.
           */}
          <Row
            label={
              aggregated.localIncomeTaxDetail
                ? `지방세 납부세액 — ${LOCAL_TAX_DIRECT_LABEL}`
                : buildingPenaltySum > 0
                ? "지방세 납부세액 (지방소득세 = (결정세액 + 소득세법 §114조의2 가산세) × 10% — 국세기본법 §47의2~§47의4 가산세는 대상 아님)"
                : "지방세 납부세액 (지방소득세 = 결정세액 × 10% — 국세기본법 §47의2~§47의4 가산세는 대상 아님)"
            }
            value={formatKRW(aggregated.localIncomeTax)}
            sub
          />
          {aggregated.localIncomeTaxDetail && (
            <Row label={LOCAL_TAX_REFERENCE_LABEL} value={formatKRW(aggregated.localIncomeTaxDetail.tenPercentReference)} sub />
          )}

          {/* 농어촌특별세 — 「농어촌특별세법」 §5①1호. `totalTax`에는 이미 들어 있어
              이 행이 없으면 국세 + 지방세 합과 총납부세액이 농특세만큼 어긋난다. */}
          {(aggregated.ruralSurtax ?? 0) > 0 && (
            <Row
              label="농어촌특별세 (감면세액 × 20%)"
              value={formatKRW(aggregated.ruralSurtax)}
              sub
            />
          )}

          {ruralPenalty > 0 && (
            <Row label="농어촌특별세 납부지연가산세" value={formatKRW(ruralPenalty)} sub />
          )}
          {localPenalty > 0 && (
            <>
              <Row label="지방소득세 가산세 (지방세기본법 §53~§55)" value={formatKRW(localPenalty)} sub />
              <tr>
                <td colSpan={2} className="pb-1.5 pl-5">
                  <LocalIncomePenaltyNotice details={[aggregated.filingUnitLocalIncomePenalty, ...aggregated.properties.map((p) => p.localIncomePenalty)]} />
                </td>
              </tr>
            </>
          )}

          <Divider />

          {/* 총납부세액 */}
          <Row label="총납부세액" value={formatKRW(aggregated.totalTax)} highlight />
        </tbody>
      </table>
    </div>
  );
}
