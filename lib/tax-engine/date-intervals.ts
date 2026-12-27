/** 날짜 구간(YYYY-MM-DD) 공용 헬퍼 — 동거하지 못한 기간·대표이사 재직구간이 함께 쓴다. */
export interface DateInterval {
  start: string;
  end: string;
}

/** 겹치거나 맞닿은 구간을 합쳐 날짜순으로 */
export function mergeIntervals(intervals: readonly DateInterval[]): DateInterval[] {
  const merged: DateInterval[] = [];
  for (const iv of [...intervals].sort((a, b) => a.start.localeCompare(b.start))) {
    const last = merged.at(-1);
    if (last && iv.start <= last.end) last.end = iv.end > last.end ? iv.end : last.end;
    else merged.push({ ...iv });
  }
  return merged;
}
