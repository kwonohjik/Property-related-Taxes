"use client";

/**
 * 「신고서 항목 주석」 — 주식 신고서 양식에서 뺀 항목명 괄호(조문·산식·설명)·표 아래 안내(`stockFilingAnnotationLines`).
 * 결과 「핵심 결과」 카드 끝에 싣는다(2026-12-18 사용자 결정 Q-3 — 새 카드가 아니라 기존 결과 카드 안).
 */
export function StockFilingAnnotations({ lines }: { lines: readonly string[] }) {
  if (lines.length === 0) return null;
  return (
    <div data-testid="stock-filing-annotations" className="rounded-lg border border-slate-200 dark:border-slate-700 px-3 py-2">
      <p className="text-xs font-semibold text-slate-700 dark:text-slate-300 mb-1">신고서 항목 주석</p>
      <ul className="space-y-0.5 text-caption text-muted-foreground leading-snug">
        {lines.map((line) => (
          <li key={line}>※ {line}</li>
        ))}
      </ul>
    </div>
  );
}
