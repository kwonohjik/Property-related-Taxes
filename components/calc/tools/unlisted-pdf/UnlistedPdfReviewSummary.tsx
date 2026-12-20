"use client";

/** 분석 결과 첫 카드 — 찾은 문서 · 빠진 서식(계획 v3 §2.2 ③) · 진행할 수 없는 사유 · 고지. 설계 §4.5 */
import { ToneCard } from "@/components/calc/shared/ToneCard";
import { TONE } from "@/components/calc/shared/tones";
import { UNLISTED_AI_DOC_LABELS } from "@/lib/calc/unlisted-stock-ai-labels";
import type { UnlistedAiExtractResult } from "@/lib/unlisted-stock-ai/route-contract";
import type { MissingDocument } from "@/lib/unlisted-stock-ai/classify";
import { missingFormBlockerKind } from "@/lib/unlisted-stock-ai/build-fragment";
import { UnlistedPdfUsageLine } from "./UnlistedPdfProgressStep";

export function UnlistedPdfReviewSummary({ result, missing, blockers: allBlockers, notices }: { result: UnlistedAiExtractResult; missing: MissingDocument[]; blockers: string[]; notices: string[] }) {
  const failed = new Set(result.findings.filter((f) => f.kind === "extraction_failed").flatMap((f) => f.docRefs));
  // 빠진 서식 카드가 이미 보이는 차단은 다시 적지 않는다(차단 자체 — 추가 버튼 꺼짐 — 는 그대로)
  const shownInCard = new Set(missing.filter((m) => m.level === "block").map((m) => m.kind));
  const blockers = allBlockers.filter((b) => { const k = missingFormBlockerKind(b); return !(k && shownInCard.has(k)); });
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
      {missing.length > 0 && (
        <div data-testid="unlisted-pdf-missing-docs">
          <ToneCard tone={missing.some((m) => m.level === "block") ? "rose" : "amber"} title={`빠진 서식 ${missing.length}건`}>
            <ul className="space-y-1 text-sm">
              {missing.map((m) => (
                <li key={m.text} className={m.level === "block" ? TONE.rose.title : TONE.amber.title} data-testid={`unlisted-pdf-missing-${m.kind}`} data-level={m.level}>
                  {m.level === "block" ? "✕" : "!"} {m.text}
                </li>
              ))}
            </ul>
          </ToneCard>
        </div>
      )}
      <UnlistedPdfUsageLine usage={result.usage} />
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
