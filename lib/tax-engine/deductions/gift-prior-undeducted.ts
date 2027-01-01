/**
 * 합산 사전증여 중 «그때 공제받지 못한 금액» (§53 후단 · 상증령 §46①1호).
 *
 * §53 추가 공제는 「해당 증여가액에서 공제받을 금액」이다 — 합산되는 사전증여의 미공제분은 이후 한도가 오르거나
 * 수증자가 성년이 되어도 다시 공제하지 않는다 (서면4팀-941 2008.4.15. · 상속증여세과-47 2015.1.27.).
 * 한도가 그대로면 이 값은 공제 결과를 바꾸지 않는다.
 *
 * 산출: 합산가액 − 사전증여를 증여일 한도로 날짜순 공제한 합. 수증자가 그때 미성년이었는지는 금번 미성년 여부와
 * 회차의 `doneeWasMinorAtGift`로만 안다. 그 밖의 경우(성년 전환 뒤)는 직전 합산 회차의 과세표준 ⑤가 드러낸다 —
 * ⑤(합산 후 누적)는 미공제분 이하이므로 더 크면 ⑤를 쓴다. ⑤에 합산 밖 회차가 섞일 수 있는 경우
 * (재차증여 체인 탈락 · 증여자 사망 제외 · 감면농지 ㉯ 치환 · ⑤ > 합산가액)에는 ⑤를 쓰지 않는다.
 *
 * 같은 날 증여는 입력 순서가 아니라 가액 비율로 나눈다(상증령 §46①2호). 감면 농지는 ㉯로 나눈다
 * — 농지와 현금을 한 행으로 넣든 두 행으로 나누든 같다.
 */

import { priorAggregatedValue } from "../gift-prior-aggregation";
import type { PriorAggregationResult } from "../gift-prior-aggregation";
import { deriveDonorRelation } from "@/lib/calc/prior-gift-donee-derive";
import { farmlandRoundFacts } from "../gift-prior-round-rules";
import { isReducedFarmlandRow } from "../gift-prior-round-rules";
import { roundRowsOn } from "../gift-prior-round-rules";
import { safeMultiplyThenDivide } from "../tax-utils";
import { sequentialRelationDeductionsWithRemaining } from "./gift-deductions";
import type { DonorRelation, GiftDonorRelation, PriorGift } from "../types/inheritance-gift.types";

export function priorUndeductedAmount(
  priorGifts: PriorGift[],
  aggregation: PriorAggregationResult,
  currentRelation: DonorRelation,
  giftDate: string,
  currentDonor: GiftDonorRelation,
  /**
   * 합산 회차에서 받은 §53의2 혼인·출산 공제(부표 3 ⑨ 재차감액 R). ⑤는 그 공제까지 뺀 값이라 ⑤만으로는
   * 「§53 미공제분」 하한이 R만큼 작아진다 — 하한 = ⑤ + R (2026-12-15: 당시 미성년 표지 없는 행에서 R 이중 공제 반례).
   */
  reappliedMarriageBirth = 0,
): number {
  const { matchedPriorGifts: matched, totalAmount } = aggregation;
  if (matched.length === 0) return 0;

  // 합산에서 빠진 회차(다른 증여자·사망 제외 등)도 그때의 §53 한도를 썼으므로 순차 공제에는 넣는다
  //   (절사로 남은 원 단위는 앞선 행이 받으므로 합산되는 행을 앞에 둔다 — 입력 순서·행 나누기와 무관)
  const rows = priorGifts
    .filter((p) => p.specialTreatmentType === undefined && p.donor && p.giftDate)
    .sort((a, b) => Number(matched.includes(b)) - Number(matched.includes(a)) || priorAggregatedValue(b) - priorAggregatedValue(a));
  const caps = deductionCaps(priorGifts, rows, giftDate, currentDonor);
  const { deductions } = sequentialRelationDeductionsWithRemaining(
    rows.map((p, i) => ({
      giftDate: p.giftDate,
      donorRelation: deriveDonorRelation(
        p.donor!,
        currentRelation === "lineal_ascendant_minor" || p.doneeWasMinorAtGift === true,
      ),
      giftAmount: priorAggregatedValue(p),
      deductionCap: caps[i],
    })),
    true,
  );
  const deducted = rows.reduce((s, p, i) => (matched.includes(p) ? s + deductions[i] : s), 0);
  const undeducted = Math.max(0, totalAmount - deducted);

  const latestTaxBase = matched[0].giftTaxBase ?? 0;
  const floor = latestTaxBase + reappliedMarriageBirth;
  // 일반 증여 회차의 ⑤에는 앞 농지의 감면분이 들어 있지 않다(조특법 §71⑦) — 감면 농지인지는 가장 최근 회차만 본다. 전액 감면 농지(㉯ 0)를
  //   따로 넣은 행은 합산 목록에 없어 그 회차 행 전체로 판정한다(한 행·두 행이 같다)
  const taxBaseCoversOnlyMatched =
    !aggregation.priorRoundHadDropout &&
    !aggregation.priorRoundHadDeceasedExclusion &&
    !roundRowsOn(priorGifts, matched[0].giftDate, giftDate, currentDonor).some((p) => p.farmlandReductionApplied) &&
    floor <= totalAmount;
  return taxBaseCoversOnlyMatched ? Math.max(undeducted, floor) : undeducted;
}

/**
 * 행마다 받았을 수 있는 공제의 상한 — 합산 가액(감면 농지는 ㉯). 감면 농지 회차는 그 회차 공제(한도 − 그 회차 전에 이미 쓴 공제,
 * `farmlandRoundFacts`)도 넘지 못한다: 쓴 공제를 칸에 적거나 양도 부담부증여 요청에 값으로만 실리면 조부모 행이 없어 순차 공제가 모른다.
 * 상한만 준다 — 앞뒤 회차의 공제를 ⑤로 다시 맞추면 줄인 몫이 다른 회차로 넘어간다.
 */
function deductionCaps(
  priorGifts: readonly PriorGift[],
  rows: readonly PriorGift[],
  giftDate: string,
  currentDonor: GiftDonorRelation,
): number[] {
  const caps = rows.map(priorAggregatedValue);
  for (const date of new Set(rows.map((p) => p.giftDate))) {
    const round = roundRowsOn(priorGifts, date, giftDate, currentDonor);
    if (!round.some(isReducedFarmlandRow)) continue;
    const { deduction, marriageBirth } = farmlandRoundFacts(priorGifts, date, giftDate, currentDonor);
    const own = rows.flatMap((p, i) => (round.includes(p) ? [i] : []));
    const total = own.reduce((s, i) => s + caps[i], 0);
    const received = deduction === undefined ? total : Math.max(0, deduction - Math.min(marriageBirth, 100_000_000));
    if (received >= total) continue;
    const shares = own.map((i) => safeMultiplyThenDivide(received, caps[i], total));
    shares[0] += received - shares.reduce((s, v) => s + v, 0);
    own.forEach((i, k) => (caps[i] = shares[k]));
  }
  return caps;
}
