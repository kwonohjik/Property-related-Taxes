/**
 * 가장 최근 사전증여 회차의 과세표준 ⑤에 조특법 §71 감면받은 농지분이 남아 있는지 — ⑧·⑫ 공용(`gift-required-inputs.ts`가 부른다).
 */
import { parseISO } from "@/lib/tax-engine/utc-date";
import { collectDroppedSubPriors } from "@/lib/tax-engine/gift-prior-aggregation";
import { droppedRoundAggregatedRows } from "@/lib/tax-engine/gift-prior-aggregation";
import type { PriorAggregationResult } from "@/lib/tax-engine/gift-prior-aggregation";
import { isDropoutCandidateDonor } from "@/lib/tax-engine/gift-prior-round-rules";
import { isReducedFarmlandRow } from "@/lib/tax-engine/gift-prior-round-rules";
import { isWithinSec47Window } from "@/lib/tax-engine/gift-prior-round-rules";
import { farmlandRoundDeduction } from "@/lib/tax-engine/gift-prior-round-rules";
import { priorAggregatedValue } from "@/lib/tax-engine/gift-prior-round-rules";
import { roundRowsOn } from "@/lib/tax-engine/gift-prior-round-rules";
import { GIFT } from "@/lib/tax-engine/legal-codes";
import type { GiftDonorRelation } from "@/lib/tax-engine/types/inheritance-gift.types";
import type { PriorGift } from "@/lib/tax-engine/types/inheritance-gift.types";

function mixedFarmlandRoundTaxBaseMessage(roundDate: string): string {
  return (
    `가장 최근 사전증여 회차(${roundDate})의 과세표준 ⑤가 그 회차에 합산된 사전증여 가액 합계(감면 농지는 과세부분)보다 큽니다. ` +
    "감면받은 농지분이 들어 있으면 감면분을 뺀 ⑤와 산출세액 ⑦을 입력하세요. 감면분을 이미 뺀 값이면 그 ⑤에 포함된 " +
    "더 이전 증여(합산기간이 지난 회차 포함)를 사전증여 행으로 모두 입력하세요. ⑤에 증여자가 대신 낸 증여세가 들어 있으면 " +
    "그 금액을 같은 증여일의 사전증여 행(⑤·⑦은 같은 값)으로 입력하세요(상증법 §36). 이력에서 불러온 행이면 별도 행을 넣지 말고 " +
    "그 행을 삭제한 뒤 다시 불러오세요" +
    "(감면·과세 혼합 회차의 §58 공제액에 대한 직접 해석은 찾지 못함 — 확인 필요)"
  );
}

/**
 * 가장 최근 합산 회차의 합산 행에 §71 감면받은 농지(㉯ < 가액)가 있고 그 회차 ⑤가 그 회차 합산 행(탈락 회차·그 뒤 사망한 증여자
 * 행 포함)의 가액 합(농지는 ㉯)보다 크면 ⑤에 감면분이 남아 있다 — 그대로 두면 §58 공제가 가산하지 않는 감면분 세액까지 뺀다.
 * 감면 농지 회차는 엔진이 감면분을 뺀다(`agg.farmlandRoundBasis`) — 여기 걸리는 것은 엔진이 빼지 못한 경우다(직접 입력 요구).
 * 감면 농지는 같은 날 행뿐 아니라 앞 날 행도 본다 — 그 회차가 감면세액 0인 농지 증여
 * (5년 한도 소진)면 그 회차 행에 농지 표시가 없는데 앞 농지가액 전액이 ⑤에 들어 있다.
 * 같은 날 감면 농지 회차의 아래 두 조합은 ⑤·⑦을 고쳐도 겹치는 산식을 정할 근거가 없어 막는다(확인 필요): 그 회차에 합산된
 * 증여자가 이번 증여일 전 사망(감면분 제외 × 서일46014-11750 비율) · 합산기간이 지난 앞 회차에도 감면 농지(그 ⑦까지 뺄셈).
 * 행은 원 목록에서 본다(전액 감면 행은 합산 목록에 없다). 이번 증여가 감면 농지면 호출처가 ㉯를 떼고 넘긴다.
 * 한계(확인 필요): 감면분이 그 회차 공제 이하이면 ⑤가 합을 넘지 않아 가려내지 못한다.
 * 직접 입력한 행에 대납액이 빠져 ⑤가 커진 회차도 걸린다(이력 불러오기 행에는 더해져 있다) — 문구가 §36 재차증여 행 입력을 안내한다.
 */
export function mixedFarmlandRoundTaxBaseIssue(
  agg: PriorAggregationResult,
  priorGifts: readonly PriorGift[],
  giftDate: string,
  donor: GiftDonorRelation,
): string | undefined {
  const latest = agg.matchedPriorGifts[0];
  if (!latest) return undefined;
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
    const overlap = agg.priorRoundHadDeceasedExclusion
      ? "증여자가 이번 증여일 전에 사망한 증여가 함께 합산돼 있어"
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
  const rows = droppedRoundAggregatedRows(priorGifts, latest, giftDate, donor);
  const roundSum = rows.reduce((s, g) => s + priorAggregatedValue(g), 0);
  if ((agg.farmlandRoundBasis?.giftTaxBase ?? latest.giftTaxBase ?? 0) > roundSum) return mixedFarmlandRoundTaxBaseMessage(latest.giftDate);
  // 혼인·출산 공제를 다시 빼는 감면 농지 회차 — ⑤·⑦이 감면분을 뺀 값인지 확인되지 않으면 감면분 세액까지 공제된다
  const marriageBirth = rows.reduce((s, g) => s + (g.roundMarriageBirthDeduction ?? 0), 0);
  if (!sameDayFarmland || agg.farmlandRoundBasis || !(marriageBirth > 0)) return undefined;
  const excluded = rows.reduce((s, g) => s + g.giftAmount, 0) - roundSum;
  const alreadyExcluded = rows.reduce((s, g) => s + g.giftAmount, 0) - (latest.giftTaxBase ?? 0) ===
    farmlandRoundDeduction(latest.giftDate, marriageBirth) + excluded;
  return excluded > 0 && !alreadyExcluded
    ? `가장 최근 사전증여 회차(${latest.giftDate})는 감면 농지와 혼인·출산 공제가 함께 있는데 과세표준 ⑤가 감면분을 뺀 값인지 ` +
        "확인되지 않아 공제할 산출세액을 정할 수 없습니다. 감면분을 뺀 ⑤와 산출세액 ⑦을 입력하세요. 맞게 입력해도 막히면 " +
        `계산을 지원하지 않는 조합입니다(확인 필요). (${GIFT.PRIOR_TAX_CREDIT} 납부세액공제)`
    : undefined;
}
