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
 */

import { priorAggregatedValue } from "../gift-prior-aggregation";
import type { PriorAggregationResult } from "../gift-prior-aggregation";
import { deriveDonorRelation } from "@/lib/calc/prior-gift-donee-derive";
import { sequentialRelationDeductions } from "./gift-deductions";
import type { DonorRelation, PriorGift } from "../types/inheritance-gift.types";

export function priorUndeductedAmount(
  priorGifts: PriorGift[],
  aggregation: PriorAggregationResult,
  currentRelation: DonorRelation,
): number {
  const { matchedPriorGifts: matched, totalAmount } = aggregation;
  if (matched.length === 0) return 0;

  // 합산에서 빠진 회차(다른 증여자·사망 제외 등)도 그때의 §53 한도를 썼으므로 순차 공제에는 넣는다
  const rows = priorGifts.filter((p) => p.specialTreatmentType === undefined && p.donor && p.giftDate);
  const deductions = sequentialRelationDeductions(
    rows.map((p) => ({
      giftDate: p.giftDate,
      donorRelation: deriveDonorRelation(
        p.donor!,
        currentRelation === "lineal_ascendant_minor" || p.doneeWasMinorAtGift === true,
      ),
      giftAmount: priorAggregatedValue(p),
    })),
  );
  const deducted = rows.reduce((s, p, i) => (matched.includes(p) ? s + deductions[i] : s), 0);
  const undeducted = Math.max(0, totalAmount - deducted);

  const latestTaxBase = matched[0].giftTaxBase ?? 0;
  const taxBaseCoversOnlyMatched =
    !aggregation.priorRoundHadDropout &&
    !aggregation.priorRoundHadDeceasedExclusion &&
    !matched.some((p) => p.farmlandReductionApplied) &&
    latestTaxBase <= totalAmount;
  return taxBaseCoversOnlyMatched ? Math.max(undeducted, latestTaxBase) : undeducted;
}
