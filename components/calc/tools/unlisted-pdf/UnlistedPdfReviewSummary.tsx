"use client";

/** 분석 결과 첫 카드 — 찾은 문서 · 진행할 수 없는 사유 · 고지. 설계 §4.5 */
import { ToneCard } from "@/components/calc/shared/ToneCard";
import { UNLISTED_AI_DOC_LABELS } from "@/lib/calc/unlisted-stock-ai-labels";
import type { UnlistedAiExtractResult } from "@/lib/unlisted-stock-ai/route-contract";

export function UnlistedPdfReviewSummary({ result, blockers, notices }: { result: UnlistedAiExtractResult; blockers: string[]; notices: string[] }) {
  const failed = new Set(result.findings.filter((f) => f.kind === "extraction_failed").flatMap((f) => f.docRefs));
  return (
    <div className="space-y-3">
      <ToneCard tone="sky" title={`찾은 문서 ${result.documents.length}건`}>
        <ul className="space-y-0.5 text-sm" data-testid="unlisted-pdf-documents">
          {result.documents.map((d) => (
            <li key={d.docKey} data-testid={`unlisted-pdf-doc-${d.kind}-${(d.fiscalYearEnd || d.baseDate || "-").slice(0, 4)}`}>
              {failed.has(d.docKey) ? "✕" : "✓"} {UNLISTED_AI_DOC_LABELS[d.kind]}
              <span className="ml-2 text-caption text-muted-foreground">
                {d.fiscalYearEnd || d.baseDate || "기준일 없음"} · {d.pages.join("·")}쪽{failed.has(d.docKey) ? " · 읽지 못함" : ""}
              </span>
            </li>
          ))}
        </ul>
      </ToneCard>
      <p className="text-caption text-muted-foreground" data-testid="unlisted-pdf-usage">
        이번 분석 비용 약 {result.usage.costPartial ? "(일부 호출 제외) " : ""}
        <b>${result.usage.costUsd.toFixed(3)}</b> (정가 기준 추정 · 호출 {result.usage.calls}회 합산)
      </p>
      {blockers.length > 0 && (
        <div data-testid="unlisted-pdf-blockers">
          <ToneCard tone="rose" title="이 자료로는 종목을 만들 수 없습니다">
            {blockers.map((m) => (
              <p key={m} className="text-sm">{m}</p>
            ))}
          </ToneCard>
        </div>
      )}
      {notices.length > 0 && (
        <div data-testid="unlisted-pdf-notices">
          <ToneCard tone="amber" title="확인할 점">
            <ul className="list-disc space-y-1 pl-4 text-sm">
              {notices.map((m) => (
                <li key={m}>{m}</li>
              ))}
            </ul>
          </ToneCard>
        </div>
      )}
    </div>
  );
}
