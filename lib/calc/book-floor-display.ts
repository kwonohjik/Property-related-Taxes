/**
 * 별지 제4쪽 평가차액 표(화면·PDF) 부기 — §55① 후단 장부가액 하한이 적용된 자산 행.
 * 공식 서식 칸은 그대로 두고(평가액 칸 = 엔진 적용액) 표 아래 한 줄로 입력 평가액을 밝힌다.
 */
import type { EvaluationDeltaResultRow } from "@/lib/tax-engine/property-valuation/evaluation-delta";

export function bookFloorAppliedNote(rows: readonly EvaluationDeltaResultRow[]): string | null {
  const applied = rows.filter((r) => r.bookFloorApplied);
  if (applied.length === 0) return null;
  const items = applied.map(
    (r) =>
      `「${r.accountName}」 ${r.calc ? "계산" : "입력"} 평가액 ${(r.enteredEvaluationAmount ?? 0).toLocaleString("ko-KR")}원 → 장부가액 ${r.evaluationAmount.toLocaleString("ko-KR")}원`,
  );
  return `※ 장부가액 하한 적용(상증령 §55① 후단 — 정당한 사유 없음): ${items.join(" · ")}`;
}
