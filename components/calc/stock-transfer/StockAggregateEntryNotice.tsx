"use client";

/**
 * 이력 → 합산신고 진입 안내 (ST-56)
 *
 * 합산 진입은 예정신고의 가산세 선언과 신고일을 확정신고에 싣지 않고 비운다(`buildStockAggregateSession`).
 * 비운 사실과 다시 적을 곳을 알린다 — 진입은 1단계, 신고일 칸은 3단계라 입력 단계 전부에서 보인다.
 */

import { ToneCard } from "@/components/calc/shared/ToneCard";

export function StockAggregateEntryNotice({ clearedFrom }: { clearedFrom: string[] }) {
  return (
    <div data-testid="stock-aggregate-entry-notice" className="mb-4">
      <ToneCard tone="sky">
        <div className="space-y-1 text-xs leading-relaxed text-sky-700 dark:text-sky-300">
          <p>이력에서 합산신고로 들어와 신고일과 가산세 칸을 비웠습니다.</p>
          <p>
            예정신고와 관련하여 가산세가 부과되는 부분에는 확정신고의 신고불성실가산세를 다시 적용하지
            않습니다(국세기본법 §47조의2⑤·§47조의3⑥).
          </p>
          <p>
            3단계에서 확정신고의 신고일을 적으세요. 확정신고 자체에 신고 위반이 있거나 아직 내지 않은 세액이
            있으면 3단계에서 새로 입력하세요.
          </p>
          {clearedFrom.length > 0 && <p>가산세 입력을 비운 종목: {clearedFrom.join(", ")}</p>}
        </div>
      </ToneCard>
    </div>
  );
}
