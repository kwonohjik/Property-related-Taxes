/**
 * 비상장주식 PDF 자동 입력 — 진행 상태(NDJSON 이벤트 → 화면 상태). 순수 함수. 설계 §4.4.
 * 경과 시간 카운터는 두지 않는다(이벤트가 올 때만 갱신 — 타이머 effect 없음).
 */
import type { UnlistedAiStage, UnlistedAiStreamEvent, UnlistedAiUsage } from "@/lib/unlisted-stock-ai/route-contract";

export type StageState = { status: "pending" | "running" | "done"; done: number; total: number; labels: string[] };
export type ProgressState = { stages: Record<UnlistedAiStage, StageState>; usage: UnlistedAiUsage | null };

export const PROGRESS_STAGES: { stage: UnlistedAiStage; label: string }[] = [
  { stage: "inspect", label: "업로드·검사" },
  { stage: "classify", label: "쪽 분류" },
  { stage: "extract", label: "문서별 추출" },
  { stage: "crosscheck", label: "검산" },
];

const empty = (): StageState => ({ status: "pending", done: 0, total: 0, labels: [] });
export const initialProgress = (): ProgressState => ({
  stages: { inspect: empty(), classify: empty(), extract: empty(), crosscheck: empty() },
  usage: null,
});

export function reduceProgress(s: ProgressState, e: UnlistedAiStreamEvent): ProgressState {
  if (e.type === "usage") return { ...s, usage: e.usage };
  if (e.type !== "stage") return s;
  const prev = s.stages[e.stage];
  const labels = e.label && !prev.labels.includes(e.label) ? [...prev.labels, e.label] : prev.labels;
  const stages = { ...s.stages, [e.stage]: { status: e.done >= e.total && e.total > 0 ? "done" : "running", done: e.done, total: e.total, labels } as StageState };
  // 뒤 단계가 시작되면 앞 단계는 끝난 것이다(문서 0건 등 total 0인 단계도)
  const order = PROGRESS_STAGES.map((x) => x.stage);
  for (const st of order.slice(0, order.indexOf(e.stage))) stages[st] = { ...stages[st], status: "done" };
  return { ...s, stages };
}
