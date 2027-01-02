"use client";

/**
 * 다건 양도소득세 합산 결과 카드
 *
 * 표시 항목 순서 (사용자 지정):
 *  1~3. 전체 양도가액·취득가액·필요경비 (properties에서 합산)
 *  4~8. 양도차익 → 장기보유특별공제 → 양도소득금액 → 기본공제 → 과세표준
 *  9~14. 산출세액 → 공제 감면세액 → 결정세액 → 가산세 → 기납부세액 → 이번에 납부할 세액
 *  15~17. 지방세 결정세액 → 지방세 기납부 세액 → 납부할 세액
 */

import { comparativeTaxView } from "@/components/calc/results/transfer/comparative-tax-display";
import { Badge } from "@/components/ui/badge";
import { effectiveGrossGain } from "@/components/calc/results/transfer/exempt-gross-gain";
import { sumFilingStageGains } from "@/components/calc/results/transfer/DetailedStatementRhPartialFormulas";
import { aggregateNontaxableIncomeLabel } from "@/components/calc/results/transfer/DetailedStatementRhPartialFormulas";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Separator } from "@/components/ui/separator";
import { cn } from "@/lib/utils";
import { LocalIncomePenaltyNotice } from "@/components/calc/results/shared/LocalIncomePenaltyNotice";
import type { AggregateTransferResult, PerPropertyBreakdown } from "@/lib/tax-engine/transfer-tax-aggregate";
import type { PropertyItem } from "@/lib/stores/multi-transfer-tax-store";
import { applyRate } from "@/lib/tax-engine/tax-utils";
import { multiTransferFinalDue } from "@/lib/calc/result-headline-tax";

/**
 * 자산별 다건 컨텍스트 결정세액 — 엔진이 채운 refDeterminedTax 우선,
 * 누락 시(옛 데이터·HMR 부분 적용 등) 다른 필드로부터 인라인 재계산.
 * NaN 차단 안전망.
 */
export function getRefDeterminedTax(p: PerPropertyBreakdown): number {
  if (typeof p.refDeterminedTax === "number") return p.refDeterminedTax;
  if (p.isExempt) return 0;
  // `appliedRate`는 이미 중과 포함 실효세율이다 — `surchargeRate`를 더하면 이중 계상(형제 `resolveRefCalculatedTax`와 같은 정정, V-9).
  const rate = p.appliedRate ?? 0;
  // 곱은 엔진 정상 경로와 같은 `applyRate` — double 곱 floor는 경계 아래로 1원 떨어진다(R-c05-02 형제).
  const refCalc = Math.max(
    0,
    applyRate(p.taxBaseShare ?? 0, rate) - (p.progressiveDeduction ?? 0),
  );
  // 정상 경로(`transfer-tax-aggregate-once.ts`)와 같은 규칙 — 뺄셈의 감면은 배분액이다(없던 시절 이력은 단독값으로 내려간다).
  return Math.max(0, refCalc - (p.reductionAggregated ?? p.reductionAmount ?? 0));
}

export function formatKRW(amount: number): string {
  if (amount === 0) return "0";
  const abs = Math.abs(amount);
  const formatted = abs.toLocaleString("ko-KR");
  return amount < 0 ? `-${formatted}` : formatted;
}

/** 엔진의 properties[] 에서 단순 합산 */
function sumFromBreakdown(properties: AggregateTransferResult["properties"]) {
  return properties.reduce(
    (acc, p) => ({
      transferPrice: acc.transferPrice + p.transferPrice,
      acquisitionPrice: acc.acquisitionPrice + p.acquisitionPrice,
      necessaryExpense: acc.necessaryExpense + p.necessaryExpense,
      // 비과세 자산은 `transferGain`이 0이라 위 세 행과 검산이 깨진다 — gross echo로 합산한다.
      grossGain: acc.grossGain + effectiveGrossGain(p),
      determinedTaxAll: acc.determinedTaxAll + p.determinedTax,
    }),
    { transferPrice: 0, acquisitionPrice: 0, necessaryExpense: 0, determinedTaxAll: 0, grossGain: 0 },
  );
}

function ResultRow({
  label,
  value,
  highlight,
  className,
}: {
  label: string;
  value: number;
  highlight?: boolean;
  className?: string;
}) {
  return (
    <div
      className={cn(
        "flex justify-between",
        highlight ? "font-semibold" : "text-muted-foreground",
        className,
      )}
    >
      <span>{label}</span>
      <span className={cn("font-mono tabular-nums whitespace-nowrap", value < 0 ? "text-red-700 dark:text-red-400" : "")}>{formatKRW(value)}</span>
    </div>
  );
}

function ComparativeTaxBadge({ applied }: { applied: "groups" | "general" | "none" }) {
  if (applied === "none") return null;
  return (
    <Badge
      variant={applied === "groups" ? "destructive" : "default"}
      className="text-xs"
      title="소득세법 §104⑤ 비교과세"
    >
      §104⑤ 비교과세 — {applied === "groups" ? "세율군별(방법 B)" : "전체 누진(방법 A)"} 적용
    </Badge>
  );
}

export function MultiTransferTaxSummaryCard({
  result,
  properties: _properties,
  taxYear,
}: {
  result: AggregateTransferResult;
  properties: PropertyItem[];
  taxYear: number;
}) {
  // 단순 합산 — 엔진이 이미 단건별 결정세액 등을 포함
  const sums = sumFromBreakdown(result.properties);
  // 비과세분·과세대상 = 자산별 정본 leaf 합(G2-6). `result.totalTransferGain`은 고가주택에서 안분 전 값이다.
  //  비과세분이 0이면 행을 숨긴다(전 자산 과세).
  //  합산 신고서 합계 열과 같은 leaf — §155⑳ 부분과세 자산은 비과세가 양도소득금액 단계라 아래 「비과세 양도소득금액」 행에 싣는다(R-c06-04).
  const gains = sumFilingStageGains(result.properties);
  const exemptGain = gains.exempt;
  // §90② 소득금액차감 감면(§99의3 등) — 엔진은 이 금액을 뺀 소득으로 과세표준을 낸다. 행이 없으면 검산이 끊긴다(R-c01-07).
  const incomeDeduction = result.properties.reduce((s, p) => s + (p.incomeDeductionReducible ?? 0), 0);

  // 확정신고 기납부세액 정산 (§111③) — 엔진 단일진실(approach A). UI 재계산 금지.
  // 기존 autoPriorPaid(앞 자산 결정세액 단순합)는 §107② 위반이라 제거, 엔진 settlement 필드 read.
  const effectivePriorPaid = result.priorPaidTax;
  const priorPaidLocalTax = result.priorPaidLocalTax;
  const currentTaxDue = result.settlementAdditionalPayable;
  // 농특세는 정산(§111③) 축 밖에 있으므로 최종 합계에 따로 더한다 — 신고서 양식과 같은 축.
  const ruralSurtax = result.ruralSurtax ?? 0;
  // NH-38 — 농특세 미납분 납부지연가산세(엔진 totalTax에 포함 · 정산 축 밖) — 농특세와 같은 축으로 따로 더한다.
  const ruralPenalty = result.ruralSurtaxDelayedPenalty ?? 0;
  // US-29 — 지방소득세 가산세(지방세기본법 §53~§55 · 자산별 + 신고서 단위, 엔진 totalTax에 포함 · 정산 축 밖).
  const localPenalty = result.localIncomePenalty ?? 0;
  // 「납부할 세액」 식은 정본 leaf 한 곳(결과 PDF 헤드라인·이력 카드와 공용 · RO2612 A1)
  const finalDue = multiTransferFinalDue(result);

  return (
    <Card className="border-primary/20 bg-primary/5">
      <CardHeader>
        <div className="flex items-center justify-between">
          <CardTitle>{taxYear}년 양도소득세 합산 결과</CardTitle>
          <ComparativeTaxBadge applied={result.comparedTaxApplied} />
        </div>
      </CardHeader>
      <CardContent className="space-y-2">
        {/* 1~3. 가액 구성 */}
        <ResultRow label="전체 양도가액" value={sums.transferPrice} />
        <ResultRow label="전체 취득가액" value={-sums.acquisitionPrice} />
        <ResultRow label="전체 필요경비" value={-sums.necessaryExpense} />

        <Separator />

        {/* 4~8. 소득·과세표준 */}
        {/*
          🔴 종전에는 `result.totalTransferGain`(= 자산별 **과세** 차익 합)을 그렸다.
             비과세 자산은 그 값이 0이라 바로 위 세 행(양도가액 − 취득가액 − 필요경비)과
             검산이 맞지 않았다. 신고서 양식과 같은 3행 구조로 가른다.
        */}
        <ResultRow label="양도차익" value={sums.grossGain} />
        {exemptGain !== 0 && (
          <>
            <ResultRow label="비과세 양도차익" value={-exemptGain} />
            <ResultRow label="과세대상 양도차익" value={gains.taxable} />
          </>
        )}
        <ResultRow label={result.lthdName ?? "장기보유특별공제"} value={-result.totalLongTermHoldingDeduction} />
        {/* §155⑳ 부분과세 자산의 양도소득금액은 비과세 양도소득금액 차감 전이다(합산 신고서와 같은 축) — 통산 후 + 그 몫. */}
        <ResultRow label="양도소득금액" value={result.totalIncomeAfterOffset + gains.nontaxableIncome} />
        {result.unusedLoss > 0 && (
          <ResultRow
            label="소멸 차손 (이월 불인정)"
            value={-result.unusedLoss}
            className="text-muted-foreground"
          />
        )}
        {gains.nontaxableIncome > 0 && (
          <ResultRow label={aggregateNontaxableIncomeLabel(result.properties)} value={-gains.nontaxableIncome} />
        )}
        {incomeDeduction > 0 && <ResultRow label="소득금액 감면대상" value={-incomeDeduction} />}
        <ResultRow label="양도소득 기본공제" value={-result.basicDeduction} />
        <ResultRow label="양도소득 과세표준" value={result.taxBase} highlight />

        <Separator />

        {/* 비교과세 참고 */}
        {result.comparedTaxApplied !== "none" && (
          <div className="space-y-1 text-xs">
            <div className="flex justify-between text-muted-foreground">
              <span>방법 A (전체 누진)</span>
              <span>{formatKRW(result.calculatedTaxByGeneral)}</span>
            </div>
            <div className="flex justify-between text-muted-foreground">
              <span>방법 B (세율군별 분리)</span>
              <span>{formatKRW(result.calculatedTaxByGroups)}</span>
            </div>
            {/* §104⑤ 괄호 — 감면이 있으면 「감면세액을 차감한 세액이 더 큰 경우」를 고른다.
                감면 전 금액만 보면 작은 쪽이 채택된 것처럼 보이므로 그때만 이유를 적는다(F-9). */}
            {comparativeTaxView(result)?.reason === "after_reduction" && (
              <p className="text-muted-foreground" data-testid="comparative-after-reduction-note">
                감면세액을 뺀 세액이 더 큰 방법을 적용했습니다(소득세법 §104⑤ 괄호).
              </p>
            )}
            {comparativeTaxView(result)?.reason === "lower_burden" && (
              <p className="text-muted-foreground" data-testid="comparative-lower-burden-note">
                감면세액을 뺀 세액이 같아 총 납부세액이 적은 방법을 적용했습니다(소득세법 §104⑤ 확인 필요).
              </p>
            )}
          </div>
        )}

        {/* 9~14. 국세 계산 */}
        <ResultRow label="산출세액" value={result.calculatedTax} />
        <ResultRow label="공제 감면세액" value={-result.reductionAmount} />
        <ResultRow label="결정세액" value={result.determinedTax} highlight />
        <ResultRow label="가산세" value={result.penaltyTax} />
        <ResultRow label="기납부세액" value={-effectivePriorPaid} />
        {result.settlementRefund > 0 ? (
          <ResultRow label="환급세액 (국세)" value={result.settlementRefund} highlight />
        ) : (
          <ResultRow label="이번에 납부할 세액" value={currentTaxDue} highlight />
        )}

        <Separator />

        {/* 15~16. 지방세 */}
        <ResultRow label="지방세 결정세액" value={result.localIncomeTax} />
        <ResultRow label="지방세 기납부 세액" value={-priorPaidLocalTax} />
        {/*
          🔴 종전에는 지방세 정산 **결과 행 자체가 없었다** (Q27). 결정세액과 기납부만 나열해
             기납부가 결정세액을 넘어도 환급이라는 사실이 어디에도 남지 않았다.
             국세(바로 위)와 같은 규약으로 편다 — 엔진이 `settlementLocalRefund`를 대칭으로 싣는다.
             (옛 저장 결과(IndexedDB)에는 신규 필드가 없다 — null 가드 필수.)
        */}
        {(result.settlementLocalRefund ?? 0) > 0 ? (
          <ResultRow
            label="환급세액 (지방소득세)"
            value={result.settlementLocalRefund}
            highlight
          />
        ) : (
          <ResultRow
            label="이번에 납부할 지방소득세"
            value={result.settlementLocalPayable}
            highlight
          />
        )}

        {/**
         * 농어촌특별세 — 「농어촌특별세법」 §5①1호(조특법 감면세액 × 20%).
         * 엔진 `settlementTotalDue`는 국세·지방세 정산분(§111③)만이라 농특세를 담지 않는다.
         * 종전에는 행도 없고 합계에도 안 들어가, 같은 화면 신고서 양식의 농특세 행과 어긋났다.
         */}
        {ruralSurtax > 0 && (
          <>
            <Separator />
            <ResultRow label="농어촌특별세" value={ruralSurtax} />
          </>
        )}
        {ruralPenalty > 0 && (
          <ResultRow label="농어촌특별세 납부지연가산세" value={ruralPenalty} />
        )}
        {localPenalty > 0 && (
          <>
            <ResultRow label="지방소득세 가산세 (지방세기본법 §53~§55)" value={localPenalty} />
            <LocalIncomePenaltyNotice className="pt-1" details={result.properties.map((p) => p.localIncomePenalty)} />
          </>
        )}

        <Separator />

        {/* 17. 최종 납부할 세액 */}
        <div className="flex justify-between items-center pt-1">
          <span className="text-lg font-bold">납부할 세액</span>
          <span className="text-2xl font-bold text-primary">{formatKRW(finalDue)}</span>
        </div>

        {/*
          ⛔ 엔진 경고를 여기서 다시 그리지 않는다. 상위 `MultiTransferTaxResultView`가
          같은 배열을 공용 leaf로 이미 그리고 있어(`CalculationWarningsCard`),
          종전에는 같은 화면에 **두 번** 떴다. 공용 leaf 한 곳이 정본이다.
        */}
      </CardContent>
    </Card>
  );
}
