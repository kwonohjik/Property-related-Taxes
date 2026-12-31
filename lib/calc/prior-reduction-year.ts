/**
 * 감면 이력(§133) 연도 상한 — ⑧(화면 검증)·⑫(서버 검증)의 단일 소스 (T27-36).
 *
 * 상한은 **양도 연도**다. 화면 선택지는 {T−1 … T−4}이고, 엔진(`applyFiveYearLimits`)은 직전 4개 과세기간만
 * 합산해 같은 해(T) 행은 한도에 넣지 않지만 종전에 받던 입력이라 그대로 받는다.
 * 올해를 함께 보는 것도 같은 이유다 — 지난 양도에 남은 올해까지의 행(양도일을 바꾼 뒤 등)은 종전에 받았다.
 */
export function priorReductionYearIssues(
  rows: readonly { year: number }[],
  transferYear: number,
): { index: number; message: string }[] {
  const max = Math.max(transferYear, new Date().getFullYear());
  return rows.flatMap((r, index) =>
    r.year > max
      ? [{ index, message: `감면 이력 ${index + 1}번째 항목의 연도(${r.year}년)가 양도 연도(${transferYear}년)보다 뒤입니다. 연도를 다시 고르거나 항목을 삭제하세요.` }]
      : [],
  );
}
