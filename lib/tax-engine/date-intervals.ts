/** 날짜 구간(YYYY-MM-DD) 공용 헬퍼 — 동거하지 못한 기간·대표이사 재직구간이 함께 쓴다. */
import { addDays, format, parseISO } from "./utc-date";
import { completedMonthsInclusive } from "./civil-period";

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
 * `cap`(배타 끝)을 넘지 않는다.
 */
export function exclusiveEnd(lastDay: string, cap: string): string {
  return lastDay >= cap ? cap : format(addDays(parseISO(lastDay), 1), "yyyy-MM-dd");
}

/** 다음 날 — 상속개시일로 끝나는 기간의 배타 끝(당일을 넣는다, 사용자 결정 2027-01-02) */
export function dayAfter(day: string): string {
  return format(addDays(parseISO(day), 1), "yyyy-MM-dd");
}

/** `start`부터 `lastDay`까지(두 날 모두 포함) 찬 연수 — 민법 §160②③. 거꾸로면 0 */
export function fullYearsThrough(start: string, lastDay: string): number {
  return Math.floor(completedMonthsInclusive(parseISO(start), parseISO(lastDay)) / 12);
}
