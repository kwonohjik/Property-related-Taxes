"use client";

/**
 * CrossHoldingResultCard — 다른 비상장법인 주식 보유 평가 결과 (상호출자 연립방정식)
 *
 * crossHoldingReflection echo 표시: 1주당가액 + Max(장부,보충적) + ②평가차액 주입액.
 * 결과는 evaluateUnlistedStockV2(input).crossHoldingReflection 실시간 호출.
 *
 * Design: docs/02-design/features/inheritance-unlisted-stock-cross-holding.ui.design.md §4
 */

import { useMemo } from "react";
import { evaluateUnlistedStockV2 } from "@/lib/tax-engine/property-valuation/unlisted-orchestrator";
import { ToneCard } from "@/components/calc/shared/ToneCard";
import { otherHoldingDisplayName } from "@/lib/tax-engine/property-valuation/evaluation-delta-holding-link";
import type { UnlistedStockValuationInput } from "@/lib/tax-engine/types/unlisted-stock-valuation.types";

const won = (n: number) => n.toLocaleString("ko-KR");

export function CrossHoldingResultCard({
  input,
  sectionNum,
}: {
  input: UnlistedStockValuationInput;
  sectionNum?: number;
}) {
  const reflection = useMemo(() => {
    try {
      if (input.totalShares <= 0 || input.ownedShares <= 0) return null;
      return evaluateUnlistedStockV2(input).crossHoldingReflection ?? null;
    } catch {
      return null;
    }
  }, [input]);

  if (!reflection) return null;

  return (
    <ToneCard
      tone="emerald"
      sectionNum={sectionNum}
      title="다른 비상장법인 주식 평가 (상호출자 연립방정식 — 평가준칙 §60②)"
    >
      <table className="w-full text-caption">
        <thead>
          <tr className="text-muted-foreground">
            <th className="text-left font-medium">발행법인</th>
            <th className="text-right font-medium">1주당 평가액</th>
            <th className="text-right font-medium">장부가액</th>
            <th className="text-right font-medium">보충적평가</th>
            <th className="text-right font-medium">적용액(Max)</th>
          </tr>
        </thead>
        <tbody>
          {reflection.appliedHoldings.map((h) => {
            const perShare = reflection.solution.perShareSupplementary[h.rowId];
            return (
              <tr key={h.rowId} className="border-t border-emerald-100">
                {/* rowId는 crypto.randomUUID() 또는 `oh-<타임스탬프>-<랜덤>` 내부 식별자다 —
                    미입력 fallback으로 화면에 노출하면 안 된다(보유주식 전체 목록 순번 라벨 — 평가차액 행 연결 선택과 같다). */}
                <td className="py-1">{otherHoldingDisplayName(input.otherUnlistedHoldings, h.rowId)}</td>
                <td className="text-right font-mono tabular-nums">{won(perShare ?? 0)}</td>
                <td className="text-right font-mono tabular-nums">{won(h.bookValue)}</td>
                <td className="text-right font-mono tabular-nums">{won(h.supplementaryValue)}</td>
                <td className="text-right font-mono tabular-nums font-semibold">{won(h.appliedValue)}</td>
              </tr>
            );
          })}
        </tbody>
      </table>

      <div className="rounded bg-emerald-100/60 px-2 py-1.5 text-caption text-emerald-800 dark:text-emerald-200 dark:bg-emerald-900/40">
        ②평가차액 자동 주입액 ={" "}
        <span className="font-mono tabular-nums font-semibold">
          {won(reflection.assetValuationDeltaInjection)}
        </span>{" "}
        원 (적용액 − 장부가액 합계 — 순자산가액에 반영됨)
      </div>
      {/* 적용액이 장부가액 이하면 주입액 0 — «이미 더해졌다»가 사실이 아니므로 숨긴다(주입액은 음수가 되지 않는다) */}
      {reflection.assetValuationDeltaInjection > 0 && (
        <ToneCard tone="amber" className="py-2">
          <p data-testid="cross-holding-double-entry-notice" className="text-caption">
            이 주입액은 순자산가액에 이미 더해졌습니다. 같은 주식의 평가차액을 「평가차액」 행·총액 칸이나 순자산가액
            표의 ② 칸에 다시 넣으면 두 번 더해집니다.
          </p>
        </ToneCard>
      )}
    </ToneCard>
  );
}
