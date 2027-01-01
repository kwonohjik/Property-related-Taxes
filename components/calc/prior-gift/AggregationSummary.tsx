"use client";

/**
 * AggregationSummary — 사전증여 합산 요약 카드.
 *
 * PriorGiftInput.tsx 800줄 분할 (PR Z, 2026-05-22).
 */

import { formatKRW } from "@/components/calc/inputs/CurrencyInput";
import { applyCorporateGiftTaxFallback } from "@/lib/calc/prior-gift-auto-tax";
import { applySpecialPriorGiftTaxMigration } from "@/lib/calc/prior-gift-auto-tax";
import { restoreClearedPriorGiftTaxes } from "@/lib/calc/prior-gift-auto-tax";
import { isWithin13Cutoff } from "@/lib/tax-engine/inheritance-gift-common";
import type { Heir } from "@/lib/tax-engine/types/inheritance-gift.types";
import type { PriorGift } from "@/lib/tax-engine/types/inheritance-gift.types";

export function AggregationSummary({
  gifts: rawGifts,
  mode,
  deathDate,
  heirs,
}: {
  gifts: PriorGift[];
  mode: "inheritance" | "gift";
  /** 상속세 모드 — 상속개시일. 있으면 §13 합산 기간(상속인 10년·비상속인 5년) 밖 증여를 합계에서 뺀다. */
  deathDate?: string;
  heirs?: readonly Heir[];
}) {
  if (rawGifts.length === 0) return null;
  // 특례 행 예전 일반 산식 자동값 → 특례 자동값 · 지운 세액 칸 → 자동값 — ④ buildInput과 같은 헬퍼 (결정 2-2 ②)
  const inputGifts = mode === "inheritance" ? restoreClearedPriorGiftTaxes(applySpecialPriorGiftTaxMigration(rawGifts), heirs) : rawGifts;

  // 상속세 모드: §13 합산 기간 밖 증여는 과세가액에 가산되지 않고 §28 공제 대상도 아니다.
  // 엔진 STEP 4와 같은 isWithin13Cutoff(단일 진실)로 거른다. 상속개시일이 없으면 기간을 가릴 수 없어 전부 합산한다.
  const outOfWindow =
    mode === "inheritance" && deathDate
      ? inputGifts.filter((g) => !isWithin13Cutoff(g, deathDate))
      : [];
  const gifts = outOfWindow.length > 0 ? inputGifts.filter((g) => !outOfWindow.includes(g)) : inputGifts;
  const outOfWindowTotal = outOfWindow.reduce((s, g) => s + g.giftAmount, 0);

  const total = gifts.reduce((s, g) => s + g.giftAmount, 0);
  // §28 공제 대상은 제척기간이 «만료되지 않은» 회차뿐이다 — 엔진과 같은 술어로 거른다.
  // 종전에는 전 회차를 더하고 「§28 공제 대상」이라 라벨링해, 만료 회차가 있으면 실제
  // 공제액보다 큰 금액이 표시됐다.
  // 증여세 모드의 같은 값은 「회차별 산출세액 합계 (참고)」라 만료 회차도 그대로 더한다(§58① 단서는 엔진이 최근 회차 ⑦에서 처리)
  const totalTaxPaid = gifts
    .filter((g) => mode !== "inheritance" || g.giftTaxTimeBarred !== true)
    .reduce((s, g) => s + g.giftTaxPaid, 0);

  if (total === 0 && outOfWindowTotal === 0) return null;

  const heirTotal =
    mode === "inheritance"
      ? gifts.filter((g) => g.isHeir).reduce((s, g) => s + g.giftAmount, 0)
      : null;
  const nonHeirTotal =
    mode === "inheritance"
      ? gifts.filter((g) => !g.isHeir).reduce((s, g) => s + g.giftAmount, 0)
      : null;

  // 영리법인 분해 (정정 E16·D6·D13 — indigo tone 유지, ↳ prefix로 분해 표시)
  // ⑩a 산출세액은 fallback 적용본으로 합산 — cgct=0 store 잔재가 합계 0·행 숨김을 유발하는 dual-truth 방지.
  // (표시 GiftRowEditor·API buildInput과 동일 single-source applyCorporateGiftTaxFallback)
  const corporateGifts = applyCorporateGiftTaxFallback(gifts).filter(
    (g) => g.beneficiaryType === "corporate",
  );
  const corporateTotal = corporateGifts.reduce((s, g) => s + g.giftAmount, 0);
  // §28 공제 대상 합계 — 제척기간 만료 회차는 뺀다(엔진 filterCreditableGifts와 같은 술어)
  const corporateComputedTaxTotal = corporateGifts
    .filter((g) => g.giftTaxTimeBarred !== true)
    .reduce((s, g) => s + (g.corporateGiftComputedTax ?? 0), 0);

  return (
    <div className="rounded-md border border-indigo-200 dark:border-indigo-700 bg-indigo-50 dark:bg-indigo-900/20 px-4 py-3 space-y-2">
      <p className="text-xs font-semibold text-indigo-700 dark:text-indigo-300">
        사전증여 합산 요약
      </p>
      {mode === "inheritance" && heirTotal !== null && nonHeirTotal !== null && (
        <>
          <div className="flex justify-between text-xs text-indigo-700 dark:text-indigo-400">
            <span>상속인 증여 합계 (10년 합산)</span>
            <span>{formatKRW(heirTotal)}</span>
          </div>
          <div className="flex justify-between text-xs text-indigo-700 dark:text-indigo-400">
            <span>비상속인 증여 합계 (5년 합산)</span>
            <span>{formatKRW(nonHeirTotal)}</span>
          </div>
          {corporateTotal > 0 && (
            <>
              <div className="flex justify-between text-xs text-indigo-700 dark:text-indigo-300 border-t border-indigo-200/50 pt-1">
                <span>↳ 🏢 영리법인 증여 (5년, §13①2호)</span>
                <span>{formatKRW(corporateTotal)}</span>
              </div>
              {corporateComputedTaxTotal > 0 && (
                <div className="flex justify-between text-xs text-indigo-700 dark:text-indigo-300">
                  <span>↳ 영리법인 증여세 산출세액 상당액 합계 (§28)</span>
                  <span>{formatKRW(corporateComputedTaxTotal)}</span>
                </div>
              )}
            </>
          )}
        </>
      )}
      {outOfWindow.length > 0 && (
        <div
          data-testid="prior-gift-out-of-window"
          className="flex justify-between text-xs text-indigo-700 dark:text-indigo-400"
        >
          <span>합산 기간 밖 {outOfWindow.length}건 (가산 제외)</span>
          <span>{formatKRW(outOfWindowTotal)}</span>
        </div>
      )}
      <div className="flex justify-between text-xs font-bold text-indigo-800 dark:text-indigo-200 border-t border-indigo-200 dark:border-indigo-700 pt-2">
        <span>증여가액 총합</span>
        <span>{formatKRW(total)}</span>
      </div>
      {totalTaxPaid > 0 && (
        <div className="flex justify-between text-xs text-indigo-700 dark:text-indigo-400">
          {/* 증여세 모드는 기납부 칸을 엔진이 쓰지 않는다(§58 공제는 앞 회차 산출세액 ⑦ 기준) — 이력 행의 회차별 산출세액 합계(참고) */}
          <span>{mode === "gift" ? "회차별 증여세 산출세액 합계 (참고)" : "기납부 증여세 합계 (§28 공제 대상)"}</span>
          <span>{formatKRW(totalTaxPaid)}</span>
        </div>
      )}
    </div>
  );
}
