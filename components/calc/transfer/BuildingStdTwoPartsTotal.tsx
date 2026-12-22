"use client";

/**
 * 건물(토지 제외) · 같은 날 매수 — 취득시·양도시 기준시가 **합계**(읽기 전용).
 *
 * 값은 자산 패치 적용 시 `withBuildingStdTotals`(`lib/calc/building-std-two-parts.ts`)가 「토지분 + 건물분」으로 쓴다.
 * 건물분이 비어 있는데 총액이 남아 있으면 이 기능 이전에 저장한 값이다 — 토지분만 들어 있을 수 있어 계산에 쓰지 않는다(⑧이 막는다 · Q-2 a).
 */
import { parseAmount } from "@/lib/calc/number-parse";

interface Props {
  label: string;
  total: string;
  buildingPart: string | undefined;
  testId: string;
}

export function BuildingStdTwoPartsTotal({ label, total, buildingPart, testId }: Props) {
  const totalNum = parseAmount(total ?? "");
  const legacy = totalNum > 0 && !(parseAmount(buildingPart ?? "") > 0);
  return (
    <div className="space-y-1" data-testid={testId}>
      <div className="flex items-baseline justify-between gap-3 rounded-md border px-3 py-2">
        <span className="text-sm font-medium">{label} 합계 (토지분 + 건물분)</span>
        <span className="text-right font-mono tabular-nums whitespace-nowrap text-sm" data-testid={`${testId}-value`}>
          {totalNum > 0 && !legacy ? `${totalNum.toLocaleString("ko-KR")}원` : "—"}
        </span>
      </div>
      {legacy && (
        <p className="text-xs text-amber-700 dark:text-amber-300" data-testid={`${testId}-legacy`}>
          전에 저장한 {label} {totalNum.toLocaleString("ko-KR")}원은 토지분만 들어 있을 수 있어 계산에 쓰지 않습니다. 건물 기준시가를 입력하면 합계를 다시 계산합니다.
        </p>
      )}
    </div>
  );
}
