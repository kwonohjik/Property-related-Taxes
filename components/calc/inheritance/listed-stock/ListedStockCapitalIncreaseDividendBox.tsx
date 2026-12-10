"use client";

/**
 * §63②3호 신주 — 배당차액 자동 산출 박스 (읽기 전용)
 *
 * 시행규칙 §18②: 배당차액 = 액면 × 직전기 배당률 × (신주발행일이 속하는 사업연도개시일부터
 * 배당기산일 전일까지의 일수 ÷ 365). 직접 입력 칸은 없다 — 값은 `calcDividendDifferenceSection18_2`
 * (엔진·⑧·Zod와 같은 함수) 결과를 그대로 보여 준다. store에는 쓰지 않는다.
 */

import { useMemo } from "react";
import { Frac } from "@/components/calc/results/shared/FormulaParts";
import { ToneCard } from "@/components/calc/shared/ToneCard";
import { calcDividendDifferenceSection18_2 } from "@/lib/tax-engine/property-valuation/dividend-difference-section-63-2-3";
import type { EstateItem } from "@/lib/tax-engine/types/inheritance-gift.types";

const won = (n: number) => `${n.toLocaleString("ko-KR")}원`;

export function ListedStockCapitalIncreaseDividendBox({ item }: { item: EstateItem }) {
  const diff = useMemo(
    () =>
      calcDividendDifferenceSection18_2({
        faceValuePerShare: item.faceValuePerShare,
        priorDividendRate: item.priorDividendRate,
        dividendFiscalYearStartDate: item.dividendFiscalYearStartDate,
        dividendBaseDate: item.dividendBaseDate,
        dividendBaseDateSameAsListed: item.dividendBaseDateSameAsListed,
      }),
    [
      item.faceValuePerShare,
      item.priorDividendRate,
      item.dividendFiscalYearStartDate,
      item.dividendBaseDate,
      item.dividendBaseDateSameAsListed,
    ],
  );

  if (!diff.ok) {
    return (
      <ToneCard tone="amber" title="배당차액 (시행규칙 §18②) — 입력이 더 필요합니다">
        <p className="text-xs" data-testid="ls-capinc-dividend-pending">
          {diff.error}
        </p>
      </ToneCard>
    );
  }

  if (item.dividendBaseDateSameAsListed) {
    return (
      <ToneCard tone="sky" title="배당차액 (시행규칙 §18②)">
        <p className="text-sm" data-testid="ls-capinc-dividend-diff">
          배당기산일이 기존 상장주식과 같아 배당차액을 차감하지 않습니다 (0원)
        </p>
      </ToneCard>
    );
  }

  return (
    <ToneCard tone="sky" title="배당차액 (시행규칙 §18② 산식 자동 계산)" bodyClassName="space-y-1">
      <dl className="grid grid-cols-[1fr_auto] gap-x-3 gap-y-1 text-sm">
        <dt>⑫ 직전기 배당액 (1주당 액면가 × 직전기 배당률)</dt>
        <dd className="text-right font-mono tabular-nums whitespace-nowrap" data-testid="ls-capinc-prior-dividend">
          {won(diff.priorDividendAmount)}
        </dd>
        <dt>⑭ 사업연도개시일부터 배당기산일 전일까지의 일수</dt>
        <dd className="text-right font-mono tabular-nums whitespace-nowrap" data-testid="ls-capinc-days">
          {diff.days.toLocaleString("ko-KR")}일
        </dd>
        <dt className="font-semibold">
          ⑮ 배당차액 = ⑫ × <Frac top="⑭" bottom="365" />
        </dt>
        <dd className="text-right font-mono tabular-nums whitespace-nowrap font-semibold" data-testid="ls-capinc-dividend-diff">
          {won(diff.dividendDifference)}
        </dd>
      </dl>
    </ToneCard>
  );
}
