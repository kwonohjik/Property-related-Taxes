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
 * 같은 날 증여는 입력 순서가 아니라 가액 비율로 나눈다(상증령 §46①2호 — 감면 농지도 그 회차 과세가액에 든
 * 가액 전액으로 나누고 받는 금액만 ㉯까지다).
 */

import { priorAggregatedValue } from "../gift-prior-aggregation";
import type { PriorAggregationResult } from "../gift-prior-aggregation";
import { deriveDonorRelation } from "@/lib/calc/prior-gift-donee-derive";
import { farmlandBaseIsExcluded } from "../gift-prior-round-rules";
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
  const gifts = sameDayGifts(priorGifts, currentRelation);
  const caps = deductionCaps(priorGifts, gifts, giftDate, currentDonor);
  const { deductions } = sequentialRelationDeductionsWithRemaining(
    gifts.map(({ rows, donorRelation }, i) => ({
      giftDate: rows[0].giftDate,
      donorRelation,
      giftAmount: rows.reduce((s, p) => s + p.giftAmount, 0),
      deductionCap: caps[i],
    })),
    true,
  );
  const deducted = gifts.reduce((s, { rows }, i) => (rows.some((p) => matched.includes(p)) ? s + deductions[i] : s), 0);
  const undeducted = Math.max(0, totalAmount - deducted);

  const latest = matched[0];
  const floor = (latest.giftTaxBase ?? 0) + reappliedMarriageBirth;
  // 일반 증여 회차의 ⑤에는 앞 농지의 감면분이 들어 있지 않다(조특법 §71⑦) — 감면 농지인지는 가장 최근 회차만 본다. 전액 감면 농지(㉯ 0)를
  //   따로 넣은 행은 합산 목록에 없어 그 회차 행 전체로 판정한다(한 행·두 행이 같다)
  const taxBaseCoversOnlyMatched =
    !aggregation.priorRoundHadDropout &&
    !aggregation.priorRoundHadDeceasedExclusion &&
    (!roundRowsOn(priorGifts, latest.giftDate, giftDate, currentDonor).some((p) => p.farmlandReductionApplied) ||
      farmlandBaseIsExcluded(priorGifts, latest.giftDate, giftDate, currentDonor)) &&
    floor <= totalAmount;
  return taxBaseCoversOnlyMatched ? Math.max(undeducted, floor) : undeducted;
}

interface SameDayGift {
  rows: PriorGift[];
  donorRelation: DonorRelation;
}

/**
 * 같은 날 한 증여자에게 받은 행을 묶는다 — 공제는 그 회차 과세가액(감면 농지 전액 포함)에 비례해 나누므로(상증령 §46①2호), 농지와 현금을
 * 두 행으로 넣어도 한 행과 같아야 한다. 절사로 남은 원 단위가 입력 순서를 타지 않게 가액이 큰 묶음을 앞에 둔다.
 */
function sameDayGifts(priorGifts: readonly PriorGift[], currentRelation: DonorRelation): SameDayGift[] {
  const gifts = new Map<string, SameDayGift>();
  for (const p of priorGifts) {
    if (p.specialTreatmentType !== undefined || !p.donor || !p.giftDate) continue;
    const donorRelation = deriveDonorRelation(p.donor, currentRelation === "lineal_ascendant_minor" || p.doneeWasMinorAtGift === true);
    const key = [p.giftDate, p.donor, donorRelation, p.donorDeceasedDate, p.sameDonorAsCurrent].join("|");
    const gift = gifts.get(key) ?? { rows: [], donorRelation };
    gift.rows.push(p);
    gifts.set(key, gift);
  }
  const value = (g: SameDayGift) => g.rows.reduce((s, p) => s + p.giftAmount, 0);
  return [...gifts.entries()].sort(([ka, a], [kb, b]) => value(b) - value(a) || (ka < kb ? -1 : 1)).map(([, g]) => g);
}

/**
 * 묶음마다 받았을 수 있는 공제의 상한 — 합산 가액(감면 농지는 ㉯). 감면 농지 회차는 그 회차 공제(한도 − 그 회차 전에 이미 쓴 공제,
 * `farmlandRoundFacts`)도 넘지 못한다: 쓴 공제를 칸에 적거나 양도 부담부증여 요청에 값으로만 실리면 조부모 행이 없어 순차 공제가 모른다.
 * 상한만 준다 — 앞뒤 회차의 공제를 ⑤로 다시 맞추면 줄인 몫이 다른 회차로 넘어간다.
 */
function deductionCaps(
  priorGifts: readonly PriorGift[],
  gifts: readonly SameDayGift[],
  giftDate: string,
  currentDonor: GiftDonorRelation,
): number[] {
  const caps = gifts.map(({ rows }) => rows.reduce((s, p) => s + priorAggregatedValue(p), 0));
  for (const date of new Set(gifts.map(({ rows }) => rows[0].giftDate))) {
    const round = roundRowsOn(priorGifts, date, giftDate, currentDonor);
    if (!round.some(isReducedFarmlandRow)) continue;
    const { deduction, marriageBirth } = farmlandRoundFacts(priorGifts, date, giftDate, currentDonor);
    const own = gifts.flatMap(({ rows }, i) => (round.includes(rows[0]) ? [i] : []));
    const total = own.reduce((s, i) => s + caps[i], 0);
    const received = deduction === undefined ? total : Math.max(0, deduction - Math.min(marriageBirth, 100_000_000));
    if (received >= total) continue;
    // 부·모가 같은 날 준 회차 — 그 회차 공제를 가액 비율로 나누고, ㉯가 작아 다 못 받는 몫은 다른 쪽이 받는다
    const gross = own.map((i) => gifts[i].rows.reduce((s, p) => s + p.giftAmount, 0));
    const grossSum = gross.reduce((s, v) => s + v, 0);
    const shares = own.map((i, k) => Math.min(caps[i], safeMultiplyThenDivide(received, gross[k], grossSum)));
    let rest = received - shares.reduce((s, v) => s + v, 0);
    own.forEach((i, k) => {
      const extra = Math.min(rest, caps[i] - shares[k]);
      rest -= extra;
      caps[i] = shares[k] + extra;
    });
  }
  return caps;
}
