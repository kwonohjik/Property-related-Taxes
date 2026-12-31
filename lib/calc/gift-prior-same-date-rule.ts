/**
 * 증여세 사전증여 — **같은 날 행** 입력 규약 (2026-12-30).
 *
 * ⑤·⑦은 「그 회차 신고서·결정 내역」 값(앞 증여를 합산했으면 누적액)이라 증여일(회차) 단위다. 엔진은 그 날 첫 행만 읽으므로
 * 행마다 나눠 넣으면 입력 순서·행 수로 세액이 갈린다. 나눠 추정하지 않고 값이 맞지 않으면 막는다.
 *   - `giftPriorSameDateIssue` (⑧·⑫ — `giftDropoutPriorDeductionIssue`가 부른다): 계산에 읽는 날의 ⑤·⑦ 일치 ·
 *     ⑫(행마다 합산)는 그 날 한 행에만 · 사망분이 든 같은 날 회차 중 계산할 수 없는 조합.
 *   - `giftPriorSameDatePerRowIssue` (⑧ 전용 — ④가 자동 채움·이력 표지를 뗀다): 값이 우연히 같은 행 단독 값.
 * 같은 날 따로 신고·납부한 세액의 §58 공제를 직접 다룬 해석은 찾지 못했다(확인 필요) — 현행대로 그 날 ⑦을 공제한다.
 */
import { computePriorGiftBaseTaxPrefill } from "@/lib/calc/prior-gift-auto-tax-single";
import { aggregatePriorGiftsForGift } from "@/lib/tax-engine/gift-prior-aggregation";
import { collectDroppedSubPriors } from "@/lib/tax-engine/gift-prior-aggregation";
import type { PriorAggregationResult } from "@/lib/tax-engine/gift-prior-aggregation";
import { getDonorGroup } from "@/lib/tax-engine/gift-prior-round-rules";
import { isReducedFarmlandRow } from "@/lib/tax-engine/gift-prior-round-rules";
import { priorAggregatedValue } from "@/lib/tax-engine/gift-prior-round-rules";
import { roundAggregatedEarlier } from "@/lib/tax-engine/gift-prior-round-rules";
import { sameDateDeceasedPriors } from "@/lib/tax-engine/gift-prior-round-rules";
import { GIFT } from "@/lib/tax-engine/legal-codes";
import type { GiftDonorRelation } from "@/lib/tax-engine/types/inheritance-gift.types";
import type { PriorGift } from "@/lib/tax-engine/types/inheritance-gift.types";

/**
 * 계산이 ⑤·⑦을 읽는 행. 보통은 가장 최근 회차와 탈락 회차의 날만 읽는다. 앞 회차까지 읽는 경로(가장 최근 회차가 만료 ·
 * 재산세과-602 · 가장 최근 회차나 탈락 회차가 앞선 증여를 합산하지 않음)에서만 나머지 날도 본다.
 */
function rowsReadByCalc(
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

function mismatchedDate(rows: readonly PriorGift[]): string | undefined {
  return rows.find((r) => {
    const first = rows.find((o) => o.giftDate === r.giftDate)!;
    return (
      (r.giftTaxBase ?? 0) !== (first.giftTaxBase ?? 0) || (r.computedTax ?? 0) !== (first.computedTax ?? 0)
    );
  })?.giftDate;
}

/** 계산에 읽는 증여일 가운데 행끼리 ⑤·⑦이 다른 날이 있으면 문구 — 증여세 ⑧·⑫ · 상속 이력 불러오기 공용 */
export function giftPriorSameDateValueIssue(
  giftDate: string,
  donor: GiftDonorRelation,
  priorGifts: readonly PriorGift[],
  agg: PriorAggregationResult,
): string | undefined {
  // 계산에 읽는 날의 같은 날 사망 증여자 행도 그 날 ⑦ 안분에 들어가므로 같은 합계 값이어야 한다
  const read = rowsReadByCalc(agg, priorGifts, giftDate, donor);
  const deceased = [...new Set(read.map((r) => r.giftDate))].flatMap((d) => sameDateDeceasedPriors(priorGifts, d, giftDate, donor));
  const date = mismatchedDate([...read, ...deceased]);
  if (date === undefined) return undefined;
  return (
    `같은 증여일(${date})의 사전증여 행이 여럿인데 과세표준 ⑤·산출세액 ⑦이 서로 다릅니다. 모든 행에 그 날 신고서·결정 내역의 ` +
    "합계 값을 똑같이 입력하세요(행별로 나눈 값은 넣지 않습니다). 따로 신고해 그 날 합계가 없으면 같은 날 증여를 한 건으로 계산한 " +
    `과세표준·산출세액을 모든 행에 같게 입력하세요. (${GIFT.AGGREGATION_SAME_PERSON} · ${GIFT.PRIOR_TAX_CREDIT} 납부세액공제)`
  );
}

/**
 * ⑫ 추가 할증세액은 합산 행마다 더한다 — 같은 날 두 행 이상에 값이 있으면 회차 합계를 행마다 적은 것과 행별 몫을 가릴 수 없다.
 * 할증을 계산하는 신고(조부모 증여 · 대습 아님)에서만 읽는다.
 */
function sameDateSurchargeIssue(agg: PriorAggregationResult): string | undefined {
  const withSurcharge = agg.matchedPriorGifts.filter((g) => (g.additionalGenerationSkipSurcharge ?? 0) > 0);
  const date = withSurcharge.find((g, i) => withSurcharge.findIndex((o) => o.giftDate === g.giftDate) !== i)?.giftDate;
  if (date === undefined) return undefined;
  return (
    `같은 증여일(${date})의 사전증여 행에 추가 할증세액 ⑫가 두 행 이상 들어 있습니다. 그 날 할증세액 합계를 한 행에만 입력하고 ` +
    "나머지 행은 0을 입력하세요(사망해 합산에서 빠지는 증여자의 행이 아닌 곳에). 칸이 보이지 않으면 「그 회차에 세대생략 할증 적용」을 " +
    `켜세요. (${GIFT.SURCHARGE_PRIOR_PAID_DEDUCTION})`
  );
}

/**
 * 가장 최근 회차에 이번 증여일 전 사망한 증여자의 같은 날 증여가 있고, 그 회차에 합산기간이 지난 앞 증여나 §71 감면 농지도 있다.
 * 대법원 97누13146 뺄셈·감면분 제외와 서일46014-11750 비율을 겹치는 산식을 정할 근거가 없다(확인 필요).
 */
function sameDateDeceasedIssue(
  agg: PriorAggregationResult,
  priorGifts: readonly PriorGift[],
  giftDate: string,
  donor: GiftDonorRelation,
): string | undefined {
  const latest = agg.matchedPriorGifts[0];
  if (!latest || !((latest.computedTax ?? 0) > 0)) return undefined;
  const deceased = sameDateDeceasedPriors(priorGifts, latest.giftDate, giftDate, donor);
  if (deceased.length === 0) return undefined;
  const hasFarmland = [...agg.matchedPriorGifts.filter((g) => g.giftDate === latest.giftDate), ...deceased].some(
    isReducedFarmlandRow,
  );
  if (!agg.droppedSubPrior && !hasFarmland) return undefined;
  return (
    `가장 최근 사전증여 회차(${latest.giftDate})에 이번 증여일 전에 사망한 증여자의 같은 날 증여가 있는데, 그 회차에 ` +
    `${agg.droppedSubPrior ? "이번 합산기간이 지난 앞 증여도 합산돼" : "감면받은 농지도 함께 들어 있어"} 공제할 산출세액을 정할 수 없습니다. ` +
    `이 조합은 계산을 지원하지 않습니다. (${GIFT.PRIOR_TAX_CREDIT} 납부세액공제)`
  );
}

/** 따로 과세된 회차의 같은 날 사망 증여자 행이 §71 감면 농지 — 생존분 가액 비율을 적용할 금액을 정할 근거가 없다 */
function separateDeceasedFarmlandIssue(agg: PriorAggregationResult): string | undefined {
  const date = agg.separateRoundDeceasedFarmlandDates?.[0];
  if (date === undefined) return undefined;
  return (
    `따로 과세된 앞 회차(${date})에 이번 증여일 전에 사망한 증여자의 같은 날 증여가 있고 그 증여가 감면받은 농지라, ` +
    `공제할 산출세액을 정할 수 없습니다. 이 조합은 계산을 지원하지 않습니다. (${GIFT.PRIOR_TAX_CREDIT} 납부세액공제)`
  );
}

/** ⑧·⑫ — 같은 날 행 차단 문구(첫 위반). `agg` = 같은 인자의 `aggregatePriorGiftsForGift` */
export function giftPriorSameDateIssue(
  giftDate: string,
  donor: GiftDonorRelation,
  priorGifts: readonly PriorGift[],
  agg: PriorAggregationResult,
  isSubstituteGift?: boolean,
): string | undefined {
  return (
    giftPriorSameDateValueIssue(giftDate, donor, priorGifts, agg) ??
    (getDonorGroup(donor) === "B" && !isSubstituteGift ? sameDateSurchargeIssue(agg) : undefined) ??
    sameDateDeceasedIssue(agg, priorGifts, giftDate, donor) ??
    separateDeceasedFarmlandIssue(agg)
  );
}

/**
 * ⑧ 전용 — 계산에 읽는 날에 행이 둘 이상인데 자동 채움(baseTaxPrefilled)·서로 다른 이력에서 온 ⑤·⑦은 그 행(그 이력)만의
 * 금액이다. 그 날 가액 합으로 추정한 값과 다르면 막는다(합이 공제 이하라 0·0이면 통과). 이 추정은 판정에만 쓴다.
 * @param priorGifts 이번 계산이 쓰는 행(`priorRowsForCurrentRound`) — 문구의 번호는 이 목록 순번
 */
export function giftPriorSameDatePerRowIssue(
  giftDate: string,
  donor: GiftDonorRelation | "" | undefined,
  priorGifts: readonly PriorGift[],
): string | undefined {
  if (!giftDate || !donor || priorGifts.length === 0) return undefined;
  const agg = aggregatePriorGiftsForGift([...priorGifts], giftDate, donor);
  const read = rowsReadByCalc(agg, priorGifts, giftDate, donor);
  for (const date of new Set(read.map((r) => r.giftDate))) {
    const own = read.filter((r) => r.giftDate === date);
    // 그 날 뒤에 사망해 합산에서 빠진 증여자의 행도 그 회차 ⑤·⑦에 들어 있다
    const round = [...own, ...sameDateDeceasedPriors(priorGifts, date, giftDate, donor).filter((r) => !own.includes(r))];
    if (round.length < 2) continue;
    const amount = round.reduce((s, r) => s + priorAggregatedValue(r), 0);
    const marriageBirth = round.reduce((s, r) => s + (r.roundMarriageBirthDeduction ?? 0), 0);
    const fromSeveralHistories = new Set(round.flatMap((r) => r.sourceCalculationId ?? [])).size > 1;
    for (const r of own) {
      if (!r.baseTaxPrefilled && !(fromSeveralHistories && r.sourceCalculationId)) continue;
      const total = computePriorGiftBaseTaxPrefill(r.donor, amount, date, marriageBirth);
      if (!total || (total.giftTaxBase === (r.giftTaxBase ?? 0) && total.computedTax === (r.computedTax ?? 0))) continue;
      return (
        `사전증여 ${priorGifts.indexOf(r) + 1}: 같은 증여일(${date})에 사전증여 행이 또 있는데 이 행의 ⑤·⑦은 자동 채움·이력 ` +
        "불러오기 값이고 같은 날 가액을 합쳐 추정한 값과 다릅니다. 그 날 신고서·결정 내역의 과세표준 ⑤·산출세액 ⑦을 모든 행에 " +
        "똑같이 직접 입력하세요."
      );
    }
  }
  return undefined;
}
