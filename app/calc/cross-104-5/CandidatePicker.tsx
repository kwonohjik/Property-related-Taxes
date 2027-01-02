"use client";

/**
 * §104⑤ 합산 화면의 이력 선택 목록 — 부동산 · 기타자산 후보 한 칸.
 */
import type { ReactNode } from "react";
import { Button } from "@/components/ui/button";
import { ToneCard } from "@/components/calc/shared/ToneCard";
import type { CrossCandidate } from "@/lib/calc/cross-104-5-history";
import { LAW_REVISION_STALE_BADGE, needsLawRevisionRecalc } from "@/lib/calc/law-revision-stale";
import type { CalculationRecord } from "@/lib/storage/types";

/** 이력 1건의 표시 이름 */
function labelOf(rec: CalculationRecord): string {
  const t = typeof rec.title === "string" && rec.title.trim() ? rec.title : "(제목 없음)";
  const d = new Date(rec.createdAt);
  const stamp = Number.isNaN(d.getTime())
    ? ""
    : ` · ${d.getFullYear()}.${String(d.getMonth() + 1).padStart(2, "0")}.${String(d.getDate()).padStart(2, "0")}`;
  return `${t}${stamp}`;
}

export function CandidatePicker({
  title,
  candidates,
  selectedId,
  onSelect,
  emptyHint,
  recalcState,
  onRecalc,
  canRecalc,
  renderExtra,
}: {
  title: string;
  candidates: CrossCandidate[];
  selectedId: string | null;
  onSelect: (id: string) => void;
  emptyHint: string;
  /** recordId → 재계산 상태 */
  recalcState: Record<string, "idle" | "loading" | "done" | { error: string }>;
  onRecalc: (id: string) => void;
  /** 이 이력을 다시 계산할 수 있는가 — 불가하면 사유 */
  canRecalc: (c: CrossCandidate) => { ok: true } | { ok: false; reason: string };
  /** 카드 안에 끼울 입력(다종목 이력의 종목 선택) — 없으면 null */
  renderExtra?: (c: CrossCandidate) => ReactNode;
}) {
  if (candidates.length === 0) {
    return (
      <ToneCard tone="slate" title={title}>
        <p className="text-sm text-muted-foreground">{emptyHint}</p>
      </ToneCard>
    );
  }
  return (
    <ToneCard tone="slate" title={title}>
      <div className="space-y-2">
        {candidates.map((c) => {
          const state = recalcState[c.record.id] ?? "idle";
          const recalcedOk = state === "done";
          // 이력에 호별 값이 없어도 **재계산하면** 쓸 수 있다(C-3d).
          const usable = c.extract.ok || recalcedOk;
          const recalcable = !c.extract.ok && !recalcedOk ? canRecalc(c) : null;
          const stale = needsLawRevisionRecalc(c.record);
          const extra = renderExtra?.(c);
          return (
            <div
              key={c.record.id}
              data-testid="cross-candidate"
              className={`rounded-md border p-2 text-sm ${
                usable ? "hover:bg-muted/50" : extra ? "" : "opacity-60"
              } ${selectedId === c.record.id ? "border-primary bg-primary/5" : ""}`}
            >
              <label className={`flex items-start gap-2 ${usable ? "cursor-pointer" : ""}`}>
                <input
                  type="radio"
                  className="mt-1"
                  name={title}
                  disabled={!usable}
                  checked={selectedId === c.record.id}
                  onChange={() => onSelect(c.record.id)}
                />
                <span className="flex-1">
                  <span className="block">
                    {labelOf(c.record)}
                    {recalcedOk && (
                      <span className="ml-2 rounded bg-emerald-100 px-1.5 py-0.5 text-micro font-semibold text-emerald-700 dark:bg-emerald-950 dark:text-emerald-300">
                        다시 계산함
                      </span>
                    )}
                  </span>
                  {!usable && (
                    <span className="mt-1 block text-caption text-amber-700 dark:text-amber-400">
                      {c.extract.ok ? "" : c.extract.reason}
                    </span>
                  )}
                  {typeof state === "object" && (
                    <span className="mt-1 block text-caption text-rose-700 dark:text-rose-400">
                      {state.error} 입력을 고쳐야 하면 계산 이력에서 「이 조건으로 재계산」을 눌러 계산기에서 고치고 다시
                      저장한 뒤 골라 주세요.
                    </span>
                  )}
                </span>
              </label>
              {/* 저장된 입력만 다시 태우면 새 질문이 「모름」으로 남아 세액이 같다 — 「다시 계산」이 아니라 계산기로 보낸다 */}
              {stale && (
                <p
                  data-testid="cross-law-revision-stale"
                  className="mt-1 pl-6 text-caption text-amber-700 dark:text-amber-400"
                >
                  <b>{LAW_REVISION_STALE_BADGE}</b> — 계산 이력에서 「이 조건으로 재계산」을 눌러 양도소득세
                  계산기에서 불러와 새로 생긴 질문에 답하고 다시 저장한 뒤 골라 주세요.{" "}
                  {recalcedOk
                    ? "여기서 다시 계산한 값에는 새로 생긴 질문의 답이 반영되지 않았습니다."
                    : "그대로 합산하면 개정 전 세액이 들어갑니다."}
                </p>
              )}
              {extra}
              {/* 호별 값이 없는 이력 → 저장된 입력으로 다시 계산해 쓸 수 있게 한다(C-3d-3) */}
              {recalcable && (
                <div className="mt-1 pl-6">
                  {recalcable.ok ? (
                    <Button
                      variant="outline"
                      size="xs"
                      disabled={state === "loading"}
                      onClick={() => onRecalc(c.record.id)}
                    >
                      {state === "loading" ? "다시 계산 중…" : "다시 계산"}
                    </Button>
                  ) : (
                    <p className="text-caption text-muted-foreground">{recalcable.reason}</p>
                  )}
                </div>
              )}
            </div>
          );
        })}
      </div>
    </ToneCard>
  );
}
