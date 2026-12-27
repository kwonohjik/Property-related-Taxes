/**
 * 수정신고 가산세 감면율 — 「국세기본법」 §48②1호 (세목 중립 leaf · 양도·상속 공용).
 *
 * **§47의3 가산세만** 감면하고 납부지연(§47의4)에는 붙지 않는다.
 */
import { isAfter } from "./utc-date";
import { nationalTaxDeadlineEnd, reductionPeriodEnd } from "./civil-period";
import {
  AMENDMENT_REDUCTION_48_2,
  AMENDMENT_REDUCTION_48_2_2007,
  AMENDMENT_REDUCTION_48_2_2009,
} from "./legal-codes/common";

/**
 * §48②1호 감면율 결정.
 * "법정신고기한이 지난 후 N개월 이내" = 신고일 ≤ 「기한이 지난 후 N개월」 만료일(민법 §157·§160 — 기한이
 * 말일이면 만료 월의 말일 · 그날이 토요일·공휴일이면 익일 — 민법 §161). 기한은 토·일·공휴일이면 다음 날로 연장한다(국세기본법 §5① — 입력은 역상 기한,
 * 이미 연장된 평일을 넣어도 그대로다). 오름차순 순차 매칭.
 * - notified=true → 0 (경정 예고 배제).
 * - deadline·filingDate 미제공 → 0 (validate에서 사전 차단; 방어적 0).
 * - 2년 초과 → 0.
 * - 감면표는 **수정신고일** 시기로 고른다(`amendmentReductionTable`) — 2020.1.1. 전 수정신고는 종전 표.
 */
export function resolveAmendmentReductionRate(
  deadline: Date | undefined,
  filingDate: Date | undefined,
  notified: boolean | undefined,
): number {
  if (notified) return 0;
  if (!deadline || !filingDate) return 0;
  const extendedDeadline = nationalTaxDeadlineEnd(deadline).end;
  for (const { maxMonths, rate } of amendmentReductionTable(filingDate)) {
    if (!isAfter(filingDate, reductionPeriodEnd(extendedDeadline, maxMonths))) return rate;
  }
  return 0; // 2년 초과
}

const AMENDMENT_TABLE_2020_FROM = Date.UTC(2020, 0, 1);
const AMENDMENT_TABLE_2009_FROM = Date.UTC(2009, 0, 1);
const AMENDMENT_TABLE_2007_FROM = Date.UTC(2007, 0, 1);

/**
 * §48②1호 감면표 — 수정신고일 시기별(각 시행본 본문 · 부칙은 `legal-codes/common.ts` 표 주석).
 * 2020.1.1. 이후 90~10% · 2009.1.1.~2019.12.31. 50/20/10 · 2007~2008 6개월 50% · 그 전 없음.
 * 기한이 2020 전이어도 2020.1.1. 이후 처음 수정신고하면 현행 표다(2019.12.31. 개정 부칙 §8).
 * ⚠️ 2020 전 수정신고한 분을 2020 이후 **다시** 수정신고하면 종전 규정(같은 부칙 §22 후단) — 이 계산기는 최초 수정신고만 받는다.
 */
export function amendmentReductionTable(
  filingDate: Date,
): readonly { readonly maxMonths: number; readonly rate: number }[] {
  const t = filingDate.getTime();
  if (t >= AMENDMENT_TABLE_2020_FROM) return AMENDMENT_REDUCTION_48_2;
  if (t >= AMENDMENT_TABLE_2009_FROM) return AMENDMENT_REDUCTION_48_2_2009;
  return t >= AMENDMENT_TABLE_2007_FROM ? AMENDMENT_REDUCTION_48_2_2007 : [];
}
