"use client";

import { Children } from "react";

/**
 * 「신고서 항목 주석」 목록 — 신고서 양식에서 뺀 설명(칸 주석·산식 설명·서식 밖 안내)을 결과 카드 안에 싣는다.
 *
 * 신고서 양식에는 항목명과 금액만 둔다(2026-12-18 사용자 요청 · 계획서 `filing-form-annotation-cleanup.plan.md`).
 * 줄이 없으면 그리지 않는다.
 */
export function FilingAnnotationList({
  lines,
  title = "신고서 항목 주석",
  testId = "filing-annotation-list",
}: {
  lines: readonly string[];
  title?: string;
  testId?: string;
}) {
  const unique = [...new Set(lines.filter((l) => l.trim() !== ""))];
  if (unique.length === 0) return null;
  return (
    <div data-testid={testId} className="rounded-lg border border-slate-200 dark:border-slate-700 px-3 py-2">
      <p className="text-xs font-semibold text-slate-700 dark:text-slate-300 mb-1">{title}</p>
      <ul className="space-y-0.5 text-caption text-muted-foreground leading-snug">
        {unique.map((line) => (
          <li key={line}>※ {line}</li>
        ))}
      </ul>
    </div>
  );
}

/**
 * 서식 replica(별지 제10호의3·4 등) 테두리 **밖**에 붙는 「신고서 항목 주석」 상자 — 문단을 그대로 받는다.
 *
 * 조건부 문단(`{조건 && …}`)이 하나도 그려지지 않으면 제목만 남지 않도록 아무것도 그리지 않는다.
 */
export function FilingNotesFrame({ children, testId }: { children: React.ReactNode; testId?: string }) {
  if (Children.toArray(children).length === 0) return null;
  return (
    <div
      data-testid={testId}
      className="rounded-lg border border-slate-200 dark:border-slate-700 px-3 py-2 space-y-0.5 text-muted-foreground"
    >
      <p className="text-xs font-semibold text-slate-700 dark:text-slate-300">신고서 항목 주석</p>
      {children}
    </div>
  );
}
