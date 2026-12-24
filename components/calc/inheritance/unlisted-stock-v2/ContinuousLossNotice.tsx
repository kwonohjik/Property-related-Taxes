"use client";

/**
 * ContinuousLossNotice — 「3년 계속 결손법인」 표시와 사업연도 ① 각 사업연도 소득금액이 어긋날 때의 안내.
 *
 * 표시는 영업권 합산 제외(상증령 §55③3호)와 최대주주 할증 판정에 쓰인다. 자동으로 바꾸지 않고 버튼을 눌렀을 때만 바꾼다.
 * 판정은 가감 후 순손익액이 아니라 ①(`taxableIncome`)로 본다. 0은 미입력과 구별되지 않아 어느 쪽으로도 세지 않는다.
 * 설계: docs/00-pm/unlisted-net-asset-adjustments.plan.md §5.4
 */

import { ToneCard } from "@/components/calc/shared/ToneCard";
import { VALUATION } from "@/lib/tax-engine/legal-codes";
import type { FiscalYearAdjustment } from "@/lib/tax-engine/types/unlisted-stock-valuation.types";

export interface ContinuousLossNoticeProps {
  fiscalYears: readonly FiscalYearAdjustment[];
  checked: boolean;
  onChange: (next: boolean) => void;
}

export function ContinuousLossNotice({ fiscalYears, checked, onChange }: ContinuousLossNoticeProps) {
  const incomes = fiscalYears.map((f) => f.taxableIncome);
  const allLoss = incomes.length === 3 && incomes.every((n) => n < 0);
  const anyProfit = incomes.some((n) => n > 0);
  if (checked ? !anyProfit : !allLoss) return null;

  return (
    <ToneCard tone="amber" className="py-2">
      <div data-testid="continuous-loss-notice" className="flex flex-wrap items-center justify-between gap-2 text-caption">
        <p>
          {checked
            ? "「3년 계속 결손법인」으로 표시했지만 소득금액이 양수인 사업연도가 있습니다."
            : "3개 사업연도의 소득금액이 모두 결손입니다. 「3년 계속 결손법인」에 해당하는지 확인하세요."}{" "}
          표시하면 영업권을 합산하지 않습니다({VALUATION.UNLISTED_GOODWILL_EXCLUDE_CONTINUOUS_LOSS}). 최대주주 할증 판정에도 쓰입니다.
        </p>
        <button
          type="button"
          data-testid="continuous-loss-apply"
          onClick={() => onChange(!checked)}
          className="rounded border border-amber-400 px-2 py-0.5 font-semibold text-amber-900 hover:bg-amber-100 dark:border-amber-600 dark:text-amber-200 dark:hover:bg-amber-900/40"
        >
          {checked ? "표시 해제" : "3년 계속 결손법인으로 표시"}
        </button>
      </div>
    </ToneCard>
  );
}
