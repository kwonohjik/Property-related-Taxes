/**
 * 요건 기간 계산 — 국세기본법 §4 → 민법 §157(초일불산입)·§160(역에 의한 계산).
 *
 * 같은 「기간」이라도 조문 문구에 따라 초일 산입 여부가 다르다 — **하나로 통일하지 않는다**
 * (docs/00-pm/one-house-exemption-fix.plan.md §1).
 *
 * | 유형 | 문구 | 초일 | 충족 | 함수 |
 * |---|---|---|---|---|
 * | A | 「~한 날부터 N년 이상이 지난 후」 | 불산입 | 만료일 **다음날부터** | `isAfterPeriod` · `firstDayAfterPeriod` |
 * | B | 「~한 날부터 N년 이내」 | 불산입 | 만료일 **당일까지**(민법 §161 — 토요일·공휴일이면 익일) | `isWithinDeadline` · `deadlineEndFrom` (역상 말일만: `isWithinPeriod` · `periodEndFrom`) |
 * | C | 보유기간(§95④ 「취득일부터 양도일까지」) | 산입 | — | `calculateHoldingPeriod`(tax-utils) |
 * | D | 거주기간 개월(§154⑥ 전입일~전출일) | 산입 | — | `completedMonthsInclusive` |
 *
 * - 만료일: 기산일(초일불산입이면 사건일 다음날)의 응당일 전날(§160②). 만료 연·월에 해당일이
 *   없으면 그 달 말일(§160③) — 예: 2019-02-28 사건 → 기산 03-01 → 1년 만료 2020-02-29.
 * - 날짜는 **UTC 달력일**로 비교한다(`date-coerce` 운영 경로 = UTC 자정). 반환 Date도 UTC 자정이다.
 * - 근거: 서면2017법령해석재산-785·조심2019서1704·조심2020서1405(A), 서면2018부동산-3033·
 *   조심2012중305(B), 서면4팀-82·집행기준 89-154-20(D).
 */

import {
  PUBLIC_HOLIDAY_LONGEST_RUN_DAYS,
  PUBLIC_HOLIDAYS_KR,
  PUBLIC_HOLIDAY_TABLE_FIRST_YEAR,
  PUBLIC_HOLIDAY_TABLE_LAST_YEAR,
  PUBLIC_HOLIDAY_TABLE_OFFICIAL_LAST_YEAR,
} from "./data/public-holidays-kr";
import { DEADLINE_HOLIDAY_EXTENSION_161, PERIOD_CALCULATION_4 } from "./legal-codes/common";

const DAY_MS = 86_400_000;

/** UTC 달력일 키(자정 타임스탬프) */
function dayKey(d: Date): number {
  return Date.UTC(d.getUTCFullYear(), d.getUTCMonth(), d.getUTCDate());
}

/** 기산일 `start`(그날 포함)부터 `months`개월 기간의 만료일 — §160②(응당일 전날)·③(해당일 없으면 말일) */
function civilPeriodEnd(start: Date, months: number): Date {
  const day = start.getUTCDate();
  const index = start.getUTCMonth() + months;
  const year = start.getUTCFullYear() + Math.floor(index / 12);
  const month = ((index % 12) + 12) % 12;
  const lastDay = new Date(Date.UTC(year, month + 1, 0)).getUTCDate();
  return day > lastDay
    ? new Date(Date.UTC(year, month, lastDay))
    : new Date(Date.UTC(year, month, day - 1));
}

/**
 * UTC 달력일 기준 연 단위 가감 — date-fns `addYears`와 같은 규칙(없는 날은 그 달 말일, 2/29 → 2/28)이되
 * 로컬 시간대에 의존하지 않는다. 입력이 UTC 자정이면 date-fns `addYears`는 UTC 음수 오프셋 시간대(미주 등)에서
 * 로컬 달력일이 하루 앞서 하루 어긋난다(US-37). 브라우저 ⑧과 서버가 같은 값을 내도록 UTC로 고정한다.
 * (반환은 UTC 자정이 아니라 입력의 UTC 시각 성분을 유지한다.)
 */
export function addYearsUtc(d: Date, years: number): Date {
  const y = d.getUTCFullYear() + years;
  const m = d.getUTCMonth();
  const lastDay = new Date(Date.UTC(y, m + 1, 0)).getUTCDate();
  return new Date(
    Date.UTC(y, m, Math.min(d.getUTCDate(), lastDay), d.getUTCHours(), d.getUTCMinutes(), d.getUTCSeconds(), d.getUTCMilliseconds()),
  );
}

/**
 * UTC 달력일 기준 월 단위 가감 — date-fns `addMonths`와 같은 규칙(없는 날은 그 달 말일)이되 로컬 시간대에 의존하지 않는다.
 * `addYearsUtc`와 같은 이유(UTC 자정 Date를 로컬 달력으로 가감하면 서머타임·음수 오프셋 시간대에서 하루 어긋남)로 UTC 고정.
 */
export function addMonthsUtc(d: Date, months: number): Date {
  const index = d.getUTCMonth() + months;
  const y = d.getUTCFullYear() + Math.floor(index / 12);
  const m = ((index % 12) + 12) % 12;
  const lastDay = new Date(Date.UTC(y, m + 1, 0)).getUTCDate();
  return new Date(
    Date.UTC(y, m, Math.min(d.getUTCDate(), lastDay), d.getUTCHours(), d.getUTCMinutes(), d.getUTCSeconds(), d.getUTCMilliseconds()),
  );
}

/** UTC 달력일 차이 `later − earlier`(일 단위, 시각 성분 무시). `later`가 앞서면 음수 */
export function utcDayDiff(later: Date, earlier: Date): number {
  return (dayKey(later) - dayKey(earlier)) / DAY_MS;
}

/** 「`event`한 날부터 `years`년」의 만료일(초일불산입) — B 유형 기한 「이 날짜까지」 */
export function periodEndFrom(event: Date, years: number): Date {
  return civilPeriodEnd(new Date(dayKey(event) + DAY_MS), years * 12);
}

/**
 * 「`event`한 날부터 `months`개월」의 만료일(초일불산입) — `periodEndFrom`의 개월 판.
 * 기산일 = 사건일 다음날(§157) → 만료 월의 응당일 전날(§160②) · 해당일 없으면 그 달 말일(§160③).
 * `event`가 그 달 말일이면 만료일도 만료 월의 말일이다 — `addMonths(event, months)`와 다르다(4.30 + 6개월 = 10.31 · `addMonths` = 10.30).
 */
export function periodEndFromMonths(event: Date, months: number): Date {
  return civilPeriodEnd(new Date(dayKey(event) + DAY_MS), months);
}

/**
 * 「`event`가 속하는 달의 말일부터 `months`개월」의 만료일 — 상증법 §67①·§68①·§18의2⑨·법인세법 §60① 등.
 * 말일은 초일불산입(민법 §157)이라 다음 달 1일부터 역으로 센다(§160①) → **만료 월의 말일**이다.
 * `addMonths(endOfMonth(event), months)`는 말일이 30·28일인 달에서 짧다(4.30 + 3개월 = 7.30 · 법정 7.31,
 * 2.28 + 3개월 = 5.28 · 법정 5.31). 말일인 기한에서 다시 세는 「기한이 지난 후 N개월」(§70② 분납)도 같다.
 */
export function monthEndPeriodEnd(event: Date, months: number): Date {
  return new Date(Date.UTC(event.getUTCFullYear(), event.getUTCMonth() + months + 1, 0));
}

/** 「`event`한 날부터 `years`년 이상이 지난 후」를 충족하는 **최초의 날**(= 만료일 다음날) */
export function firstDayAfterPeriod(event: Date, years: number): Date {
  return new Date(dayKey(periodEndFrom(event, years)) + DAY_MS);
}

/** A 유형 — `target`이 「`event`한 날부터 `years`년 이상이 지난 후」인가 */
export function isAfterPeriod(event: Date, years: number, target: Date): boolean {
  return dayKey(target) > dayKey(periodEndFrom(event, years));
}

/** B 유형 — `target`이 「`event`한 날부터 `years`년 이내」인가 */
export function isWithinPeriod(event: Date, years: number, target: Date): boolean {
  return dayKey(target) <= dayKey(periodEndFrom(event, years));
}

/** 「`event`한 날부터 `months`개월이 지나지 아니한」 — `target`이 만료일 **당일까지**인가(민법 §161 연장 없음 — 요건 기간이지 행위 기한이 아니다) */
export function isWithinPeriodMonths(event: Date, months: number, target: Date): boolean {
  return dayKey(target) <= dayKey(periodEndFromMonths(event, months));
}

/** `target`이 기한 말일 `end` **당일까지**인가 — 기한이 연수가 아니라 날짜로 정해질 때(§155①2호 단서) */
export function isOnOrBeforeDay(target: Date, end: Date): boolean {
  return dayKey(target) <= dayKey(end);
}

// ── 민법 §161 — 「~이내」 기한 말일의 토요일·공휴일 연장 (L-1) ──────────────────────────────
//
// 국세기본법 §4 「이 법 또는 세법에서 규정하는 기간의 계산은 … 「민법」에 따른다」 → 민법 §161 「기간의 말일이
// 토요일 또는 공휴일에 해당한 때에는 기간은 그 익일로 만료한다」. 사전-2021-법령해석재산-1190(법령해석과-3656,
// 2021.10.21.) — §155①2호 기한 말일(임대차 종료일)이 한글날 대체공휴일이면 「다음 날까지」 요건 충족.
// ⚠️ **B 유형(「~이내」)의 말일에만** 쓴다. A 유형(「~이 지난 후」) 경계에 쓰면 충족일이 늦어진다(선례 없음 — 계획서 §9.7).

/** 민법 §161에 「토요일」을 넣은 법률 제8720호 시행일 — 그 전 말일은 토요일로 연장되지 않는다. */
export const CIVIL_161_SATURDAY_START = new Date(Date.UTC(2007, 11, 21));

/** 「~이내」 기한의 말일 — 역(曆)상 말일(§160)과 §161 연장 후 말일 */
export interface DeadlineEnd {
  /** 기한 말일(민법 §161 반영) — 이 날 **당일까지** */
  end: Date;
  /** 역상 말일(§157·§160) */
  calendarEnd: Date;
  /** 역상 말일이 토요일·공휴일이라 늘어났다 */
  extended: boolean;
  /** 연장 판단에 공휴일 표(`data/public-holidays-kr.ts`) 밖의 해가 걸려 토·일요일만 반영했다 */
  holidayTableUncovered: boolean;
  /**
   * 연장 판단에 월력요항 미발표 해(표의 예정 공휴일 — 임시공휴일·규정 개정 미반영)가 걸렸다.
   * 표 밖이 함께 걸리면 false(`holidayTableUncovered`가 우선).
   */
  holidayTableProvisional: boolean;
}

const inHolidayTable = (d: Date) =>
  d.getUTCFullYear() >= PUBLIC_HOLIDAY_TABLE_FIRST_YEAR &&
  d.getUTCFullYear() <= PUBLIC_HOLIDAY_TABLE_LAST_YEAR;

/** 표 안이지만 월력요항이 없는 해(예정 공휴일) */
const inProvisionalHolidayYears = (d: Date) =>
  inHolidayTable(d) && d.getUTCFullYear() > PUBLIC_HOLIDAY_TABLE_OFFICIAL_LAST_YEAR;

/** 민법 §161의 「토요일 또는 공휴일」인가. 표 밖의 해는 일요일만 공휴일로 본다(호출부가 고지). */
function isSaturdayOrPublicHoliday(d: Date): boolean {
  const w = d.getUTCDay();
  if (w === 0) return true; // 관공서의 공휴일에 관한 규정 §2 1호
  if (w === 6) return dayKey(d) >= dayKey(CIVIL_161_SATURDAY_START);
  return inHolidayTable(d) && PUBLIC_HOLIDAYS_KR[d.toISOString().slice(0, 10)] !== undefined;
}

/** 역상 말일 `calendarEnd`에 민법 §161을 적용한다 — 토요일·공휴일이면 그 익일(익일도 그러면 다시 익일). */
export function deadlineEnd(calendarEnd: Date): DeadlineEnd {
  return extendWhile(calendarEnd, isSaturdayOrPublicHoliday);
}

// ── 국세기본법 §5① — 신고·납부 「기한」의 토요일·일요일·공휴일·근로자의 날(노동절) 연장 ─────────────────
//
// 「이 법 또는 세법에서 규정하는 신고, 신청, 청구, 그 밖에 서류의 제출, 통지, 납부 또는 징수에 관한 기한이
// … 그 다음날을 기한으로 한다」. 민법 §161(기간의 말일)과 별개 조문이고 사유도 다르다(근로자의 날).
// 연혁(KoreanLaw 실독 2026-12-07):
//  · 2006.4.28. 전(법률 제7032호 시행본): ① 공휴일만 · ② **납부** 기한만 근로자의 날 — 토요일 없음
//  · 2006.4.28.(법률 제7930호, 공포일 시행)~: 공휴일·토요일·근로자의 날(신고·납부 공통)
//  · 2023.1.1.~(2022.12.31. 개정): 1. 토요일 및 일요일 2. 공휴일 및 대체공휴일 3. 근로자의 날(2025.11.11. 노동절)
// 대체공휴일은 그 전에도 「관공서의 공휴일에 관한 규정」 §3에 따른 공휴일이라 같은 표로 판정한다.

/** 국세기본법 §5① 토요일·근로자의 날(신고 기한) 추가 — 법률 제7930호 시행일 */
export const NATIONAL_TAX_DEADLINE_SATURDAY_START = new Date(Date.UTC(2006, 3, 28));

/** 국세기본법 §5①의 연장 사유일인가 — 기한 종류(신고·납부)에 따라 2006.4.28. 전 근로자의 날이 갈린다 */
function isNationalTaxDeadlineHoliday(d: Date, kind: "filing" | "payment"): boolean {
  const w = d.getUTCDay();
  if (w === 0) return true; // 일요일 — 관공서의 공휴일에 관한 규정 §2 1호(2023년부터 §5① 1호 명시)
  const amended = dayKey(d) >= dayKey(NATIONAL_TAX_DEADLINE_SATURDAY_START);
  if (w === 6) return amended;
  if (d.getUTCMonth() === 4 && d.getUTCDate() === 1) return amended || kind === "payment"; // 근로자의 날(노동절)
  return inHolidayTable(d) && PUBLIC_HOLIDAYS_KR[d.toISOString().slice(0, 10)] !== undefined;
}

/**
 * 세법이 정한 신고·납부 기한(역상 날짜 `calendarEnd`)에 국세기본법 §5①을 적용한 기한 — 토요일·일요일·공휴일·
 * 대체공휴일·근로자의 날이면 그 다음날(다음날도 그러면 다시 다음날). 표 밖의 해는 토·일요일·5.1.만 반영한다.
 */
export function nationalTaxDeadlineEnd(
  calendarEnd: Date,
  kind: "filing" | "payment" = "filing",
): DeadlineEnd {
  return extendWhile(calendarEnd, (d) => isNationalTaxDeadlineHoliday(d, kind));
}

/**
 * 지방세기본법 §24① — 지방세 신고·납부 「기한」이 토요일·일요일·공휴일·근로자의 날(노동절)이면 그 다음날.
 * 2014.1.1. 시행본 「공휴일, 토요일이거나 「근로자의 날 제정에 관한 법률」에 따른 근로자의 날」 → 2023.3.14.·2025.11.11. 각 호 열거(실독 2026-12-08).
 * 민법 §161(토요일·공휴일)과 달리 근로자의 날도 연장 사유다. 사유가 국세기본법 §5①(2006.4.28. 이후)과 같아 같은 판정을 쓴다 —
 * 호출부(지방소득세)는 2014.1.1. 이후 기한만 넘긴다.
 */
export function localTaxDeadlineEnd(calendarEnd: Date): DeadlineEnd {
  return extendWhile(calendarEnd, (d) => isNationalTaxDeadlineHoliday(d, "filing"));
}

/** `calendarEnd`부터 `isHoliday`인 동안 하루씩 미룬다 — 표 밖·예정 공휴일 해가 걸렸는지도 함께 돌려준다 */
function extendWhile(calendarEnd: Date, isHoliday: (d: Date) => boolean): DeadlineEnd {
  let end = new Date(dayKey(calendarEnd));
  let uncovered = !inHolidayTable(end);
  let provisional = inProvisionalHolidayYears(end);
  while (isHoliday(end)) {
    end = new Date(dayKey(end) + DAY_MS);
    if (!inHolidayTable(end)) uncovered = true;
    if (inProvisionalHolidayYears(end)) provisional = true;
  }
  return {
    end,
    calendarEnd: new Date(dayKey(calendarEnd)),
    extended: dayKey(end) !== dayKey(calendarEnd),
    holidayTableUncovered: uncovered,
    holidayTableProvisional: provisional && !uncovered,
  };
}

/**
 * 가산세 감면 「법정신고기한이 지난 후 `months`개월 이내」의 마지막 날 — 국세기본법 §48② · 지방세기본법 §57②.
 * 기간이라 민법을 따른다(국세기본법 §4 · 지방세기본법 §23): 만료일(§157·§160)이 토요일·공휴일이면 그 익일(§161).
 * 국세기본법 §5①(신고·납부 「기한」 특례)은 기간에 적용하지 않는다 — 근로자의 날은 연장 사유가 아니다.
 * `deadline`은 이미 연장된 법정신고기한이다.
 */
export function reductionPeriodEnd(deadline: Date, months: number): Date {
  return deadlineEnd(periodEndFromMonths(deadline, months)).end;
}

/** 가산세 감면 「법정신고기한이 지난 후 `weeks`주일 이내」의 마지막 날 — 기한 다음날부터 7일(민법 §157·§160), 공휴일이면 그 익일(§161). */
export function reductionPeriodEndWeeks(deadline: Date, weeks: number): Date {
  return deadlineEnd(new Date(dayKey(deadline) + weeks * 7 * DAY_MS)).end;
}

/** 「`event`한 날부터 `years`년 이내」의 말일(민법 §161 반영) */
export function deadlineEndFrom(event: Date, years: number): DeadlineEnd {
  return deadlineEnd(periodEndFrom(event, years));
}

/** B 유형 기한 — `target`이 「`event`한 날부터 `years`년 이내」인가(민법 §161 반영) */
export function isWithinDeadline(event: Date, years: number, target: Date): boolean {
  return dayKey(target) <= dayKey(deadlineEndFrom(event, years).end);
}

/**
 * B 유형 기한(개월) — `target`이 「`event`한 날부터 `months`개월이 경과하지 아니한」 기간 안인가(민법 §161 반영).
 * 예: 영 §167의3①8호의2 「어린이집으로 사용하지 않게 된 날부터 6개월이 경과하지 않은」.
 */
export function isWithinDeadlineMonths(event: Date, months: number, target: Date): boolean {
  const calendarEnd = civilPeriodEnd(new Date(dayKey(event) + DAY_MS), months);
  return dayKey(target) <= dayKey(deadlineEnd(calendarEnd).end);
}

/**
 * 세법이 정한 「`event`한 날부터 `months`개월 이내」 **등록·신청 기한** 당일까지인가 — 기간 말일은 민법(§157·§160, 국세기본법 §4),
 * 그 말일이 토요일·일요일·공휴일·근로자의 날이면 국세기본법 §5①로 다음날. 민법 §161(`isWithinDeadlineMonths`)과 달리
 * 근로자의 날도 연장 사유다 — 세법이 정한 등록 기한에 §5①을 적용한 해석: 서면-2021-법규재산-2109(법규과-1659, 2022.5.30.).
 */
export function isWithinNationalTaxDeadlineMonths(event: Date, months: number, target: Date): boolean {
  return dayKey(target) <= dayKey(nationalTaxDeadlineEnd(periodEndFromMonths(event, months)).end);
}

/** 날짜로 정해진 기한(말일 `calendarEnd`) **당일까지**인가(민법 §161 반영) */
export function isOnOrBeforeDeadline(target: Date, calendarEnd: Date): boolean {
  return dayKey(target) <= dayKey(deadlineEnd(calendarEnd).end);
}

/** 기한 안내 필드 — 연장된 말일과(있으면) 한 줄 설명. `basisLaw`는 `deadlineEndNote` 참조 */
export function deadlineFields(d: DeadlineEnd, basisLaw?: string): { deadline: Date; deadlineNote?: string } {
  const note = deadlineEndNote(d, basisLaw);
  return { deadline: d.end, ...(note ? { deadlineNote: note } : {}) };
}

/**
 * 「~이내」 기한 말일 `end`(민법 §161 반영 후)가 `target`(양도일) 곁에 있어 **공휴일 표의 한계가 판정을 바꿀 수 있는가** (#32 하위 1 가).
 *
 * 말일이 표 밖의 해(`uncovered` — 토·일요일만 반영)면 실제 말일이 더 늦을 수 있어 `end` 직후 최장 연휴 일수 안의 양도(`end < target ≤ end + N`)만
 * 판정이 갈린다. 예정 공휴일 해(`provisional` — 임시공휴일·규정 개정 미반영)는 연장이 잘못 얹혔을 수도 있어 `end` 앞뒤 `N`일을 본다.
 * 말일이 양도일보다 한참 앞이거나 뒤면 표를 알든 모르든 결론이 같으므로 고지하지 않는다.
 *
 * @returns 곁에 있고 표 한계가 걸리면 그 종류, 아니면 `undefined`
 */
export function deadlineEndHolidayUncertaintyNear(end: Date, target: Date): "uncovered" | "provisional" | undefined {
  const e = dayKey(end);
  const t = dayKey(target);
  const run = PUBLIC_HOLIDAY_LONGEST_RUN_DAYS * DAY_MS;
  const touches = (pred: (d: Date) => boolean) => pred(end) || pred(target);
  if (e < t && t - e <= run && touches((d) => !inHolidayTable(d))) return "uncovered";
  if (Math.abs(t - e) <= run && !touches((d) => !inHolidayTable(d)) && touches(inProvisionalHolidayYears)) return "provisional";
  return undefined;
}

/**
 * 기한 안내에 붙이는 한 줄 — 연장됐거나 공휴일 표가 덮지 못하거나 예정 공휴일(2028~)로 판단했을 때만.
 *
 * @param basisLaw 민법 §161을 끌어오는 준용 조문 — 세목마다 다르다(국세: 국세기본법 §4 ·
 *   지방세: 지방세기본법 §23). 기본값은 국세기본법 §4(종전 모든 호출부가 국세 세목).
 */
export function deadlineEndNote(d: DeadlineEnd, basisLaw: string = PERIOD_CALCULATION_4): string | undefined {
  const ymd = (x: Date) => x.toISOString().slice(0, 10);
  if (d.holidayTableUncovered) {
    return (
      `역상 말일 ${ymd(d.calendarEnd)} — 이 해의 관공서 공휴일은 계산표에 없어 토·일요일만 반영했습니다` +
      `(${DEADLINE_HOLIDAY_EXTENSION_161}). 말일 또는 그 뒤 날이 공휴일이면 기한이 더 늘어납니다.`
    );
  }
  if (d.holidayTableProvisional) {
    const head = d.extended
      ? `역상 말일 ${ymd(d.calendarEnd)}이 토요일·공휴일이라 기한이 ${ymd(d.end)}까지 늘어났습니다(${basisLaw} → ${DEADLINE_HOLIDAY_EXTENSION_161}).`
      : `기한 말일 ${ymd(d.end)}은 토요일·공휴일이 아닙니다(${basisLaw} → ${DEADLINE_HOLIDAY_EXTENSION_161}).`;
    return (
      `${head} 이 해의 관공서 공휴일은 규정·음력으로 계산한 예정 공휴일 기준이라 임시공휴일·규정 개정은 ` +
      "반영하지 않았습니다 — 말일 또는 그 뒤 날이 임시공휴일로 지정되면 기한이 더 늘어납니다."
    );
  }
  if (d.extended) {
    return `역상 말일 ${ymd(d.calendarEnd)}이 토요일·공휴일이라 기한이 ${ymd(d.end)}까지 늘어났습니다(${basisLaw} → ${DEADLINE_HOLIDAY_EXTENSION_161}).`;
  }
  return undefined;
}

/**
 * D 유형 — 전입일~전출일(양 끝 포함) 구간에서 완성된 개월 수.
 * 예: 2020-03-10~2022-03-09 = 24, 2020-02-29~2021-02-28 = 12(§160③). 역전 구간은 0.
 */
export function completedMonthsInclusive(start: Date, end: Date): number {
  if (dayKey(end) < dayKey(start)) return 0;
  let m =
    (end.getUTCFullYear() - start.getUTCFullYear()) * 12 +
    (end.getUTCMonth() - start.getUTCMonth()) +
    1;
  while (m > 0 && dayKey(civilPeriodEnd(start, m)) > dayKey(end)) m -= 1;
  return m;
}
