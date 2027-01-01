/**
 * 가장 최근 사전증여 회차의 과세표준 ⑤에 조특법 §71 감면받은 농지분이 남아 있는지 — ⑧·⑫ 공용(`gift-required-inputs.ts`가 부른다).
 */
import { parseISO } from "@/lib/tax-engine/utc-date";
import { collectDroppedSubPriors } from "@/lib/tax-engine/gift-prior-aggregation";
import type { PriorAggregationResult } from "@/lib/tax-engine/gift-prior-aggregation";
import { isDropoutCandidateDonor } from "@/lib/tax-engine/gift-prior-round-rules";
import { isReducedFarmlandRow } from "@/lib/tax-engine/gift-prior-round-rules";
import { isWithinSec47Window } from "@/lib/tax-engine/gift-prior-round-rules";
import { farmlandRoundDeduction } from "@/lib/tax-engine/gift-prior-round-rules";
import { farmlandRoundFacts } from "@/lib/tax-engine/gift-prior-round-rules";
import { farmlandRoundValue } from "@/lib/tax-engine/gift-prior-round-rules";
import { farmlandRoundCreditBasis } from "@/lib/tax-engine/gift-prior-round-rules";
import type { FarmlandRoundCreditBasis } from "@/lib/tax-engine/gift-prior-round-rules";
import { roundAggregatedEarlierConfirmed } from "@/lib/tax-engine/gift-prior-round-rules";
import { priorAggregatedValue } from "@/lib/tax-engine/gift-prior-round-rules";
import { usedDeductionsByDate } from "@/lib/tax-engine/gift-prior-round-rules";
import { roundCandidateRows } from "@/lib/tax-engine/gift-prior-round-rules";
import { roundRowsOn } from "@/lib/tax-engine/gift-prior-round-rules";
import { GIFT } from "@/lib/tax-engine/legal-codes";
import type { GiftDonorRelation } from "@/lib/tax-engine/types/inheritance-gift.types";
import type { PriorGift } from "@/lib/tax-engine/types/inheritance-gift.types";

function mixedFarmlandRoundTaxBaseMessage(roundDate: string, isLatest = true): string {
  return (
    `${isLatest ? "가장 최근 사전증여 회차" : "만료 회차 대신 공제하는 사전증여 회차"}(${roundDate})의 과세표준 ⑤가 그 회차에 합산된 사전증여 가액 합계(감면 농지는 과세부분)보다 큽니다. ` +
    "감면받은 농지분이 들어 있으면 감면분을 뺀 ⑤와 산출세액 ⑦을 입력하세요. 감면분을 이미 뺀 값이면 그 ⑤에 포함된 " +
    "더 이전 증여(합산기간이 지난 회차 포함)를 사전증여 행으로 모두 입력하세요. ⑤에 증여자가 대신 낸 증여세가 들어 있으면 " +
    "그 금액을 같은 증여일의 사전증여 행(⑤·⑦은 같은 값)으로 입력하세요(상증법 §36). 이력에서 불러온 행이면 별도 행을 넣지 말고 " +
    "그 행을 삭제한 뒤 다시 불러오세요" +
    "(감면·과세 혼합 회차의 §58 공제액에 대한 직접 해석은 찾지 못함 — 확인 필요)"
  );
}

/** 합산기간이 지난 앞 회차가 섞인 감면 농지 회차 — ⑤에 감면분이 든 것이 확인됐지만 엔진이 자동으로 빼지 않는다 */
function dropoutFarmlandTaxBaseMessage(roundDate: string): string {
  return (
    `가장 최근 사전증여 회차(${roundDate})는 조특법 §71 감면 농지 회차인데 과세표준 ⑤에 감면받은 농지분이 들어 있습니다(그 회차 가액 합계 − ⑤ = 그 회차 ` +
    "증여재산공제). 그 회차에 이번 합산기간이 지난 앞 증여가 섞여 있어 자동으로 빼지 않으니, 감면분을 뺀 ⑤와 산출세액 ⑦을 입력하세요" +
    `(직접 해석은 찾지 못함 — 확인 필요). (${GIFT.PRIOR_TAX_CREDIT} 납부세액공제)`
  );
}

/**
 * 감면 농지 회차 ⑤가 감면분을 뺀 값인지 가리려면 그 회차에 합산되지 않은 직계존속 증여가 이미 쓴 공제가 필요한데, 입력한 행만으로 알 수 없다.
 * 「10년 내 기사용 공제」는 이번 증여 기준이라 대신 쓰지 않는다.
 */
export function farmlandUsedDeductionMessage(roundDate: string): string {
  return (
    `감면 농지가 있는 사전증여 회차(${roundDate})의 과세표준 ⑤가 감면분을 뺀 값인지 가리려면, 그 회차 전 10년 안의 다른 직계존속 증여(조부모, ` +
    "그 회차 전에 사망한 부·모 등 그 회차에 합산되지 않은 증여, 같은 날 조부모 증여 포함)에서 이미 쓴 증여재산공제를 알아야 합니다. 그 회차 감면 농지 행의 「그 회차 전에 이미 쓴 " +
    `증여재산공제」에 그 금액을 입력하세요(없었으면 0 · 같은 날 행은 같은 값). (${GIFT.GIFT_DEDUCTION} 증여재산공제)`
  );
}

/**
 * 뒤 회차가 합산하지 않은 감면 농지 회차 — 이번에 가산하는 과세부분의 세액을 구할 ⑤·⑦을 정할 수 없다(엔진 `separateFarmlandValueDates`).
 */
export function separateFarmlandValueIssue(roundDate: string): string {
  return (
    `감면 농지가 있는 앞 회차(${roundDate})는 뒤 회차가 합산하지 않아(앞선 증여 합계 1천만원 미만) 그 과세부분의 세액을 따로 공제합니다. ` +
    "감면분을 뺀 과세표준 ⑤와 산출세액 ⑦을 입력하세요(그 회차가 더 이른 증여를 합산했으면 그 누적액). 그 회차 전에 다른 직계존속 증여가 " +
    "증여재산공제를 썼으면 감면 농지 행의 「그 회차 전에 이미 쓴 증여재산공제」에 그 금액을 입력하면 신고서 값에서 감면분을 뺍니다 " +
    `(그 과세부분의 세액을 정한 직접 해석은 찾지 못함 — 확인 필요). (${GIFT.PRIOR_TAX_CREDIT} 납부세액공제)`
  );
}

/**
 * 가장 최근 합산 회차의 합산 행에 §71 감면받은 농지(㉯ < 가액)가 있고 그 회차 ⑤가 그 회차 합산 행(탈락 회차·그 뒤 사망한 증여자
 * 행 포함)의 가액 합(농지는 ㉯)보다 크면 ⑤에 감면분이 남아 있다 — 그대로 두면 §58 공제가 가산하지 않는 감면분 세액까지 뺀다.
 * 감면 농지 회차는 엔진이 감면분을 뺀다(`agg.farmlandRoundBasis`) — 여기 걸리는 것은 엔진이 빼지 못한 경우다(직접 입력 요구).
 * 감면 농지는 같은 날 행뿐 아니라 앞 날 행도 본다 — 그 회차가 감면세액 0인 농지 증여
 * (5년 한도 소진)면 그 회차 행에 농지 표시가 없는데 앞 농지가액 전액이 ⑤에 들어 있다.
 * 그 회차에 합산된 증여자가 이번 증여일 전에 사망했으면 감면분을 뺀 ⑤·⑦을 가액 비율로 나눈다(사용자 결정 2027-01-01 — 겹친 사안의
 * 회신은 없음, 확인 필요). 엔진이 감면분을 빼지 않으므로 감면분이 든 ⑤(가액 합 − ⑤ = 그 회차 공제)는 금액과 관계없이 막는다.
 * 아래 두 조합은 ⑤·⑦을 고쳐도 산식을 정할 근거가 없어 막는다(확인 필요): 사망한 증여자의 행 자체가 감면 농지 · 합산기간이 지난
 * 앞 회차에도 감면 농지(그 ⑦까지 뺄셈).
 * 행은 원 목록에서 본다(전액 감면 행은 합산 목록에 없다). 이번 증여가 감면 농지면 호출처가 ㉯를 떼고 넘긴다.
 * 탈락 회차(합산기간이 지난 앞 회차)가 있어도 엔진이 감면분을 빼지 않으므로 감면분이 든 ⑤로 확인되면(가액 합 − ⑤ = 그 회차 공제) 막는다.
 * 한계(확인 필요): 탈락 회차가 있고 감정평가수수료 등이 더 빠져 꼭 맞지 않는 신고서 값은 가려내지 못해 결과에 알린다.
 * 직접 입력한 행에 대납액이 빠져 ⑤가 커진 회차도 걸린다(이력 불러오기 행에는 더해져 있다) — 문구가 §36 재차증여 행 입력을 안내한다.
 */
export function mixedFarmlandRoundTaxBaseIssue(
  agg: PriorAggregationResult,
  priorGifts: readonly PriorGift[],
  giftDate: string,
  donor: GiftDonorRelation,
  /** 이번 증여의 「10년 내 기사용 공제」 — 값이 있는데 그 증여 행이 없으면 감면 농지 회차가 쓸 수 있던 공제를 알 수 없다 */
  priorUsedDeduction = 0,
): string | undefined {
  const latest = agg.matchedPriorGifts[0];
  if (!latest) return undefined;
  const blankPortion = agg.matchedPriorGifts.find((g) => g.farmlandPortionNeedsUsedDeduction);
  if (blankPortion) return farmlandUsedDeductionMessage(blankPortion.giftDate);
  const unknownUse = (roundDate: string) => usedDeductionUnknown(agg, priorGifts, roundDate, giftDate, donor, priorUsedDeduction);
  // 가장 최근 회차가 만료면 대신 쓰는 회차의 ⑦을 공제한다(§58①) — 그 회차도 같은 기준으로 본다. 사망·탈락 몫이 있으면 `giftPriorTimeBarredIssue`가 막는다
  const substitute =
    latest.giftTaxTimeBarred === true && !agg.timeBarredSubstituteNeedsMarginal
      ? agg.matchedPriorGifts.find((g) => g.giftTaxTimeBarred !== true)
      : undefined;
  if (substitute && (substitute.computedTax ?? 0) > 0 && roundRowsOn(priorGifts, substitute.giftDate, giftDate, donor).some(isReducedFarmlandRow)) {
    if (unknownUse(substitute.giftDate)) return farmlandUsedDeductionMessage(substitute.giftDate);
    const issue = unresolvedRoundIssue(priorGifts, substitute, giftDate, donor, farmlandRoundCreditBasis(priorGifts, substitute.giftDate, giftDate, donor), false);
    if (issue) return issue;
  }
  const separate = separateFarmlandDates(agg, priorGifts, giftDate, donor).find(unknownUse);
  if (separate) return farmlandUsedDeductionMessage(separate);
  const sameDayFarmland = roundRowsOn(priorGifts, latest.giftDate, giftDate, donor).some(isReducedFarmlandRow);
  if (!sameDayFarmland) {
    // 탈락 회차의 일부 감면 농지는 「계산 미지원」(farmland_partial)이 말한다 — ⑤를 고치라고 먼저 안내하지 않는다
    if (agg.dropoutNeedsDirectInput === "farmland_partial") return undefined;
    const latestDate = parseISO(latest.giftDate);
    const earlierFarmland = priorGifts.some(
      (g) =>
        isDropoutCandidateDonor(g, giftDate, donor) &&
        g.giftDate < latest.giftDate &&
        isWithinSec47Window(g.giftDate, latestDate) &&
        !(g.donorDeceasedDate !== undefined && g.donorDeceasedDate < latest.giftDate) &&
        isReducedFarmlandRow(g),
    );
    if (!earlierFarmland) return undefined;
  }
  if (sameDayFarmland && (latest.computedTax ?? 0) > 0) {
    const deceasedFarmland = roundCandidateRows(priorGifts, latest.giftDate, giftDate, donor).some(
      (g) => g.donorDeceasedDate !== undefined && g.donorDeceasedDate < giftDate && isReducedFarmlandRow(g),
    );
    const overlap =
      agg.priorRoundHadDeceasedExclusion && deceasedFarmland
        ? "이번 증여일 전에 사망한 증여자가 준 감면 농지도 함께 합산돼 있어"
        : collectDroppedSubPriors(priorGifts, latest.giftDate, giftDate, donor).some(isReducedFarmlandRow)
          ? "이번 합산기간이 지난 앞 회차에도 감면 농지가 있어"
          : undefined;
    if (overlap) {
      return (
        `가장 최근 사전증여 회차(${latest.giftDate})에 감면받은 농지가 있고 ${overlap} 공제할 산출세액을 정할 수 없습니다. ` +
        `이 조합은 계산을 지원하지 않습니다(확인 필요). (${GIFT.PRIOR_TAX_CREDIT} 납부세액공제)`
      );
    }
  }
  const facts = farmlandRoundFacts(priorGifts, latest.giftDate, giftDate, donor);
  // 만료 회차의 ⑤·⑦은 공제에 쓰지 않는다(산출세액 0도 공제할 것이 없다)
  const deceased = agg.priorRoundHadDeceasedExclusion;
  const credited = (latest.computedTax ?? 0) > 0 && latest.giftTaxTimeBarred !== true;
  if (sameDayFarmland && credited) {
    // 사망 안분은 감면분을 뺀 ⑤만 받는다 — 그 ⑤면 가액 합 − ⑤가 감면분 + 그 회차 공제 이상이다(감정평가수수료 등이 더 빠지면 커진다).
    // 합산기간이 지난 앞 회차가 섞이면 엔진이 감면분을 빼지 않으므로, 감면분이 든 ⑤로 확인되면(가액 합 − ⑤ = 그 회차 공제) 막는다
    const tooHigh = deceased
      ? facts.gap < facts.excludedValue + (facts.deduction ?? farmlandRoundDeduction(latest.giftDate, facts.marriageBirth, 0, facts.minor))
      : agg.priorRoundHadDropout && farmlandRoundValue(priorGifts, latest.giftDate, giftDate, donor)?.state === "includes_reduced";
    if (
      unknownUse(latest.giftDate) ||
      (tooHigh &&
        (facts.used === undefined ||
          (!facts.usedEntered && unexplainedUsedDeduction(agg, priorGifts, latest.giftDate, giftDate, priorUsedDeduction) > 0)))
    ) {
      return farmlandUsedDeductionMessage(latest.giftDate);
    }
    if (tooHigh) return (deceased ? mixedFarmlandRoundTaxBaseMessage(latest.giftDate) : dropoutFarmlandTaxBaseMessage(latest.giftDate)) + CHECK_USED_DEDUCTION;
  }
  return unresolvedRoundIssue(priorGifts, latest, giftDate, donor, agg.farmlandRoundBasis, true);
}

const CHECK_USED_DEDUCTION = " 이미 뺀 값이면 그 회차 감면 농지 행의 「그 회차 전에 이미 쓴 증여재산공제」를 확인하세요.";

/** 쓴 공제와 관계없이 ⑤에 감면분이 남아 있는 회차(⑤ > 합산했을 수 있는 가액 합)·혼인·출산 공제와 겹쳐 가리지 못하는 회차 */
function unresolvedRoundIssue(
  priorGifts: readonly PriorGift[],
  round: PriorGift,
  giftDate: string,
  donor: GiftDonorRelation,
  /** 엔진이 감면분을 뺀 ⑤·⑦ */
  basis: FarmlandRoundCreditBasis | undefined,
  isLatest: boolean,
): string | undefined {
  const facts = farmlandRoundFacts(priorGifts, round.giftDate, giftDate, donor);
  // 상한 확인 — 그 회차가 앞선 증여를 합산했는지 확인되지 않아도 합산했을 수 있는 행까지 더한 금액과 비교한다
  const candidateSum = roundCandidateRows(priorGifts, round.giftDate, giftDate, donor).reduce((s, g) => s + priorAggregatedValue(g), 0);
  if ((basis?.giftTaxBase ?? round.giftTaxBase ?? 0) > candidateSum) return mixedFarmlandRoundTaxBaseMessage(round.giftDate, isLatest);
  // 혼인·출산 공제를 다시 빼는 감면 농지 회차 — ⑤·⑦이 감면분을 뺀 값인지 확인되지 않으면 감면분 세액까지 공제된다
  const sameDayFarmland = roundRowsOn(priorGifts, round.giftDate, giftDate, donor).some(isReducedFarmlandRow);
  if (!sameDayFarmland || basis || !(facts.marriageBirth > 0) || !(facts.excludedValue > 0)) return undefined;
  // 다른 직계존속 증여가 쓴 공제를 모르면 그 공제가 얼마든(0~한도) 감면분을 뺀 값일 때만 받는다 — 감면분이 든 값일 수 있으면 먼저 물었다
  const ownDeduction = facts.gap - facts.excludedValue;
  const alreadyExcluded =
    facts.deduction === undefined
      ? ownDeduction <= farmlandRoundDeduction(round.giftDate, facts.marriageBirth, 0, facts.minor) && ownDeduction >= facts.marriageBirth
      : ownDeduction === facts.deduction;
  return alreadyExcluded
    ? undefined
    : `${isLatest ? "가장 최근 사전증여 회차" : "만료 회차 대신 공제하는 사전증여 회차"}(${round.giftDate})는 감면 농지와 혼인·출산 공제가 함께 있는데 과세표준 ⑤가 감면분을 뺀 값인지 ` +
        "확인되지 않아 공제할 산출세액을 정할 수 없습니다. 감면분을 뺀 ⑤와 산출세액 ⑦을 입력하세요." +
        CHECK_USED_DEDUCTION +
        ` 맞게 입력해도 막히면 계산을 지원하지 않는 조합입니다(확인 필요). (${GIFT.PRIOR_TAX_CREDIT} 납부세액공제)`;
}

/**
 * 그 감면 농지 회차 전에 다른 직계존속 증여가 쓴 공제를 물어야 하는가 — 가장 최근 회차·만료 회차 대신 쓰는 회차·따로 과세된 회차 공용.
 * 행으로 구할 수 없거나, 행에서 구한 공제(행이 없으면 0)로는 ⑤가 어느 쪽으로도 맞지 않거나, 「10년 내 기사용 공제」 가운데 행으로 설명되지 않는 금액이
 * 그 회차 전에 쓴 것이면 ⑤가 이미 감면분을 뺀 값일 수 있을 때다.
 * 행으로 일부를 알고 설명되지 않는 금액이 감면분보다 크면(그중 일부만 그 회차 전에 썼어야 맞는다) 막지 않고 결과에 알린다
 * (엔진 `assumedIncludesReduced` — 사양 시료 「조부 2천만 · 감면분 2천만 · 기사용 공제 5천만」).
 */
function usedDeductionUnknown(
  agg: PriorAggregationResult,
  priorGifts: readonly PriorGift[],
  roundDate: string,
  giftDate: string,
  donor: GiftDonorRelation,
  priorUsedDeduction: number,
): boolean {
  const value = farmlandRoundValue(priorGifts, roundDate, giftDate, donor);
  if (!value) return false;
  if (value.state === "needs_used_deduction") return true;
  const { usedEntered, otherRows } = farmlandRoundFacts(priorGifts, roundDate, giftDate, donor);
  if (usedEntered || !value.ambiguous) return false;
  if (value.state === "unmatched") return true;
  const unexplained = unexplainedUsedDeduction(agg, priorGifts, roundDate, giftDate, priorUsedDeduction);
  if (unexplained <= 0) return false;
  return otherRows.length === 0 || (value.assumedIncludesReduced && unexplained <= value.excludedValue);
}

/** 공제할 회차가 합산하지 않은(또는 합산했는지 모르는) 앞 감면 농지 회차 — 감면분이 든 ⑤로 보면 그 세액이 공제에서 빠진다 */
function separateFarmlandDates(agg: PriorAggregationResult, priorGifts: readonly PriorGift[], giftDate: string, donor: GiftDonorRelation): string[] {
  const live = agg.matchedPriorGifts.filter((g) => g.giftTaxTimeBarred !== true);
  const credited = live[0];
  if (!credited || roundAggregatedEarlierConfirmed(priorGifts, credited.giftDate, giftDate, donor)) return [];
  return live
    .filter(
      (g) =>
        g.giftDate < credited.giftDate &&
        (g.computedTax ?? 0) > 0 &&
        farmlandRoundValue(priorGifts, g.giftDate, giftDate, donor)?.state === "includes_reduced",
    )
    .map((g) => g.giftDate);
}

/**
 * 「10년 내 기사용 공제」 가운데, 이번 계산에서 합산되지 않는 직계존속 행이 쓴 공제로 설명되지 않는 금액. 그 감면 농지 회차와 같은 날의 전액 감면 행은
 * 그 회차 자신이라 세지 않는다. 그 뒤 사망해 이번 합산에서 빠지는 증여자의 행은 센다(그 공제가 기사용 공제로 들어온다).
 */
function unexplainedUsedDeduction(
  agg: PriorAggregationResult,
  priorGifts: readonly PriorGift[],
  roundDate: string,
  giftDate: string,
  priorUsedDeduction: number,
): number {
  // 사망한 증여자의 행이 그 회차와 같은 날이면 둘의 몫을 나눌 수 없다 — 그 회차가 쓴 공제로 본다
  if (priorUsedDeduction <= 0 || agg.deceasedExcludedPriorGifts.some((g) => g.giftDate === roundDate)) return 0;
  const notAggregated = [
    ...agg.deceasedExcludedPriorGifts,
    ...agg.fullyReducedFarmlandPriorGifts.filter((g) => g.giftDate !== roundDate),
    ...agg.otherGroupPriorGifts,
  ];
  // 감면 농지 행의 ⑤가 감면분을 뺀 값인지 모르면 가장 작은 값만 설명된 것으로 본다 — 감면분을 쓴 공제로 세지 않는다
  const explained = usedDeductionsByDate(priorGifts, notAggregated, giftDate).reduce(
    (s, { values, reducedUnknown }) => s + (!values?.length ? 0 : reducedUnknown ? Math.min(...values) : Math.max(...values)),
    0,
  );
  return Math.max(0, priorUsedDeduction - explained);
}
