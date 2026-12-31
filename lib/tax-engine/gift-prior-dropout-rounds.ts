/**
 * 증여세 §58 — 「앞 회차」 후보: 합산기간이 지난 탈락 회차(R-6)와 사망 증여자 합산제외 회차.
 * `gift-prior-aggregation.ts`에서 분리(파일 크기 정책, 2026-12-31) — 그쪽이 공개 함수를 같은 이름으로 다시 내보낸다.
 */
import { isBefore, parseISO } from "./utc-date";
import { isAggregationDonor } from "./gift-prior-round-rules";
import { isDeceasedOtherPerson } from "./gift-prior-round-rules";
import { isDropoutCandidateDonor } from "./gift-prior-round-rules";
import { isFarmlandRoundOn } from "./gift-prior-round-rules";
import { isReducedFarmlandRow } from "./gift-prior-round-rules";
import { isWithinSec47Window } from "./gift-prior-round-rules";
import { priorAggregatedValue } from "./gift-prior-round-rules";
import { roundAggregatedEarlier } from "./gift-prior-round-rules";
import type { DropoutNeedsDirectInput } from "./types/gift-prior-aggregation.types";
import type { GiftDonorRelation, PriorGift } from "./types/inheritance-gift.types";

/**
 * R-6 재차증여 체인 탈락 회차 전부 — 금번 합산기간 밖 + 직전회차(`mostRecentGiftDate`) 합산기간 안 + 직전회차보다 이전 +
 * 동일 그룹(특례 행·금번 전 사망한 타인 제외). 증여일 내림차순(첫 번째가 가장 최근).
 * 직전 회차가 일반 증여 회차면 조특법 §71 전액 감면 농지 회차(과세부분 ㉯ 0)는 §71⑥(2023~ ⑦) 합산 배제로 그 합산에 들지
 * 않았으므로 빼지 않는다(기준 = 직전 회차에 실제로 합산과세됐는가 — 법규과-1429). 직전 회차가 §71 농지 회차면 앞 농지가액
 * 전액이 합산됐으므로(법규재산-2314) 종전대로 둔다.
 * §58② 가산 과세표준(직전 회차 공제 역산)과 이력 조회 메타(`prior-gift-lookup.ts` droppedSubPriorDates — 직접 입력 안내)는
 * 전부를, ⑭는 가장 최근 1건(`findDroppedSubPrior`)과 그 회차가 합산하지 않은 더 이른 탈락 회차(`separateRounds.dropped`)를 쓴다.
 */
export function collectDroppedSubPriors(
  priorGifts: readonly PriorGift[],
  mostRecentGiftDate: string,
  giftDate: string,
  currentDonor: GiftDonorRelation,
): PriorGift[] {
  // 직전 회차가 §47② 1천만 미달로 앞선 증여를 합산하지 않았으면 그 ⑦에 탈락 몫이 없다
  if (!roundAggregatedEarlier(priorGifts, mostRecentGiftDate, giftDate, currentDonor)) return [];
  return droppedSubPriorCandidates(priorGifts, mostRecentGiftDate, giftDate, currentDonor);
}

/** 탈락 회차 후보(직전 회차 임계 판정 전) — `collectDroppedSubPriors` 본체 · 임계 근거 요구(`roundThresholdValueDate`) 판정 */
export function droppedSubPriorCandidates(
  priorGifts: readonly PriorGift[],
  mostRecentGiftDate: string,
  giftDate: string,
  currentDonor: GiftDonorRelation,
  /** true면 직전 회차 전에 사망해 그 회차 합산에서 빠진 행만 */
  diedBeforeRound = false,
): PriorGift[] {
  const current = parseISO(giftDate);
  const mostRecentDate = parseISO(mostRecentGiftDate);
  const skipFullyReducedFarmland = !isFarmlandRoundOn(priorGifts, mostRecentGiftDate, giftDate, currentDonor);
  return priorGifts
    .filter((g) => {
      if (!isDropoutCandidateDonor(g, giftDate, currentDonor)) return false;
      if ((g.donorDeceasedDate !== undefined && g.donorDeceasedDate < mostRecentGiftDate) !== diedBeforeRound) return false;
      if (skipFullyReducedFarmland && g.farmlandReductionApplied === true && g.farmlandTaxablePortion === 0) return false;
      return (
        !isWithinSec47Window(g.giftDate, current) && // 금번 합산기간 밖 (matched에서 탈락)
        isWithinSec47Window(g.giftDate, mostRecentDate) && // 직전 합산에 포함됐던 회차
        g.giftDate < mostRecentGiftDate // 직전회차보다 이전
      );
    })
    .sort((a, b) => b.giftDate.localeCompare(a.giftDate));
}

/**
 * R-6 재차증여 체인 탈락 회차 — `collectDroppedSubPriors` 가운데 가장 최근 1건. 직전회차 ⑦에서 이 회차 ⑦을 뺀다.
 * 근거: 대법원 97누13146(1998.11.13.) 「당해 증여의 가액에 가산된 각 증여시에 있어서의 합산과세 산출세액에서 각 그 직전
 * 증여시의 합산과세 산출세액 상당액을 공제한 나머지 금액을 합산하는 방식」 · 재산세과-421(2012.11.22., 현행 §58) 「합산과세
 * 산출세액(1․2차)에서 그 직전 증여(1차) 시의 산출세액을 차감한 금액」 (KoreanLaw MCP 원문 2026-12-22).
 * 남은 회차만으로 세액을 다시 계산하는 방식(재삼46014-1074가 따른 방식)은 97누13146이 배척했다.
 */
export function findDroppedSubPrior(
  priorGifts: readonly PriorGift[],
  mostRecentGiftDate: string,
  giftDate: string,
  currentDonor: GiftDonorRelation,
): PriorGift | undefined {
  return collectDroppedSubPriors(priorGifts, mostRecentGiftDate, giftDate, currentDonor)[0];
}


/**
 * drop-out 뺄셈(직전 ⑦ − 탈락 ⑦)의 전제 — 탈락 회차 ⑦이 직전 회차 ⑦ 안에 그대로 들어 있음 — 가 깨졌는가.
 *   farmland_partial: 직전 회차가 일반 증여 회차인데 탈락 회차(같은 날 행 포함 — 행 순서 무관)에 §71 감면 농지(㉯ < 가액)가
 *     있다 — 직전 회차 ⑦에는 ㉯만, 탈락 회차 ⑦은 농지 전액 기준. 정할 해석이 없어 ⑧·⑫가 막는다.
 * 탈락 회차가 직전 회차 합산기간 밖 더 이른 증여까지 합산한 경우는 `droppedRoundChainKind`(재산세과-602 계산)가 먼저 본다.
 */
export function dropoutPremiseBroken(
  priorGifts: readonly PriorGift[],
  dropped: PriorGift,
  mostRecentGiftDate: string,
  giftDate: string,
  currentDonor: GiftDonorRelation,
): DropoutNeedsDirectInput | undefined {
  if (isFarmlandRoundOn(priorGifts, mostRecentGiftDate, giftDate, currentDonor)) return undefined;
  const droppedRound = priorGifts.filter(
    (g) => g.giftDate === dropped.giftDate && isDropoutCandidateDonor(g, giftDate, currentDonor),
  );
  return droppedRound.some(isReducedFarmlandRow) ? "farmland_partial" : undefined;
}

/**
 * 탈락 회차(그 증여일) 합산에 들었을 입력 행 — 그 회차 합산기간 안·그 날 이전의 후보 증여자 행. 그 회차 전에 사망한 증여자 행(재산-58 —
 * 그 회차 합산에서 이미 빠짐)과, 그 회차가 일반 증여 회차면 §71 전액 감면 농지(㉯ 0 — §71⑥ 합산 배제, `collectDroppedSubPriors`와 같은
 * 규칙)는 뺀다.
 */
export function droppedRoundAggregatedRows(
  priorGifts: readonly PriorGift[],
  dropped: PriorGift,
  giftDate: string,
  currentDonor: GiftDonorRelation,
): PriorGift[] {
  const droppedDate = parseISO(dropped.giftDate);
  const skipFullyReducedFarmland = !isFarmlandRoundOn(priorGifts, dropped.giftDate, giftDate, currentDonor);
  return priorGifts.filter(
    (g) =>
      isDropoutCandidateDonor(g, giftDate, currentDonor) &&
      !(g.donorDeceasedDate !== undefined && g.donorDeceasedDate < dropped.giftDate) &&
      !(skipFullyReducedFarmland && g.farmlandReductionApplied === true && g.farmlandTaxablePortion === 0) &&
      g.giftDate <= dropped.giftDate &&
      isWithinSec47Window(g.giftDate, droppedDate),
  );
}

/**
 * 탈락 회차 과세가액 중 입력된 몫 — `droppedRoundAggregatedRows` 가액 합. 그 회차 증여일 행은 가액 그대로, 더 이른 행은 그 회차가
 * 일반 증여 회차면 §71 과세부분 ㉯(`priorAggregatedValue` — §71⑥ 합산 배제), 농지 회차면 전액(법규재산-2314)으로 더한다.
 */
export function droppedRoundAggregatedSum(
  priorGifts: readonly PriorGift[],
  dropped: PriorGift,
  giftDate: string,
  currentDonor: GiftDonorRelation,
): number {
  const farmlandRound = isFarmlandRoundOn(priorGifts, dropped.giftDate, giftDate, currentDonor);
  return droppedRoundAggregatedRows(priorGifts, dropped, giftDate, currentDonor).reduce(
    (s, g) => s + (g.giftDate < dropped.giftDate && !farmlandRound ? priorAggregatedValue(g) : g.giftAmount),
    0,
  );
}

/**
 * 뺄셈(직전 ⑦ − 탈락 ⑦)이 맞는지 탈락 회차 합산 내용으로 본다.
 *   "nested" — 겹쳐 쌓이지 않는 합산: 탈락 회차 합산에 직전 회차 합산기간 밖 더 이른 행이 들어 있다(예: 법규과-2208 5차 — 2011 회차
 *     ⑦에 2003분, 2018 회차 합산기간 밖) → 뺄셈이 그 몫만큼 과대 → 재산세과-602 계산.
 *   "missing_rows" — 탈락 회차 ⑤가 그 회차 합산 행 가액 합(`droppedRoundAggregatedSum`)보다 크다: ⑤에 든 더 이른 증여가 입력되지 않아 그 증여가 직전 회차
 *     합산기간 안(뺄셈 그대로)인지 밖(nested)인지 가릴 수 없다 → ⑧·⑫가 그 행 입력을 요구한다(추정 금지).
 *     한계(확인 필요): 빠진 증여가 탈락 회차 증여재산공제 이하이면 ⑤가 합보다 커지지 않아 감지하지 못한다.
 */
export function droppedRoundChainKind(
  priorGifts: readonly PriorGift[],
  dropped: PriorGift,
  mostRecentGiftDate: string,
  giftDate: string,
  currentDonor: GiftDonorRelation,
): "nested" | "missing_rows" | undefined {
  const rows = droppedRoundAggregatedRows(priorGifts, dropped, giftDate, currentDonor);
  const mostRecentDate = parseISO(mostRecentGiftDate);
  // 탈락 회차가 §47② 1천만 미달로 더 이른 증여를 합산하지 않았으면 그 ⑦은 겹쳐 쌓이지 않는다(가액 합 비교는 그대로 — §53 후단 상쇄)
  if (
    roundAggregatedEarlier(priorGifts, dropped.giftDate, giftDate, currentDonor) &&
    rows.some((g) => g.giftDate < dropped.giftDate && !isWithinSec47Window(g.giftDate, mostRecentDate))
  )
    return "nested";
  return (dropped.giftTaxBase ?? 0) > droppedRoundAggregatedSum(priorGifts, dropped, giftDate, currentDonor) ? "missing_rows" : undefined;
}


/**
 * 증여자 사망 합산제외 회차 가운데 그 회차(roundGiftDate) 합산에 함께 들었던 것 — 서일46014-11750 곱셈 안분 대상.
 * 금번 증여일 전에 사망했고, 그 회차 증여일 당시에는 살아 있었으며(그 전 사망이면 그 회차 ⑦에 없음), 그 회차 합산기간 안·그보다 이전.
 */
export function collectDeceasedDroppedPriors(
  priorGifts: readonly PriorGift[],
  roundGiftDate: string,
  giftDate: string,
  currentDonor: GiftDonorRelation,
): PriorGift[] {
  // 그 회차가 §47② 1천만 미달로 앞선 증여를 합산하지 않았으면 그 ⑦에 사망자 몫이 없다(안분 근거 없음)
  if (!roundAggregatedEarlier(priorGifts, roundGiftDate, giftDate, currentDonor)) return [];
  return deceasedDroppedCandidates(priorGifts, roundGiftDate, giftDate, currentDonor);
}

/** 사망 안분 후보(그 회차 임계 판정 전) — `collectDeceasedDroppedPriors` 본체 */
export function deceasedDroppedCandidates(
  priorGifts: readonly PriorGift[],
  roundGiftDate: string,
  giftDate: string,
  currentDonor: GiftDonorRelation,
): PriorGift[] {
  const current = parseISO(giftDate);
  const round = parseISO(roundGiftDate);
  // 그 회차가 일반 증여 회차면 전액 감면 농지(㉯ 0)는 그 ⑦에 합산되지 않았다 — 탈락 회차 후보와 같은 규칙
  const skipFullyReducedFarmland = !isFarmlandRoundOn(priorGifts, roundGiftDate, giftDate, currentDonor);
  return priorGifts.filter((g) => {
    if (g.specialTreatmentType !== undefined) return false;
    if (skipFullyReducedFarmland && g.farmlandReductionApplied === true && g.farmlandTaxablePortion === 0) return false;
    // 부부가 아닌 사망자는 그 회차(이번 증여자의 증여)에 합산됐을 수 없다
    if (!isAggregationDonor(g, currentDonor) || isDeceasedOtherPerson(g, giftDate)) return false;
    if (!g.donorDeceasedDate) return false;
    if (!isBefore(parseISO(g.donorDeceasedDate), current)) return false; // 금번 전 사망
    // 그 회차 증여일 당시 생존해야 그 회차 ⑦(부·모 합산)에 포함됨 — 그 전 사망이면 이미 제외돼
    // 곱셈안분 분모(gross)에 넣으면 ⑧ 과소 산정(서일46014-11750 '직전회차=합산' 전제 불성립).
    if (isBefore(parseISO(g.donorDeceasedDate), round)) return false;
    return (
      isWithinSec47Window(g.giftDate, round) && // 그 회차 합산에 포함됐던 회차
      g.giftDate < roundGiftDate // 그 회차보다 이전
    );
  });
}
