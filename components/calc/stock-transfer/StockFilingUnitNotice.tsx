"use client";

/**
 * 가산세 입력 맞춤 안내 (ST-55)
 *
 * 종목마다 다르게 저장돼 있던 가산세 값을 하나로 맞춘 사실(`reconcileStockFilingUnit`)을 알린다 —
 * 알리지 않으면 저장해 둔 결과와 금액이 달라진 이유를 알 수 없다. 전 단계에서 보이고 인쇄에는 나가지 않는다.
 */

import { ToneCard } from "@/components/calc/shared/ToneCard";
import { Button } from "@/components/ui/button";
import type { StockFilingUnitNotice as Notice } from "@/lib/stores/calc-wizard-stock-filing-unit";

/** 값 뒤 조사 — 받침 없는 한글(「과소신고」·「아니요」)이면 「는」, 그 밖(금액·날짜)은 「은」 */
const topicParticle = (v: string) => {
  const code = v.charCodeAt(v.length - 1) - 0xac00;
  return code >= 0 && code < 11172 && code % 28 === 0 ? "는" : "은";
};

export function StockFilingUnitNotice({ notice, onDismiss }: { notice: Notice; onDismiss: () => void }) {
  return (
    <div data-testid="stock-filing-unit-notice" className="mb-4 print:hidden">
      <ToneCard tone="amber">
        <div className="space-y-1 text-xs leading-relaxed text-amber-800 dark:text-amber-200">
          <p>종목마다 다르게 저장돼 있던 가산세 입력을 하나로 맞췄습니다. 가산세는 신고 전체에 하나입니다.</p>
          <p>3단계에서 아래 값을 확인하세요. 저장해 둔 계산 결과와 가산세가 다를 수 있습니다.</p>
          <ul className="list-disc pl-4">
            {notice.adopted.map((a) => (
              <li key={a.label}>
                {a.label}: <span className="font-mono tabular-nums">{a.value}</span>
              </li>
            ))}
          </ul>
          {notice.dropped.map((d, i) => (
            <p key={i}>
              {d.itemName}에 있던 {d.label} {d.value}
              {topicParticle(d.value)} 쓰지 않습니다.
            </p>
          ))}
        </div>
        <Button type="button" variant="outline" size="sm" onClick={onDismiss}>
          확인
        </Button>
      </ToneCard>
    </div>
  );
}
