"use client";

/**
 * 건물(토지 제외) · 같은 날 매수 — 취득시·양도시 기준시가 **합계**(읽기 전용).
 *
 * 값은 자산 패치 적용 시 `withBuildingStdTotals`(`lib/calc/building-std-two-parts.ts`)가 「토지분 + 건물분」으로 쓴다.
 * 저장된 총액이 「토지분 + 건물분」(`expected`)과 다르면 — 이 기능 이전에 저장한 값(건물분 빈칸)이거나 다른 칸의 공시지가 조회가
 * 토지분만 쓴 값이다 — 계산에 쓰지 않는다(⑧ `buildingStd*PartsError`가 막는다 · Q-2 a · 계획서 building-std-land-only-other-paths P1).
 */
import { parseAmount } from "@/lib/calc/number-parse";

interface Props {
  label: string;
  total: string;
  /** 토지분 + 건물분 — `buildingAcqStdExpected`·`buildingTransferStdExpected`(⑧과 같은 함수). 둘 중 하나라도 없으면 빈 값. */
  expected: string;
  testId: string;
  /** 두 부분 칸의 위치(안내 문구) — 기본 「아래 두 칸」. 소유자 분리 매매 환산(V-6)은 위 축 A 카드에 있다. */
  partsWhere?: string;
}

export function BuildingStdTwoPartsTotal({ label, total, expected, testId, partsWhere = "아래 두 칸" }: Props) {
  const totalNum = parseAmount(total ?? "");
  const legacy = totalNum > 0 && String(totalNum) !== expected;
  // 두 부분은 다 찼는데 총액이 비었다 — 기록 시점을 놓친 값(옛 저장값 아님). 「—」만 두면 이유를 알 수 없어 ⑧과 같은 안내를 둔다.
  const unrecorded = !(totalNum > 0) && expected !== "";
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
          전에 저장한 {label} {totalNum.toLocaleString("ko-KR")}원은 토지분만 들어 있거나 {partsWhere}의 합과 달라 계산에 쓰지 않습니다. 토지 공시지가나 건물 기준시가를 다시 입력하면 합계를 다시 계산합니다.
        </p>
      )}
      {unrecorded && (
        <p className="text-xs text-amber-700 dark:text-amber-300" data-testid={`${testId}-unrecorded`}>
          {label} 합계가 아직 기록되지 않았습니다. {partsWhere} 중 토지 공시지가나 건물 기준시가를 다시 입력하면 합계를 계산합니다.
        </p>
      )}
    </div>
  );
}
