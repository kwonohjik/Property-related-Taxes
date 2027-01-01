/**
 * 「기준일 이전 1개월」 일자별 종가의 날짜 짝 (소득세법 §99①3) — ⑤ 표와 ⑧이 함께 쓴다.
 *
 * 표의 칸은 현재 구간(`buildOneMonthBeforeSlots`)에서 나오는데 저장 종가는 저장 당시의 구간에 묶여 있다.
 * 휴장일 표가 바뀌면 둘이 어긋나므로 순번이 아니라 **날짜**로 맞춘다(ST-14).
 */

import { buildOneMonthBeforeSlots, isKrxHolidayInFixture, resolveValuationAnchor } from "@/lib/kiwoom/calendar";
import { needsMarketCalendar } from "@/lib/kiwoom/market-calendar";
import { MARKET_ANCHOR_MAX_LOOKBACK_DAYS } from "@/lib/kiwoom/market-calendar";

export const PRE1_MONTH_WINDOW_STALE_MESSAGE =
  "휴장일 기준이 바뀌어 1개월 구간이나 거래일이 달라졌습니다. 종가를 다시 조회하거나 확인해 평균을 갱신하세요";

/**
 * 저장 종가를 `displayDates` 순서로 다시 놓는다. 저장 날짜가 없으면 종전대로 순번으로 짝짓는다.
 * 저장 구간에 없던 날은 빈 문자열이다(채우지 않는다).
 */
export function alignClosingsByDate(
  storedDates: readonly string[],
  closings: readonly string[],
  displayDates: readonly string[],
): string[] {
  if (storedDates.length === 0) return displayDates.map((_, i) => closings[i] ?? "");
  const byDate = new Map(storedDates.map((d, i) => [d, closings[i] ?? ""]));
  return displayDates.map((d) => byDate.get(d) ?? "");
}

/**
 * 저장 구간(첫날·끝날)이 기준일의 현재 구간과 다르거나, 지금은 휴장일인 날에 종가가 남아 있는가.
 *
 * 예외 — 휴장일 표를 대조하지 않은 해는 키움 조회가 참조 종목 일봉으로 기산일을 **더 앞으로** 옮긴다
 * (`/api/kiwoom/transfer-1month`). 저장 끝날이 기준일에서 보정 한도(10일) 안이고, 표 기준으로도 거래일이며,
 * 그 날의 온전한 1개월 구간이면 그 보정 결과이므로 낡은 것이 아니다.
 */
export function isPre1MonthWindowStale(
  storedDates: readonly string[],
  baseDate: string,
  closings: readonly string[] = [],
): boolean {
  const current = buildOneMonthBeforeSlots(baseDate);
  if (storedDates.length === 0 || current.length === 0) return false;
  // 구간 안쪽이 새로 휴장일이 되면 저장 평균에는 그 날 종가가 들어 있고 표의 평균에서는 빠진다
  if (storedDates.some((d, i) => isKrxHolidayInFixture(d) && Number((closings[i] ?? "").replace(/,/g, "")) > 0)) return true;
  const first = storedDates[0];
  const last = storedDates[storedDates.length - 1];
  const currentLast = current[current.length - 1];
  if (first === current[0] && last === currentLast) return false;

  const marketCorrected =
    needsMarketCalendar(baseDate) &&
    last < currentLast &&
    Date.parse(baseDate) - Date.parse(last) <= MARKET_ANCHOR_MAX_LOOKBACK_DAYS * 86_400_000 &&
    resolveValuationAnchor(last) === last &&
    first === buildOneMonthBeforeSlots(last)[0];
  return !marketCorrected;
}

/**
 * 표가 그릴 날짜 — 기본은 지금 구간이다.
 * 저장 구간이 지금과 다른데 낡은 것이 아니면(키움 조회가 참조 달력으로 옮긴 구간) 저장 구간을 그대로 그린다.
 * 지금 구간으로 그리면 앞쪽 날짜의 종가가 화면에서 빠지고 셀을 고칠 때 평균이 달라진다.
 */
export function resolvePre1MonthDisplayDates(storedDates: readonly string[], baseDate: string): string[] {
  const current = buildOneMonthBeforeSlots(baseDate);
  if (storedDates.length === 0 || current.length === 0) return current;
  const sameEnds =
    storedDates[0] === current[0] && storedDates[storedDates.length - 1] === current[current.length - 1];
  return sameEnds || isPre1MonthWindowStale(storedDates, baseDate) ? current : [...storedDates];
}
