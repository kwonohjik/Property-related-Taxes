"use client";

/**
 * InheritanceTaxSummaryCard — 상속세 과세 요약(평가액 → 과세가액 → 과세표준 → 결정세액 → 가산세)
 * + 신고불성실·납부지연 가산세 산출근거 카드. InheritanceTaxResultView에서 분리(800줄 정책).
 * 엔진 result만 소비한다(재계산 0).
 */

import { formatKRW } from "@/components/calc/inputs/CurrencyInput";
import { FilingPenaltyDetailCard } from "@/components/calc/results/shared/FilingPenaltyDetailCard";
import { LatePaymentPenaltyDetailCard } from "@/components/calc/results/shared/LatePaymentPenaltyDetailCard";
import { netTaxAfterCulturalDeferral } from "@/lib/tax-engine/inheritance-cultural-heritage-deferral";
import { LEGATEE_GIFT_EXCESS_LABEL } from "@/lib/calc/heir-allocation-summary";
import { corporateExemptionArticleLabel } from "@/lib/tax-engine/inheritance-corporate-shareholder-era";
import { corporateShareholderPayersPhrase } from "@/lib/tax-engine/inheritance-corporate-shareholder-era";
import { bequestCorporateExemptedPayable } from "@/lib/calc/filing-form-9-data";
import { inheritanceForm9TotalPayable } from "@/lib/calc/filing-form-9-data";
import { inheritanceTaxBaseMinimumNote } from "@/lib/calc/filing-form-9-data";
import { resolveHeadlineTax } from "@/lib/calc/result-headline-tax";
import type { InheritanceTaxResult } from "@/lib/tax-engine/types/inheritance-gift.types";
import { SummaryRow } from "../SummaryRow";

export function InheritanceTaxSummaryCard({ result }: { result: InheritanceTaxResult }) {
  // 영리법인 차감 = 사전증여 §28 증여세액공제(상속증여세과-544) + 유증 §3의2① 면제
  const corpPriorCredit = result.corporateExemption?.priorGiftCreditAmount ?? 0;
  const legateeGiftExcess = result.corporateExemption?.legateeGiftExcess ?? 0;
  const corpBequestExempt = (result.corporateExemption?.amount ?? 0) - corpPriorCredit - legateeGiftExcess;
  const minimumNote = inheritanceTaxBaseMinimumNote(result);
  // 총 납부세액 = 별지9호 ㊶ = max(0, 결정세액 − ㉗ 징수유예) + ㊱ 면제분 납부세액 + ㊴·㊵ 가산세.
  //   엔진 totalPayableWithPenalty(= 결정세액 + 가산세)는 ㉗·㊱을 반영하지 않아 같은 화면의 별지9호와
  //   달랐다(RO2612 view-inheritance-01). ㉗·㊱이 없으면 두 값은 같다.
  //   라벨·값은 정본 헤드라인(결과 PDF·이력과 공용 · RO2612 A1).
  const headline = resolveHeadlineTax("inheritance", result as unknown as Record<string, unknown>);
  // 아래 대체 분기는 도달하지 않는다 — 상속 엔진 결과는 finalTax가 늘 숫자이고 isExempt 필드가 없어
  // 정본은 항상 amount다. 타입상 undefined·exempt를 받아야 해서 둔 방어값이다.
  const totalPayable = headline?.kind === "amount" ? headline.amount : inheritanceForm9TotalPayable(result);
  const totalPayableLabel = headline?.kind === "amount" ? headline.label : "총 납부세액";
  // 총 납부세액 행은 ㊶이 바로 위 납부 금액(결정세액, 징수유예가 있으면 「납부할세액」)과 다를 때 — 곧 ㊱ 면제분
  //   납부세액이나 가산세가 있을 때 그린다. 가산세 없이 ㊱만 있어도 ㊶ ≠ 결정세액이라 PDF 맨 위·이력 금액과 맞춘다.
  //   PDF 계산 내역(`buildInheritanceSummaryRows`)도 같은 게이트다.
  const showTotalPayable =
    bequestCorporateExemptedPayable(result) > 0 ||
    (result.underreportPenalty ?? 0) > 0 ||
    (result.latePaymentPenalty ?? 0) > 0;
  return (
    <div className="border rounded-xl overflow-hidden">
      <div className="bg-muted/30 px-4 py-3">
        <h3 className="text-sm font-semibold">상속세 과세 요약</h3>
      </div>
      <div className="divide-y divide-border">
        <SummaryRow label="상속재산 평가액" value={formatKRW(result.grossEstateValue)} />
        {/* §15 추정상속재산 — 과세가액에 더해지므로 행이 없으면 요약 행 합계가 과세가액과 어긋난다 */}
        {(result.presumedInheritanceDetail?.total ?? 0) > 0 && (
          <SummaryRow
            label="추정상속재산 합산"
            value={`+ ${formatKRW(result.presumedInheritanceDetail?.total ?? 0)}`}
            sub
          />
        )}
        {result.exemptAmount > 0 &&
          (() => {
            // 과세가액 불산입(§16·§17)이 있으면 비과세/불산입 2행 분리 (작업1)
            const ni = result.exemptionDetail?.notIncludedTotal ?? 0;
            const nt = result.exemptionDetail?.nonTaxableTotal ?? 0;
            if (ni > 0) {
              return (
                <>
                  {nt > 0 && (
                    <SummaryRow label="비과세 차감" value={`- ${formatKRW(nt)}`} sub deduction />
                  )}
                  <SummaryRow
                    label="과세가액 불산입 차감"
                    value={`- ${formatKRW(ni)}`}
                    sub
                    deduction
                  />
                </>
              );
            }
            return (
              <SummaryRow label="비과세 차감" value={`- ${formatKRW(result.exemptAmount)}`} sub deduction />
            );
          })()}
        {result.deductedBeforeAggregation > 0 && (
          <SummaryRow
            label="장례비·채무 차감"
            value={`- ${formatKRW(result.deductedBeforeAggregation)}`}
            sub
            deduction
          />
        )}
        {(result.debtExcessDisregarded ?? 0) > 0 && (
          <SummaryRow
            label="장례비·채무 중 상속재산가액을 넘는 금액 (없는 것으로 봄)"
            value={`+ ${formatKRW(result.debtExcessDisregarded ?? 0)}`}
            sub
          />
        )}
        {result.priorGiftAggregated > 0 && (
          <SummaryRow
            label="사전증여재산 합산"
            value={`+ ${formatKRW(result.priorGiftAggregated)}`}
            sub
          />
        )}
        <SummaryRow label="상속세 과세가액" value={formatKRW(result.taxableEstateValue)} highlight />
        <SummaryRow label="상속공제 합계" value={`- ${formatKRW(result.totalDeduction)}`} sub deduction />
        {(result.appraisalFeeDeduction ?? 0) > 0 && (
          <SummaryRow
            label="감정평가수수료 공제"
            value={`- ${formatKRW(result.appraisalFeeDeduction ?? 0)}`}
            sub
            deduction
          />
        )}
        {/* §25② 과세최저한 미만이면 0 — 사유를 라벨에 붙인다(PDF 계산 내역 buildInheritanceSummaryRows와 같은 문구) */}
        <SummaryRow
          label={minimumNote ? `과세표준 (${minimumNote})` : "과세표준"}
          value={formatKRW(result.taxBase)}
          highlight
        />
        <SummaryRow label="산출세액 (누진세율)" value={formatKRW(result.computedTax)} />
        {result.generationSkipSurcharge > 0 && (
          <SummaryRow
            label="세대생략 할증 (30% / 40%)"
            value={`+ ${formatKRW(result.generationSkipSurcharge)}`}
          />
        )}
        {corpPriorCredit > 0 && (
          <SummaryRow label="영리법인 사전증여 증여세액공제 (§28)" value={`- ${formatKRW(corpPriorCredit)}`} deduction />
        )}
        {corpBequestExempt > 0 && (
          <SummaryRow label={`영리법인 면제 (${corporateExemptionArticleLabel(result.appliedLawDate)})`} value={`- ${formatKRW(corpBequestExempt)}`} deduction />
        )}
        {legateeGiftExcess > 0 && (
          <SummaryRow label={LEGATEE_GIFT_EXCESS_LABEL} value={`- ${formatKRW(legateeGiftExcess)}`} deduction />
        )}
        {result.totalTaxCredit > 0 && (
          <SummaryRow
            label="세액공제"
            value={`- ${formatKRW(result.totalTaxCredit)}`}
            deduction
          />
        )}
        <SummaryRow label="결정세액" value={formatKRW(result.finalTax)} highlight />
        {bequestCorporateExemptedPayable(result) > 0 && (
          // Q-1(2026-11-30): 결정세액에 넣지 않고 따로 보인다 — 영리법인 유증 §3의2② 지분상당액(별지9호 ㊱)
          <SummaryRow
            label={`면제분 납부세액 — 영리법인 주주인 ${corporateShareholderPayersPhrase(result.appliedLawDate)} 별도 납부 (별지9호 ㊱)`}
            value={formatKRW(bequestCorporateExemptedPayable(result))}
            sub
          />
        )}
        {(result.culturalHeritageDeferredTax ?? 0) > 0 && (
          <>
            <SummaryRow
              label="문화유산 등 징수유예 (§74)"
              value={`- ${formatKRW(result.culturalHeritageDeferredTax ?? 0)}`}
              sub
              deduction
            />
            <SummaryRow
              label="납부할세액 (징수유예 차감)"
              // H-51: 징수유예(산출세액 기준)가 결정세액 초과 시 음수 방지 — 별지9호 ㊶(b41)와 정합, 납부세액 0 하한
              value={formatKRW(
                netTaxAfterCulturalDeferral(
                  result.finalTax,
                  result.culturalHeritageDeferredTax,
                ),
              )}
              highlight
            />
          </>
        )}
        {/**
         * 🔴 G-07 B1: 신고불성실가산세 — 「국세기본법」 §47의2·§47의3. **신고 단위 1회**다
         * (상속인별 안분 아님). `finalTax`(결정세액)는 불변이고 총 납부세액을 따로 낸다.
         */}
        {/* 게이트를 «가산세 종류별»로 나눈다 (IG-070).
            종전에는 두 행이 `underreportPenalty > 0` 하나에 함께 묶여 있어, 기한 내 정확히
            신고했지만 납부만 늦은 경우(신고불성실 0 · 납부지연 >0) 요약이 «결정세액»에서
            끝났다 — 사용자가 그 숫자를 실제 납부액으로 오인한다(별지9호 ㊶에 해당하는 값). */}
        {(result.underreportPenalty ?? 0) > 0 && (
          <SummaryRow
            label={`신고불성실가산세 (${result.filingPenaltyDetail?.eraBasis?.ruleRef ?? "국세기본법 §47의2·§47의3"})`}
            value={`+ ${formatKRW(result.underreportPenalty ?? 0)}`}
            sub
          />
        )}
        {(result.latePaymentPenalty ?? 0) > 0 && (
          <SummaryRow
            label="납부지연가산세 (국세기본법 §47의4)"
            value={`+ ${formatKRW(result.latePaymentPenalty ?? 0)}`}
            sub
          />
        )}
        {showTotalPayable && (
          <SummaryRow
            label={totalPayableLabel}
            value={formatKRW(totalPayable)}
            highlight
          />
        )}
      </div>

      {result.filingPenaltyDetail && (
        <FilingPenaltyDetailCard detail={result.filingPenaltyDetail} />
      )}

      {/* 🔴 G-07 B3: 납부지연가산세 산출근거 — 「국세기본법」 §47의4 */}
      {result.latePaymentPenaltyDetail && (
        <LatePaymentPenaltyDetailCard detail={result.latePaymentPenaltyDetail} />
      )}

      {/*
        🔴 G-07 B3 — 「미포함」 배너를 **제거**했다.
        B1(일반율) → B2(부정행위 40·60%) → B3(납부지연 §47의4)로 남은 축이 사라졌다.
        계산해 놓고 안 했다고 말하면 반대 방향의 거짓이 된다.
      */}
    </div>
  );
}
