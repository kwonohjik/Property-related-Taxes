"use client";

/** §45 증여추정 배제기준(사무처리규정 §42) 판정 결과 */

import { formatKRW } from "@/components/calc/inputs/CurrencyInput";
import { ToneCard } from "@/components/calc/shared/ToneCard";
import type { DeemedGiftResult } from "@/lib/tax-engine/gift-deemed/types";

export function FundExclusionSection({ result }: { result: DeemedGiftResult }) {
  const judgment = result.fundExclusion;
  if (!judgment) return null;

  if (!judgment.rows) {
    // 판정하지 않은 사실은 증여추정액이 나온 경우에만 의미가 있다
    if (!result.applied) return null;
    return (
      <div data-testid="deemed-fund-exclusion">
        <ToneCard tone="amber">
          <p className="text-sm">
            {judgment.status === "before_criteria"
              ? "증여추정 배제기준은 적용하지 않았습니다 — 2020.7.20. 전 취득·상환분은 당시 사무처리규정을 확인해야 합니다."
              : "확인 필요: 증여추정 배제기준(사무처리규정 §42)을 판정하지 않았습니다. 연령과 직전 10년 합계를 입력하면 판정합니다."}
          </p>
        </ToneCard>
      </div>
    );
  }

  return (
    <div data-testid="deemed-fund-exclusion">
      <ToneCard tone="emerald">
        <p className="text-sm font-semibold">
          증여추정 배제기준 (사무처리규정 §42) — {judgment.status === "excluded" ? "배제" : "배제되지 않음"}
        </p>
        <table className="mt-2 w-full text-sm">
          <thead>
            <tr className="text-xs text-muted-foreground">
              <th className="py-1 text-left font-medium">10년 합계 (이번 건 포함)</th>
              <th className="py-1 text-right font-medium">금액</th>
              <th className="py-1 text-right font-medium">기준</th>
              <th className="py-1 text-right font-medium">판정</th>
            </tr>
          </thead>
          <tbody>
            {judgment.rows.map((row) => (
              <tr key={row.category} className="border-t border-emerald-100 dark:border-emerald-900">
                <td className="py-1.5">{row.label}</td>
                <td className="py-1.5 text-right font-mono tabular-nums whitespace-nowrap">{formatKRW(row.amount)}</td>
                <td className="py-1.5 text-right font-mono tabular-nums whitespace-nowrap">{formatKRW(row.limit)}</td>
                <td className="py-1.5 text-right whitespace-nowrap">{row.below ? "미달" : "기준 이상"}</td>
              </tr>
            ))}
          </tbody>
        </table>
        <p className="mt-2 text-xs text-muted-foreground">
          네 항목이 모두 기준에 미달해야 배제합니다. 타인에게서 증여받은 사실이 확인되는 금액은 배제기준과 관계없이 과세
          대상입니다 (§42②).
        </p>
      </ToneCard>
    </div>
  );
}
