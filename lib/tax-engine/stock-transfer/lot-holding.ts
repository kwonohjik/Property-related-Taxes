/**
 * 매수 건이 있는 종목의 **종목 단위 보유기간** — 실제로 매칭된 매수 건에서 정한다 (§104②)
 *
 * 분할·일자별 다건에서는 1단계 취득일·취득원인이 입력이 아니다(매수 건이 정본). 1단계 값으로 재면
 * 상속·이월과세 매수 건(장기)이 「단기」가 되거나, 남아 있던 옛 날짜가 표시를 바꾼다.
 * 세액은 매수 건별로 이미 갈린다 — 여기 값은 표시와 「종목 하나 = 세율 하나」인 경로가 읽는다.
 */

import { differenceInDays, differenceInMonths } from "../utc-date";
import { resolveStockDeemedDate } from "./stock-deemed-acquisition-date";
import type { MatchedSubLot } from "./types/stock-transfer.types";

export interface LotHoldingSummary {
  /** 전부 1년 이상 / 전부 1년 미만 / 섞임 */
  mix: "long" | "short" | "mixed";
  /** 가장 오래 보유한 매수 건의 기간 */
  months: number;
  days: number;
  isDeemedApplied: boolean;
}

export function summarizeLotHolding(
  matched: readonly MatchedSubLot[],
  is94_4: boolean,
): LotHoldingSummary | undefined {
  if (matched.length === 0) return undefined;
  const spans = matched.map((m) => {
    const { effectiveDate, isDeemedApplied } = resolveStockDeemedDate(m.acquisitionDate, is94_4);
    return {
      days: differenceInDays(m.saleDate, effectiveDate),
      months: differenceInMonths(m.saleDate, effectiveDate),
      isDeemedApplied,
    };
  });
  const longest = spans.reduce((a, b) => (b.days > a.days ? b : a));
  const shortCount = matched.filter((m) => m.isShortTerm).length;
  return {
    mix: shortCount === 0 ? "long" : shortCount === matched.length ? "short" : "mixed",
    ...longest,
  };
}
