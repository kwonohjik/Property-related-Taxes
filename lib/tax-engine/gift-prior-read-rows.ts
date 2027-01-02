/**
 * 증여세 사전증여 — 계산이 과세표준 ⑤·산출세액 ⑦을 읽는 행과, 같은 날 행에 그 날 합계를 적었는지 확인하라는 안내.
 *
 * 안내(사용자 결정 2027-01-01 — 계산은 그대로 두고 막지 않는다): 같은 날 두 행 이상에 똑같이 적은 ⑤가 「그 회차 증여가액 합계 −
 * 가능한 증여재산공제」보다 작으면 합계가 아니라 나눈 값일 수 있다. 감정평가수수료·재해손실공제로 실제로 더 작은 신고도 있어 막지 않는다
 * (상증법 §47①·§55① · 재산세과-904).
 * 한계: 산출세액만 나눠 적은 경우와, 그 회차가 합산한 더 이른 증여를 행으로 넣지 않은 경우는 가려내지 못한다.
 */
import { collectDroppedSubPriors } from "./gift-prior-dropout-rounds";
import { aggregatedRoundRows } from "./gift-prior-round-rules";
import { priorAggregatedValue } from "./gift-prior-round-rules";
import { roundAggregatedEarlier } from "./gift-prior-round-rules";
import { sameDateDeceasedPriors } from "./gift-prior-round-rules";
import { resolveGiftDeductionRule } from "./deductions/gift-deductions";
import { GIFT } from "./legal-codes";
import type { PriorAggregationResult } from "./types/gift-prior-aggregation.types";
import type { DonorRelation, GiftDonorRelation, PriorGift } from "./types/inheritance-gift.types";

/**
 * 계산이 ⑤·⑦을 읽는 행. 보통은 가장 최근 회차와 탈락 회차의 날만 읽는다. 앞 회차까지 읽는 경로(가장 최근 회차가 만료 ·
 * 재산세과-602 · 가장 최근 회차나 탈락 회차가 앞선 증여를 합산하지 않음)에서만 나머지 날도 본다.
 */
export function rowsReadByCalc(
  agg: PriorAggregationResult,
  priorGifts: readonly PriorGift[],
  giftDate: string,
  donor: GiftDonorRelation,
): PriorGift[] {
  const latest = agg.matchedPriorGifts[0];
  if (!latest) return [];
  const dropped = collectDroppedSubPriors(priorGifts, latest.giftDate, giftDate, donor);
  const rows = [...agg.matchedPriorGifts, ...dropped];
  const notAggregated = (date: string) => !roundAggregatedEarlier(priorGifts, date, giftDate, donor);
  const readsEarlier =
    latest.giftTaxTimeBarred === true ||
    agg.nestedChainRoundDates !== undefined ||
    notAggregated(latest.giftDate) ||
    (dropped.length > 0 && notAggregated(dropped[0].giftDate));
  if (readsEarlier) return rows;
  return rows.filter((r) => r.giftDate === latest.giftDate || r.giftDate === dropped[0]?.giftDate);
}

/** 증여자 → §53 관계 — 그 증여 때 미성년이었다는 표시가 없으면 한도가 큰 쪽(수증자 성년) */
function deductionRelation(donor: GiftDonorRelation, minor: boolean): DonorRelation {
  if (donor === "father" || donor === "mother" || donor === "grandparent") return minor ? "lineal_ascendant_minor" : "lineal_ascendant_adult";
  if (donor === "spouse" || donor === "lineal_descendant") return donor;
  return donor === "other" ? "none" : "other_relative";
}

const won = (v: number) => `${v.toLocaleString("ko-KR")}원`;

/** 같은 날 행의 ⑤가 그 날 합계가 아닐 수 있다는 안내 — 화면(3단계)·결과 「주의 사항」 공용 */
export function sameDateTaxBaseNotices(
  agg: PriorAggregationResult,
  priorGifts: readonly PriorGift[],
  giftDate: string,
  donor: GiftDonorRelation,
): string[] {
  const read = rowsReadByCalc(agg, priorGifts, giftDate, donor);
  return [...new Set(read.map((r) => r.giftDate))].sort().flatMap((date) => {
    const own = read.filter((r) => r.giftDate === date);
    // 이번 증여일의 행은 이번 계산에서 함께 공제한다(그 행의 ⑤·⑦은 따로 신고한 값일 수 있다)
    if (date === giftDate) return [];
    const round = aggregatedRoundRows(priorGifts, date, giftDate, donor);
    const sameDay = round.filter((g) => g.giftDate === date);
    const base = own[0].giftTaxBase;
    const reported = [...own, ...sameDateDeceasedPriors(priorGifts, date, giftDate, donor)];
    if (sameDay.length < 2 || base === undefined || reported.some((r) => r.giftTaxBase !== base)) return [];
    // 감면 농지는 감면분을 뺀 가액으로 본다
    const total = round.reduce((s, g) => s + priorAggregatedValue(g), 0);
    const deduction =
      resolveGiftDeductionRule(date).limits[deductionRelation(donor, sameDay.some((g) => g.doneeWasMinorAtGift === true))] +
      Math.min(round.reduce((s, g) => s + (g.roundMarriageBirthDeduction ?? 0), 0), 100_000_000);
    if (base >= total - deduction) return [];
    return [
      `같은 증여일(${date})의 사전증여 행에 적은 과세표준 ⑤ ${won(base)}이 그 회차 증여가액 합계 ${won(total)}에서 증여재산공제로 뺄 수 있는 ` +
        `${won(deduction)}을 뺀 금액보다 작습니다. 모든 행에 그 날 합계를 적었는지(행별로 나눈 값이 아닌지) 과세표준 ⑤와 산출세액 ⑦을 확인하세요. ` +
        `감정평가수수료·재해손실공제로 실제로 더 작으면 그대로 두세요. (${GIFT.AGGREGATION_SAME_PERSON} · ${GIFT.PRIOR_TAX_CREDIT} 납부세액공제)`,
    ];
  });
}
