"use client";

/**
 * 공통 필요경비를 나눈 기준의 「확인 필요」 (결정 Q-25·Q-26) — 엔진이 `commonExpenseSplit`을 실은 종목에만 그린다.
 * `saleDates`가 있으면 한 세율만 적용되는 종목이고, 나눈 금액은 기본공제를 매도일에 나누는 데만 쓰인다.
 * 증여세 상당액 한도의 「확인 필요」(Q-23)와 겹치면 이 카드가 한 문장으로 함께 알린다.
 */

import type { StockTransferResult } from "@/lib/tax-engine/stock-transfer/types/stock-transfer.types";
import { ToneCard } from "@/components/calc/shared/ToneCard";
import { FormulaText } from "@/components/calc/results/shared/FormulaParts";
import { STOCK_FACILITY_RIGHT } from "@/lib/tax-engine/legal-codes/stock-facility-right";

const n = (v: number) => v.toLocaleString("ko-KR");

export function StockCommonExpenseSplitCard({ result, itemLabel }: { result: StockTransferResult; itemLabel?: string }) {
  const split = result.commonExpenseSplit;
  if (!split) return null;
  const capUnconfirmed = result.carryoverDetail?.units?.some((u) => u.giftTaxCap?.apportionUnconfirmed);
  return (
    <div data-testid="common-expense-split">
      <ToneCard tone="amber" title={`${itemLabel ? `${itemLabel} · ` : ""}확인 필요 — 종목 전체 필요경비를 나눈 기준`}>
        <p className="text-xs font-mono tabular-nums text-amber-900 dark:text-amber-200">
          <FormulaText
            value={`나눈 공통 필요경비 ${n(split.short + split.long)} = ${
              split.saleDates
                ? split.saleDates.map((s) => `${s.date} 매도분 ${n(s.amount)}`).join(" + ")
                : `단기분 ${n(split.short)} + 장기분 ${n(split.long)}`
            }`}
          />
        </p>
        <p className="text-xs text-amber-900 dark:text-amber-200">
          종목 전체의 양도비 등 필요경비를{" "}
          {split.basis === "shares_and_sale"
            ? "의제취득일 전 매수 건의 몫은 양도 주식수 비율로 먼저 가르고, 나머지는 양도가액 비율로 나눠"
            : "양도가액 비율로 나눠"}{" "}
          {split.saleDates
            ? "매도일마다 뺐습니다. 매도일별 금액은 기본공제를 나누는 데만 쓰이며 이 종목의 양도소득금액은 바뀌지 않습니다. 다른 종목과 함께 신고하므로 나누는 기준에 따라 전체 세액이 달라질 수 있습니다."
            : split.short > 0 && split.long > 0
              ? "1년 미만 보유분과 1년 이상 보유분에서 각각 뺐습니다. 나누는 기준에 따라 세액이 달라질 수 있습니다."
              : "매도일마다 뺐습니다. 매도일별 금액은 기본공제를 나누는 데 쓰입니다. 나누는 기준에 따라 세액이 달라질 수 있습니다."}{" "}
          나누는 기준을 정한 법령이나 해석례는 확인하지 못했습니다.
          {capUnconfirmed &&
            ` 증여 건마다 구한 증여세 상당액의 한도에도 같은 기준을 썼습니다(${STOCK_FACILITY_RIGHT.CARRYOVER_GIFT_TAX}).`}
        </p>
      </ToneCard>
    </div>
  );
}
