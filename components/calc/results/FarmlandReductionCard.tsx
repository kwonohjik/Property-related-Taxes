"use client";

/**
 * FarmlandReductionCard — 조특법 §71 영농자녀 농지 증여세 감면 상세 (gift-farmland-reduction-71)
 *
 * 재재산-1454 해설 표 재현:
 *   ㉡ 합산 산출세액 − 가산 증여재산 산출세액 ㉠ = 농지분 산출세액 ㉣
 *   ㉤ 감면세액 = min(㉣, 5년 한도 잔여) / 누적 1억 한도(조특법 §133 — 증여일 시행본 항, 엔진 echo `limitLawRef`)
 *   ㉮ 감면범위 = 농지 순액 × ㉤ / ㉣ / ㉯ 초과분 = 농지 순액 − ㉮ (일반 증여세 합산과세) — 순액 = 농지가액 − 인수 채무
 *
 * 차감세액(§69 전) = ㉡ − §58 − ㉤. 결정세액(§69 후)은 본표 참조.
 *
 * ㉡·㉠·안분 분모는 엔진 echo(`aggregatedComputedTax`·`priorComputedTax`·`currentTotalGiftValue`)를
 * 그대로 쓴다 — 결과의 ⑦로 역산하면 손자 영농자녀(㉡ = ⑬)·농지 + 비농지 혼합(㉣ 안분)에서
 * 음수 ㉠·없는 직전 회차 세액이 찍힌다(RO2612 view-gift-01). echo가 없는 이전 저장 결과는 그 행을 그리지 않는다.
 */

import type { GiftTaxResult } from "@/lib/tax-engine/types/inheritance-gift.types";
import { formatKRW } from "@/components/calc/inputs/CurrencyInput";
import { Frac } from "@/components/calc/results/shared/FormulaParts";

interface Props {
  detail: NonNullable<GiftTaxResult["farmlandReductionDetail"]>;
  /** §58 기납부세액공제 (result.creditDetail.giftTaxCredit) */
  priorTaxCredit: number;
}

export function FarmlandReductionCard({ detail, priorTaxCredit }: Props) {
  const aggregated = detail.aggregatedComputedTax;
  const prior = detail.priorComputedTax;
  const hasEcho = aggregated != null && prior != null;
  // 대납 회차 — ㉣은 대신 낸 증여세를 더하지 않은 ㉡·㉠로 정한다. 차감세액은 실제 ㉡에서 뺀다
  const excluded = detail.donorPaidExcludedBase;
  const baseAggregated = excluded?.aggregatedComputedTax ?? aggregated;
  const basePrior = excluded?.priorComputedTax ?? prior;
  // 농지 + 비농지 혼합 — ㉣를 증여세 과세가액 비율로 안분한다(엔진 R-2)
  const totalGiftValue = detail.currentTotalGiftValue;
  // 안분 분자·㉮ 기준 — 농지 인수 채무가 있으면 뺀 값
  const farmlandNet = detail.farmlandNetValue ?? detail.farmlandValue;
  const hasNet = detail.farmlandNetValue != null;
  const isMixed = totalGiftValue != null && farmlandNet < totalGiftValue;
  // 차감세액(§69 전) = ㉡ − §58 − ㉤
  const reducedTax = hasEcho ? aggregated - priorTaxCredit - detail.reductionAmount : null;
  const limitReached = detail.cumulative5yrReduction >= 100_000_000;
  // 한도 조문 — 엔진이 증여일 시행본 항(②·③·④)을 고른다. 이 필드 도입 전 저장 결과는 항 없이 표시.
  const limitLawRef = detail.limitLawRef ?? "조특법 §133";

  return (
    <div className="rounded-xl border border-emerald-200 bg-emerald-50/40 p-4 space-y-3 dark:border-emerald-800 dark:bg-emerald-950/20">
      <h3 className="text-sm font-semibold text-emerald-800 dark:text-emerald-200">
        영농자녀 농지 증여세 감면 (조특법 §71)
      </h3>
      <p className="text-xs text-emerald-700 dark:text-emerald-400">
        합산 산출세액에서 가산 증여재산 산출세액을 뺀 농지분 산출세액을 기준으로, 5년 합계 1억원
        한도({limitLawRef}) 내에서 감면합니다. 한도 초과분 농지가액은 일반 증여재산과 합산과세됩니다.
      </p>

      <div className="space-y-1.5 text-sm">
        <div className="flex items-center justify-between px-3 py-2">
          <span>감면농지 평가액</span>
          <span className="font-mono tabular-nums">{formatKRW(detail.farmlandValue)}</span>
        </div>
        {hasNet && (
          <div className="flex items-center justify-between px-3 py-2">
            <span>안분 기준 감면농지 가액 (인수 채무를 빼고 과세가액을 넘지 않는 금액)</span>
            <span className="font-mono tabular-nums">{formatKRW(farmlandNet)}</span>
          </div>
        )}
        {hasEcho && (
          <>
            <div className="flex items-center justify-between px-3 py-2">
              <span>합산 산출세액 ㉡{excluded ? " (대신 낸 증여세를 더하지 않음)" : ""}</span>
              <span className="font-mono tabular-nums">{formatKRW(baseAggregated!)}</span>
            </div>
            <div className="flex items-center justify-between px-3 py-2">
              <span>− 가산 증여재산 산출세액 ㉠</span>
              <span className="font-mono tabular-nums">{formatKRW(basePrior!)}</span>
            </div>
          </>
        )}
        <div className="flex items-center justify-between px-3 py-2 font-semibold bg-emerald-100/60 dark:bg-emerald-900/20 rounded-lg">
          <span>농지분 산출세액 ㉣</span>
          <span className="font-mono tabular-nums">{formatKRW(detail.farmlandComputedTax)}</span>
        </div>
        {hasEcho && isMixed && (
          <div className="flex items-center gap-1.5 flex-wrap px-3 text-xs text-emerald-700 dark:text-emerald-300">
            <span>= (㉡ {formatKRW(baseAggregated!)} − ㉠ {formatKRW(basePrior!)}) ×</span>
            <Frac
              top={`농지가액 ${formatKRW(farmlandNet)}`}
              bottom={`금번 증여세 과세가액 ${formatKRW(totalGiftValue)}`}
            />
            <span>(농지 외 재산이 함께 증여되어 농지분만 감면 대상)</span>
          </div>
        )}

        <div className="flex items-center justify-between px-3 py-2">
          <span>5년 감면한도 잔여 (1억원 − 기감면)</span>
          <span className="font-mono tabular-nums">{formatKRW(detail.reductionLimitRemaining)}</span>
        </div>
        <div className="flex items-center justify-between px-3 py-2 font-semibold text-emerald-700 dark:text-emerald-300">
          <span>농지 감면세액 ㉤ = ㉣과 잔여 중 작은 금액 · {limitLawRef}</span>
          <span className="font-mono tabular-nums">{formatKRW(detail.reductionAmount)}</span>
        </div>
        <div
          className={`flex items-center justify-between px-3 py-2 text-xs ${
            limitReached
              ? "rounded-md border border-amber-300 bg-amber-50/70 text-amber-800 dark:border-amber-700 dark:bg-amber-950/20 dark:text-amber-300"
              : "text-muted-foreground"
          }`}
        >
          <span>5년 누적 감면{limitReached ? " (1억원 한도 도달)" : ""}</span>
          <span className="font-mono tabular-nums">{formatKRW(detail.cumulative5yrReduction)}</span>
        </div>
      </div>

      {/* 감면농지가액 안분 */}
      <div className="space-y-1.5 text-sm border-t border-emerald-200/70 pt-2 dark:border-emerald-800/70">
        <div className="flex items-center justify-between px-3 py-2 font-semibold">
          <span>감면받은 농지가액(감면범위) ㉮</span>
          <span className="font-mono tabular-nums">{formatKRW(detail.reducedFarmlandValue)}</span>
        </div>
        <div className="flex items-center gap-1.5 flex-wrap px-3 text-xs text-emerald-700 dark:text-emerald-300">
          <span>= 농지가액 {formatKRW(farmlandNet)}</span>
          <span className="text-emerald-700 dark:text-emerald-300">×</span>
          <Frac
            top={`감면세액 ${formatKRW(detail.reductionAmount)}`}
            bottom={`농지분 산출세액 ${formatKRW(detail.farmlandComputedTax)}`}
          />
        </div>
        <div className="flex items-center justify-between px-3 py-2">
          <span>감면한도 초과분 농지가액 ㉯ (일반 증여세 합산과세) · {limitLawRef}</span>
          <span className="font-mono tabular-nums">{formatKRW(detail.excessFarmlandValue)}</span>
        </div>
      </div>

      {/* 차감세액(§69 전) */}
      {reducedTax != null && (
        <div className="flex items-center justify-between px-3 py-2 font-semibold bg-emerald-100/60 dark:bg-emerald-900/20 rounded-lg text-sm">
          <span>
            {excluded
              ? `차감세액 (대신 낸 증여세를 더한 합산 산출세액 ${formatKRW(aggregated!)} − §58 기납부 − 농지 감면세액)`
              : "차감세액 (㉡ − §58 기납부 − 농지 감면세액)"}
          </span>
          <span className="font-mono tabular-nums">{formatKRW(reducedTax)}</span>
        </div>
      )}
      <p className="px-3 text-xs text-muted-foreground">
        신고세액공제(§69) 적용 후 최종 결정세액은 증여세 본표를 참조하세요.
      </p>
    </div>
  );
}
