"use client";

/** 분석 진행 — 단계별 상태 + 비용(호출 합산, 정가 기준 추정). 설계 §4.4 */
import { PROGRESS_STAGES, type ProgressState } from "@/lib/calc/unlisted-stock-ai-progress";
import type { UnlistedAiUsage } from "@/lib/unlisted-stock-ai/route-contract";

const MARK = { pending: "○", running: "◐", done: "✓" } as const;

export function UnlistedPdfProgressStep({ progress }: { progress: ProgressState }) {
  const u = progress.usage;
  return (
    <div className="space-y-3" data-testid="unlisted-pdf-progress">
      <p className="text-sm">분석 중입니다 — 보통 1~3분 걸립니다(스캔 쪽이 많으면 더 걸립니다).</p>
      <ol className="space-y-1.5 text-sm">
        {PROGRESS_STAGES.map(({ stage, label }) => {
          const st = progress.stages[stage];
          return (
            <li key={stage} data-testid={`unlisted-pdf-stage-${stage}`} data-status={st.status}>
              <span className="mr-2 inline-block w-4 text-center">{MARK[st.status]}</span>
              {label}
              {st.total > 0 && stage !== "inspect" && (
                <span className="ml-2 text-right font-mono tabular-nums text-caption text-muted-foreground">
                  {st.done}/{st.total}
                </span>
              )}
              {stage === "extract" && st.labels.length > 0 && (
                <span className="ml-2 text-caption text-muted-foreground">마지막: {st.labels[st.labels.length - 1]}</span>
              )}
            </li>
          );
        })}
      </ol>
      {u && <UnlistedPdfUsageLine usage={u} />}
    </div>
  );
}

/** 비용 줄 — 구독 CLI로 부르면 API 요금이 없으므로 금액은 「API였다면」 환산으로만 보인다 */
export function UnlistedPdfUsageLine({ usage: u }: { usage: UnlistedAiUsage }) {
  const amount = (
    <>
      {u.costPartial ? "(일부 호출 제외) " : ""}
      <b>${u.costUsd.toFixed(3)}</b>
    </>
  );
  return (
    <p className="text-caption text-muted-foreground" data-testid="unlisted-pdf-usage" data-billing={u.subscription ? "subscription" : "api"}>
      {u.subscription ? (
        <>
          Claude 구독으로 분석 — API 요금 없음(구독 사용 한도에서 차감) · API로 썼다면 약 {amount} (정가 환산 추정 · 호출 {u.calls}회 합산)
        </>
      ) : (
        <>
          이번 분석 비용 약 {amount} (정가 기준 추정 · 호출 {u.calls}회 합산)
        </>
      )}
    </p>
  );
}
