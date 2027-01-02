/**
 * 「기준일 이전 1개월」 일자별 종가의 날짜 짝과 평균 (소득세법 §99①3) — ⑤ 표·모드 전환·⑧이 함께 쓴다.
 *
 * 표의 칸은 현재 구간(`buildOneMonthBeforeSlots`)에서 나오는데 저장 종가는 저장 당시의 구간에 묶여 있다.
 * 휴장일 표가 바뀌면 둘이 어긋나므로 순번이 아니라 **날짜**로 맞춘다(ST-14).
 */

import type { StockTransferFormData } from "@/lib/stores/calc-wizard-stock-form";
import { parseAmount } from "@/lib/calc/number-parse";
import { calcMonthlyClosingAverage } from "@/lib/tax-engine/stock-transfer/stock-valuation-post-listing";
import { buildOneMonthBeforeSlots, isKrxHolidayInFixture, resolveValuationAnchor } from "@/lib/kiwoom/calendar";
import { isKrxTradingDay } from "@/lib/kiwoom/calendar";
import { YEAR_END_CONFIRMED_FROM } from "@/lib/kiwoom/year-end-holiday";
import { needsMarketCalendar } from "@/lib/kiwoom/market-calendar";
import { MARKET_ANCHOR_MAX_LOOKBACK_DAYS } from "@/lib/kiwoom/market-calendar";

export const PRE1_MONTH_WINDOW_STALE_MESSAGE =
  "휴장일 기준이 바뀌어 1개월 구간이나 거래일이 달라졌습니다. 종가를 다시 조회하거나 확인해 평균을 갱신하세요";

export const PRE1_MONTH_AVG_MISMATCH_MESSAGE =
  "일자별 종가의 평균과 저장된 평균이 다릅니다. 표에서 「현재 구간으로 평균 다시 계산」을 누르세요.";

export const PRE1_MONTH_YEAR_END_MISSING_MESSAGE =
  "저장된 1개월 종가에 12월 29일·30일이 빠져 있습니다. 거래가 있었던 날이면 다시 조회해 평균을 갱신하세요.";

export type Pre1MonthAxis = "transfer" | "acquisition";

export const POST_LISTING_YEAR_END_MISSING_MESSAGE =
  "저장된 상장일 이후 1개월 종가에 12월 29일·30일이 빠져 있습니다. 거래가 있었던 날이면 「일자별 입력」에서 다시 조회해 평균을 갱신하세요.";

/** 12-29·30 중 거래일 — 2027-01-02 전에는 해마다 비거래일로 보아 뺐다(Q-21). 쉰 날을 모르는 1989년까지는 판정하지 않는다 */
function isYearEndTradingDay(iso: string): boolean {
  return /-12-(29|30)$/.test(iso) && Number(iso.slice(0, 4)) >= YEAR_END_CONFIRMED_FROM && isKrxTradingDay(iso);
}

/** 종가가 있는 목록에 12-29·30 거래일 칸만 비어 있는가 */
export function isYearEndClosingMissing(dates: readonly string[], cells: readonly string[]): boolean {
  const isBlank = (i: number) => parseAmount(cells[i] || "0") <= 0;
  return dates.some((_, i) => !isBlank(i)) && dates.some((d, i) => isYearEndTradingDay(d) && isBlank(i));
}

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
 * 다만 저장 끝날과 기준일 사이에 12-29·30 거래일이 있으면 옛 연말 규칙(12-28 기산)으로 만든 구간이다.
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

  const lastYear = last.slice(0, 4);
  if ([`${lastYear}-12-29`, `${lastYear}-12-30`].some((d) => d > last && d <= baseDate && isYearEndTradingDay(d))) {
    return true;
  }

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

/**
 * 표가 그릴 날짜·종가와 그 평균 — 표, 모드 전환, ⑧이 모두 이 함수를 쓴다.
 * 평균은 거래일 칸만 센다(키움 평균과 같은 판정).
 */
export function resolvePre1MonthClosings(
  storedDates: readonly string[],
  closings: readonly string[],
  baseDate: string,
): { dates: string[]; cells: string[]; tradingDays: number; sum: number; avg: number; stale: boolean } {
  const dates = resolvePre1MonthDisplayDates(storedDates, baseDate);
  const cells = alignClosingsByDate(storedDates, closings, dates);
  return {
    dates,
    cells,
    ...calcPre1MonthAverage(dates, cells),
    stale: isPre1MonthWindowStale(storedDates, baseDate, closings),
  };
}

/** 거래일 칸만 평균한다 — 표가 셀을 고친 뒤 저장할 평균도 이 식으로 낸다 */
export function calcPre1MonthAverage(
  dates: readonly string[],
  cells: readonly string[],
): { tradingDays: number; sum: number; avg: number } {
  return calcMonthlyClosingAverage(
    [...dates],
    dates.map((d, i) => (isKrxTradingDay(d) ? parseAmount(cells[i] || "0") : 0)),
  );
}

type Pre1MonthForm = Pick<
  StockTransferFormData,
  | "transferPriceDates"
  | "transferPriceClosing"
  | "transferDatePriceAvg1Month"
  | "acquisitionPriceDates"
  | "acquisitionPriceClosing"
  | "acquisitionDatePriceAvg1Month"
>;

function resolveAxis(form: Pre1MonthForm, axis: Pre1MonthAxis, baseDate: string) {
  const [dates, closings, avg] =
    axis === "acquisition"
      ? [form.acquisitionPriceDates, form.acquisitionPriceClosing, form.acquisitionDatePriceAvg1Month]
      : [form.transferPriceDates, form.transferPriceClosing, form.transferDatePriceAvg1Month];
  return { ...resolvePre1MonthClosings(dates ?? [], closings ?? [], baseDate), storedAvg: parseAmount(avg || "0") };
}

/**
 * 「일자별 입력」으로 바꿀 때의 patch — 표 평균을 저장 평균으로 쓴다(ST-19).
 * 낡은 구간이거나 종가가 하나도 없으면 모드만 바꾼다(⑧이 막는다). 직접 입력한 평균을 지우지 않는다.
 */
export function pre1MonthDailyModePatch(
  form: Pre1MonthForm,
  axis: Pre1MonthAxis,
  baseDate: string,
): Partial<StockTransferFormData> {
  const { avg, stale } = resolveAxis(form, axis, baseDate);
  const avgText = !stale && avg > 0 ? String(avg) : undefined;
  return axis === "acquisition"
    ? { acquisitionStdInputMode: "daily", ...(avgText && { acquisitionDatePriceAvg1Month: avgText }) }
    : { transferStdInputMode: "daily", ...(avgText && { transferDatePriceAvg1Month: avgText }) };
}

/** 「일자별 입력」으로 바꾸면서 표 평균으로 덮은 직접 입력 평균 — 없거나 같으면 "" */
export function replacedDirectAverage(
  form: Pre1MonthForm,
  axis: Pre1MonthAxis,
  patch: Partial<StockTransferFormData>,
): string {
  const key = axis === "acquisition" ? "acquisitionDatePriceAvg1Month" : "transferDatePriceAvg1Month";
  const before = parseAmount(form[key] || "0");
  return patch[key] !== undefined && before > 0 && before !== parseAmount(patch[key]) ? String(before) : "";
}

/**
 * ⑧ — 저장한 일자별 종가에서 알릴 것.
 * 일자별 입력은 표 평균과 전송하는 저장 평균이 갈리면 차단하고, 직접 입력은 사용자가 평균을 손으로
 * 고쳤을 수 있어 경고만 한다. 빈 거래일은 일자별 입력이면 표가 이미 알린다.
 */
export function pre1MonthClosingIssue(
  form: Pre1MonthForm,
  axis: Pre1MonthAxis,
  baseDate: string,
  daily: boolean,
): { field: string; message: string; severity: "error" | "warning" } | undefined {
  const { dates, cells, avg, stale, storedAvg } = resolveAxis(form, axis, baseDate);
  const at = (message: string) => ({
    field: daily ? `${axis}PriceClosing` : `${axis}DatePriceAvg1Month`,
    message,
    severity: daily ? ("error" as const) : ("warning" as const),
  });
  if (stale) return at(PRE1_MONTH_WINDOW_STALE_MESSAGE);
  if (avg <= 0) return undefined;
  if (daily) return storedAvg > 0 && storedAvg !== avg ? at(PRE1_MONTH_AVG_MISMATCH_MESSAGE) : undefined;
  return isYearEndClosingMissing(dates, cells) ? at(PRE1_MONTH_YEAR_END_MISSING_MESSAGE) : undefined;
}
