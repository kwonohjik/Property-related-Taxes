"use client";

/**
 * 질문 표 — 문서에 근거가 있는 질문 + 맨 아래 「문서로 확인할 수 없는 사항」 묶음(D-18). 행마다 답(「모름」 없음 — D-11).
 * 미답 질문은 rose 테두리. 설계 §4.6.
 * 작성방법 문언·조문이 답을 정한 자리는 질문이 아니라 「자동 판정」 묶음에 근거와 함께 보이고, 「바꾸기」로 직접 답할 수 있다(Q-A).
 */
import { useState } from "react";
import { ToneCard } from "@/components/calc/shared/ToneCard";
import { TONE } from "@/components/calc/shared/tones";
import { Button } from "@/components/ui/button";
import { autoDecisionText, questionText } from "@/lib/calc/unlisted-stock-ai-questions";
import type { PendingItem } from "@/lib/unlisted-stock-ai/pending";
import type { UnlistedAiAnswer, UnlistedAiAnswers } from "@/lib/unlisted-stock-ai/answers";
import type { ManualDocsIssue } from "@/lib/unlisted-stock-ai/manual-docs";
import { UnlistedPdfAnswerField, type AnswerContext } from "./UnlistedPdfAnswerField";

const cardTestId = (id: string) => `unlisted-pdf-q-${id.replace(/[^\w-]/g, "_")}`;

/** 화면 순서(문서 근거 질문 → 하단 묶음) */
const displayOrder = (questions: PendingItem[]) => [...questions.filter((p) => !p.outsideDocuments), ...questions.filter((p) => p.outsideDocuments)];

/**
 * 「이 내용으로 비상장주식 추가」가 꺼진 이유 — 버튼 옆 한 줄(계획 question-display-fixes §3).
 * 차단 사유가 있으면 그 문장, 다음은 맨 위 입력란의 빈 필수 칸(계획 v3 §3.3 ⑤), 없으면 답하지 않은 질문 수와 화면에서 첫째인 질문 + 그 자리로 이동.
 */
const focusInto = (testId: string) => {
  const el = document.querySelector<HTMLElement>(`[data-testid="${testId}"]`);
  el?.scrollIntoView({ block: "center" });
  // 입력 칸이 먼저 — 행 머리의 「삭제」 버튼으로 가지 않게
  (el?.querySelector<HTMLElement>("input, textarea, select") ?? el?.querySelector<HTMLElement>("button, [tabindex]:not([tabindex='-1'])"))?.focus();
};

export function UnlistedPdfAddReason({ questions, unanswered, blockers, inputIssues = [] }: { questions: PendingItem[]; unanswered: PendingItem[]; blockers: string[]; inputIssues?: ManualDocsIssue[] }) {
  const open = new Set(unanswered.map((p) => p.id));
  const first = displayOrder(questions).find((p) => open.has(p.id));
  if (blockers.length > 0) {
    return <p className="mr-auto text-caption text-muted-foreground" data-testid="unlisted-pdf-add-reason">{blockers[0]}{blockers.length > 1 ? ` 외 ${blockers.length - 1}건` : ""}</p>;
  }
  if (inputIssues.length > 0) {
    return (
      <p className="mr-auto flex flex-wrap items-center gap-x-2 text-caption text-muted-foreground" data-testid="unlisted-pdf-add-reason">
        <span>입력란 빈 칸 {inputIssues.length}건 — 첫째: {inputIssues[0].text}</span>
        <Button type="button" variant="link" size="sm" className="h-auto p-0 text-caption" onClick={() => focusInto(inputIssues[0].testId)} data-testid="unlisted-pdf-add-reason-go">
          그 칸으로 이동
        </Button>
      </p>
    );
  }
  if (!first) return null;
  const title = questionText(first).title;
  const go = () => focusInto(cardTestId(first.id));
  return (
    <p className="mr-auto flex flex-wrap items-center gap-x-2 text-caption text-muted-foreground" data-testid="unlisted-pdf-add-reason">
      <span>
        답하지 않은 질문 {unanswered.length}건 — 첫째: {first.code} {title.length > 40 ? `${title.slice(0, 40)}…` : title}
      </span>
      <Button type="button" variant="link" size="sm" className="h-auto p-0 text-caption" onClick={go} data-testid="unlisted-pdf-add-reason-go">
        그 질문으로 이동
      </Button>
    </p>
  );
}

function QuestionCard({ p, answer, open, onAnswer, ctx }: { p: PendingItem; answer: UnlistedAiAnswer | undefined; open: boolean; onAnswer: (a: UnlistedAiAnswer) => void; ctx: AnswerContext }) {
  const t = questionText(p);
  return (
    <li
      className={`space-y-2 rounded-md border p-3 ${open ? "border-rose-300 dark:border-rose-800" : "border-border"}`}
      data-testid={cardTestId(p.id)}
      data-answered={open ? "no" : "yes"}
    >
      <p className="text-sm">
        <span className={`mr-2 rounded px-1.5 py-0.5 text-micro ${TONE.amber.badge}`}>{p.code}</span>
        {t.title}
      </p>
      {t.detail && <p className="text-caption text-muted-foreground">{t.detail}</p>}
      {p.related && p.related.length > 0 && (
        <ul className="text-caption text-muted-foreground">
          {p.related.map((r) => (
            <li key={`${r.label}-${r.amount}`}>
              참고 — {r.label}: <span className="font-mono tabular-nums">{r.amount.toLocaleString("ko-KR")}</span>
            </li>
          ))}
        </ul>
      )}
      <UnlistedPdfAnswerField p={p} value={answer} onChange={onAnswer} ctx={ctx} />
    </li>
  );
}

function AutoDecisionRow({ p, answer, onAnswer, ctx }: { p: PendingItem; answer: UnlistedAiAnswer | undefined; onAnswer: (a: UnlistedAiAnswer) => void; ctx: AnswerContext }) {
  const [editing, setEditing] = useState(false);
  const auto = p.auto!;
  const current = answer ?? auto.answer;
  const tid = `unlisted-pdf-auto-${p.id.replace(/[^\w-]/g, "_")}`;
  return (
    <li className="space-y-1 rounded-md border border-border p-3" data-testid={tid} data-overridden={answer ? "yes" : "no"}>
      <div className="flex items-start justify-between gap-2">
        <p className="text-sm">
          {autoDecisionText(p, current)}
          {answer && <span className={`ml-2 rounded px-1.5 py-0.5 text-micro ${TONE.amber.badge}`}>직접 고침</span>}
        </p>
        <Button type="button" variant="outline" size="sm" onClick={() => setEditing((v) => !v)} data-testid={`${tid}-edit`}>
          {editing ? "닫기" : "바꾸기"}
        </Button>
      </div>
      <p className="text-caption text-muted-foreground">근거 — {auto.basis}</p>
      {auto.check && <p className={`text-caption ${TONE.amber.title}`}>{auto.check}</p>}
      {editing && <UnlistedPdfAnswerField p={p} value={current} onChange={onAnswer} ctx={ctx} />}
    </li>
  );
}

export function UnlistedPdfQuestionTable({
  questions,
  autoDecisions = [],
  unanswered,
  answers,
  onAnswer,
  ctx,
}: {
  questions: PendingItem[];
  autoDecisions?: PendingItem[];
  unanswered: PendingItem[];
  answers: UnlistedAiAnswers;
  onAnswer: (id: string, a: UnlistedAiAnswer) => void;
  ctx: AnswerContext;
}) {
  const open = new Set(unanswered.map((p) => p.id));
  const docs = questions.filter((p) => !p.outsideDocuments);
  const outside = questions.filter((p) => p.outsideDocuments);
  const list = (items: PendingItem[]) => (
    <ol className="space-y-2">
      {items.map((p) => (
        <QuestionCard key={p.id} p={p} answer={answers[p.id]} open={open.has(p.id)} onAnswer={(a) => onAnswer(p.id, a)} ctx={ctx} />
      ))}
    </ol>
  );
  return (
    <div className="space-y-3" data-testid="unlisted-pdf-questions">
      <p className="text-sm" data-testid="unlisted-pdf-unanswered-count">
        질문 {questions.length}건 · 답하지 않은 질문 <b>{unanswered.length}</b>건 — 사실을 확인할 수 없는 질문이 있으면 종목을 만들 수 없습니다.
      </p>
      {docs.length > 0 && <ToneCard tone="amber" title={`문서에서 확인한 질문 ${docs.length}건`}>{list(docs)}</ToneCard>}
      {outside.length > 0 && <ToneCard tone="violet" title={`문서로 확인할 수 없는 사항 ${outside.length}건`}>{list(outside)}</ToneCard>}
      {autoDecisions.length > 0 && (
        <div data-testid="unlisted-pdf-auto-decisions">
          <ToneCard tone="sky" title={`자동 판정 ${autoDecisions.length}건 — 작성방법·조문이 답을 정한 자리`}>
            <ol className="space-y-2">
              {autoDecisions.map((p) => (
                <AutoDecisionRow key={p.id} p={p} answer={answers[p.id]} onAnswer={(a) => onAnswer(p.id, a)} ctx={ctx} />
              ))}
            </ol>
          </ToneCard>
        </div>
      )}
    </div>
  );
}
