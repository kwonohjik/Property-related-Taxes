/**
 * 기간 산술 유틸 (v2)
 *
 * 반열린 구간 [start, end) 기준. 재촌·자경·유예·별장 비사용 등
 * 모든 기간 계산에 사용.
 */

import { addDays, addYears, differenceInDays } from "../../utc-date";
import type { DateInterval } from "../types";

/**
 * 「… 날부터 3년이 경과하지 아니한」 토지가 사업용으로 보는 구간 — [기산일, 기산일 + 3년(달력)).
 *
 * 「소득세법 시행령」 §168의8③2호(상속 농지)·3호(이농 농지) · §168의9③7호(상속 임야) · §168의10②1호(상속 목장용지).
 * 양도일이 3년 안일 때만 켜지는 스위치가 아니라 **기간**이다 — 3년이 지난 뒤 양도해도 이 구간은 §168의6
 * 기간기준의 사업용 기간으로 센다(부동산거래관리과-504 · 서면-2019-부동산-4513 — 계획서
 * `docs/00-pm/nbl-farmland-inherit-inong-3y.plan.md`). 보유기간 밖은 기간기준의 창이 잘라낸다.
 */
export function threeYearsFrom(start: Date): DateInterval {
  return { start, end: addYears(start, 3) };
}

/**
 * 겹치는 구간을 합산·중복 제거 (interval merge).
 * [1~5], [5~10] 같은 인접 구간도 합병 (반열린 구간이므로 5일 이중 카운트 없음).
 */
export function mergeOverlappingPeriods(periods: DateInterval[]): DateInterval[] {
  const valid = periods.filter((p) => p.end > p.start);
  if (valid.length === 0) return [];

  const sorted = [...valid].sort((a, b) => a.start.getTime() - b.start.getTime());
  const merged: DateInterval[] = [{ start: new Date(sorted[0].start), end: new Date(sorted[0].end) }];

  for (let i = 1; i < sorted.length; i++) {
    const cur = sorted[i];
    const last = merged[merged.length - 1];
    if (cur.start <= last.end) {
      if (cur.end > last.end) last.end = new Date(cur.end);
    } else {
      merged.push({ start: new Date(cur.start), end: new Date(cur.end) });
    }
  }
  return merged;
}

/**
 * periods(이미 merge된 상태 가정)의 총 일수를 [windowStart, windowEnd]에 클립해 합산.
 */
export function sumDaysInWindow(
  periods: DateInterval[],
  windowStart: Date,
  windowEnd: Date,
): number {
  let total = 0;
  for (const p of periods) {
    const s = p.start < windowStart ? windowStart : p.start;
    const e = p.end > windowEnd ? windowEnd : p.end;
    const days = differenceInDays(e, s);
    if (days > 0) total += days;
  }
  return total;
}

/**
 * 두 기간 배열의 교집합 (AND).
 * 농지: 재촌기간 × 자경기간 = 실질 재촌자경 기간.
 */
export function getOverlappingPeriods(a: DateInterval[], b: DateInterval[]): DateInterval[] {
  const result: DateInterval[] = [];
  for (const x of a) {
    for (const y of b) {
      const start = x.start > y.start ? x.start : y.start;
      const end = x.end < y.end ? x.end : y.end;
      if (start < end) result.push({ start: new Date(start), end: new Date(end) });
    }
  }
  return mergeOverlappingPeriods(result);
}

/**
 * 기간의 반대 구간 계산 — 별장 "비사용기간" 산출용.
 * boundingStart ~ boundingEnd 구간 중 usePeriods에 포함되지 않은 부분 반환.
 */
export function invertPeriods(
  usePeriods: DateInterval[],
  boundingStart: Date,
  boundingEnd: Date,
): DateInterval[] {
  if (boundingEnd <= boundingStart) return [];
  const merged = mergeOverlappingPeriods(
    usePeriods
      .map((p) => ({
        start: p.start < boundingStart ? boundingStart : p.start,
        end: p.end > boundingEnd ? boundingEnd : p.end,
      }))
      .filter((p) => p.end > p.start),
  );
  if (merged.length === 0) return [{ start: new Date(boundingStart), end: new Date(boundingEnd) }];

  const out: DateInterval[] = [];
  let cursor = new Date(boundingStart);
  for (const p of merged) {
    if (cursor < p.start) out.push({ start: new Date(cursor), end: new Date(p.start) });
    cursor = p.end > cursor ? new Date(p.end) : cursor;
  }
  if (cursor < boundingEnd) out.push({ start: cursor, end: new Date(boundingEnd) });
  return out;
}

/**
 * 기간 반열린 구간 `[시작, 끝)`의 **끝** = 양도일 다음날 (말일산입 원칙).
 *
 * 영 §168의6 소유기간은 `(취득일, 양도일]` — 집행기준 104의3-168의6-2 「초일불산입 말일산입」 · 국기법 §4 → 민법 §157.
 * 양도일(또는 §168의14② 의제일) 당일을 기간에 센다. `meetsPeriodCriteria`가 「양도일까지」 사용한 구간(`end === 양도일`)을
 * 이 끝까지 늘리므로, 호출자가 만드는 전체 기간 구간은 `end: 양도일`로 두어도 된다 — 일수를 직접 셀 때만 이 헬퍼를 쓴다.
 */
export function getPeriodEnd(transferOrDeemedDate: Date): Date {
  return addDays(transferOrDeemedDate, 1);
}

/**
 * 「양도일까지」 사용한 구간(`end === 양도일`)을 양도일 당일까지 늘린다 — 말일산입. 양도일 이전에 끝난 구간은 그대로(배타 끝).
 * `meetsPeriodCriteria`가 안에서 같은 규칙을 적용하므로 판정에는 호출자가 부를 필요가 없다. **판정과 같은 일수를 따로 세는 쪽**(구간 echo 등)이 쓴다.
 */
export function extendThroughTransfer(periods: ReadonlyArray<DateInterval>, transferOrDeemedDate: Date): DateInterval[] {
  const periodEnd = getPeriodEnd(transferOrDeemedDate);
  return periods.map((p) => (p.end.getTime() === transferOrDeemedDate.getTime() ? { start: p.start, end: periodEnd } : p));
}

/**
 * 사용자가 적은 **종료일(그날까지 포함)** → 반열린 구간 끝(종료일 다음 날).
 *
 * 비사업용 토지 기간 행(자경·사업용 사용 · 재촌 거주 · 목장 축산 · 별장 사용 · 부득이 임대)의 종료일은 그날까지 센다
 * (사용자 결정 2026-12-20). 입력 경계(`form-mapper`)에서 한 번만 바꾸고 엔진 안은 [시작, 끝)을 유지한다.
 * 종료일 = 양도일이면 결과가 `getPeriodEnd`(말일산입)와 같다.
 */
export function inclusiveEndToExclusive(endInclusive: Date): Date {
  return addDays(endInclusive, 1);
}

/**
 * 소유기간 시작일 = 취득일 다음날 (초일불산입 원칙).
 */
export function getOwnershipStart(acquisitionDate: Date): Date {
  const d = new Date(acquisitionDate);
  d.setUTCDate(d.getUTCDate() + 1);
  return d;
}

/**
 * `base`에서 `remove` 구간을 뺀 나머지를 반환한다 (반열린 구간 차집합).
 *
 * 「조특령 §66⑭ 결격 과세기간을 자경기간에서 제외」처럼 **특정 달력 구간을 통째로 빼야 하는**
 * 판정에 쓴다. `invertPeriods`(경계 지정 반전)와 달리 경계를 밖에서 정할 필요가 없다 —
 * `base` 자신이 경계다.
 */
export function subtractPeriods(base: DateInterval[], remove: DateInterval[]): DateInterval[] {
  const mergedBase = mergeOverlappingPeriods(base);
  if (mergedBase.length === 0) return [];
  const mergedRemove = mergeOverlappingPeriods(remove);
  if (mergedRemove.length === 0) return mergedBase;

  const out: DateInterval[] = [];
  for (const b of mergedBase) {
    let cursor = new Date(b.start);
    for (const r of mergedRemove) {
      if (r.end <= cursor) continue;      // 이미 지난 구간
      if (r.start >= b.end) break;        // 이 base 구간보다 뒤 — 정렬돼 있으므로 종료
      if (r.start > cursor) out.push({ start: new Date(cursor), end: new Date(r.start) });
      if (r.end > cursor) cursor = new Date(r.end);
      if (cursor >= b.end) break;
    }
    if (cursor < b.end) out.push({ start: cursor, end: new Date(b.end) });
  }
  return mergeOverlappingPeriods(out);
}
