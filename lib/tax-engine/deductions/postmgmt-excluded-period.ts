/**
 * 사후관리 5년에서 빼는 기간 — 정당한 사유로 직접 영농·가업에 종사하지 못한 기간
 * (상증법 기본통칙 18의3-16…1① 영농 · 18의2-15…1 가업). 영농·가업 사후관리 화면·스키마·엔진 공용.
 *
 * 법률·시행령에는 이 제외 규정이 없고, 세는 방법을 정한 자료는 확인하지 못했다(확인 필요).
 * 사용자 결정(2027-01-02): 시작일·끝날을 모두 센 날수를 5년 만료일에 더한다.
 */
import { INH } from "../legal-codes";
import { periodEndFrom } from "../civil-period";
import { addDays, differenceInCalendarDays, format, isRealIsoDate, parseISO } from "../utc-date";

export interface PostMgmtExcludedPeriod {
  /** YYYY-MM-DD */
  from: string;
  to: string;
}

export interface PostMgmtPeriod {
  /** 사후관리 만료일(이 날까지 기간 안). 상속개시일이 날짜가 아니면 "" */
  end: string;
  excludedDays: number;
}

export const EXCLUDED_PERIOD_MESSAGES = {
  incomplete: "5년에서 뺄 기간의 시작일과 끝날을 모두 입력하세요.",
  invalidDate: "날짜를 확인하세요. 달력에 없는 날짜가 있습니다.",
  reversed: "5년에서 뺄 기간의 끝날은 시작일보다 앞설 수 없습니다.",
  beforeDeath: "5년에서 뺄 기간은 상속개시일보다 앞설 수 없습니다.",
} as const;

/** 첫 번째 입력 오류. 넣은 줄은 두 날짜가 모두 있어야 한다(덜 채운 줄을 조용히 버리지 않는다) */
export function excludedPeriodError(
  periods: PostMgmtExcludedPeriod[] | undefined,
  startDate: string,
): string | undefined {
  for (const { from, to } of periods ?? []) {
    if (from.length !== 10 || to.length !== 10) return EXCLUDED_PERIOD_MESSAGES.incomplete;
    if (!isRealIsoDate(from) || !isRealIsoDate(to)) return EXCLUDED_PERIOD_MESSAGES.invalidDate;
    if (to < from) return EXCLUDED_PERIOD_MESSAGES.reversed;
    if (startDate.length === 10 && from < startDate) return EXCLUDED_PERIOD_MESSAGES.beforeDeath;
  }
  return undefined;
}

const iso = (d: Date) => format(d, "yyyy-MM-dd");

/**
 * 만료일 = 상속개시일 + 5년(민법 §157·§160②) + 뺀 날수.
 * 그때까지의 만료일 뒤에 시작한 기간은 사후관리가 끝난 뒤이므로 더하지 않는다. 겹치는 날은 한 번만 센다.
 */
export function postMgmtPeriodEnd(startDate: string, periods?: PostMgmtExcludedPeriod[]): PostMgmtPeriod {
  if (!isRealIsoDate(startDate)) return { end: "", excludedDays: 0 };
  let end = iso(periodEndFrom(parseISO(startDate), 5));
  let excludedDays = 0;
  let countedTo = "";
  const sorted = (periods ?? [])
    .filter((p) => isRealIsoDate(p.from) && isRealIsoDate(p.to) && p.from <= p.to && p.from >= startDate)
    .sort((a, b) => a.from.localeCompare(b.from));
  for (const p of sorted) {
    if (p.from > end) break;
    const from = countedTo && p.from <= countedTo ? iso(addDays(parseISO(countedTo), 1)) : p.from;
    if (from > p.to) continue;
    const days = differenceInCalendarDays(parseISO(p.to), parseISO(from)) + 1;
    excludedDays += days;
    end = iso(addDays(parseISO(end), days));
    countedTo = p.to;
  }
  return { end, excludedDays };
}

/** 만료일 뒤에 시작해 더하지 않은 줄이 있는가 — 화면이 그 이유를 알린다 */
export function hasUncountedPeriod(startDate: string, periods: PostMgmtExcludedPeriod[] | undefined): boolean {
  const { end } = postMgmtPeriodEnd(startDate, periods);
  return end !== "" && (periods ?? []).some((p) => isRealIsoDate(p.from) && p.from > end);
}

/** 위반일이 상속개시일 + 5년을 넘겨, 뺀 기간이 판정에 영향을 주는가 */
export function excludedPeriodMatters(startDate: string, violationDate: string, period: PostMgmtPeriod): boolean {
  return period.excludedDays > 0 && violationDate > postMgmtPeriodEnd(startDate).end;
}

export function excludedPeriodConfirm(business: "영농" | "가업", period: PostMgmtPeriod): string {
  const ruling = business === "영농" ? INH.FARMING_PERIOD_RULING : INH.FAMILY_BUSINESS_PERIOD_RULING;
  return `확인 필요: 정당한 사유로 직접 ${business}에 종사하지 못한 기간 ${period.excludedDays.toLocaleString("ko-KR")}일을 5년에서 빼서 사후관리 만료일을 ${period.end}로 계산했습니다(${ruling}). 법률·시행령에는 이 제외 규정이 없고, 세는 방법을 정한 자료를 확인하지 못해 시작일과 끝날을 모두 센 날수를 더했습니다.`;
}
