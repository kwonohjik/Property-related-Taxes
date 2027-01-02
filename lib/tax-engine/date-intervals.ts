/** 날짜 구간(YYYY-MM-DD) 공용 헬퍼 — 동거하지 못한 기간·대표이사 재직구간이 함께 쓴다. */
import { addDays, format, parseISO } from "./utc-date";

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

/**
 * 마지막 날까지 센 구간의 배타 끝(그 다음 날) — 날짜로 넣은 기간은 첫날·끝날을 모두 센다(민법 §157 단서).
 * `cap`(상속개시일) 이후는 그대로 `cap` — 상속개시일 당일은 세지 않는다.
 */
export function exclusiveEnd(lastDay: string, cap: string): string {
  return lastDay >= cap ? cap : format(addDays(parseISO(lastDay), 1), "yyyy-MM-dd");
}
