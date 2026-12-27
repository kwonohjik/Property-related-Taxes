/**
 * 증여세 §58 — 뒤 회차가 §47② 1천만원 미달로 합산하지 않은 앞 회차(「따로 과세된 회차」)의 세액·과세표준.
 *
 * 회차 ⑦은 그 회차가 합산한 앞 회차 세액까지 든 누적액이라, 보통은 가장 최근 회차 ⑦ 하나가 가산한 증여 전부의 세액이다. 그런데 그
 * 회차가 앞선 증여를 합산하지 않았으면(앞선 증여 합계 1천만원 미만) 그 ⑦에 앞 회차 세액이 없다. 이번 증여에서는 합계가 1천만원 이상이
 * 되어 그 앞 회차도 함께 가산하므로 세액도 함께 공제한다.
 *   - 상증법 §58① 「가산한 증여재산의 가액(둘 이상의 증여가 있을 때에는 그 가액을 합친 금액을 말한다)에 대하여 납부하였거나 납부할
 *     증여세액(증여 당시의 해당 증여재산에 대한 증여세산출세액을 말한다)」
 *   - 재산세과-602(2011.12.20.) 「각 가산되는 증여재산가액에 대한 산출세액 … 에서 같은 조 규정에 따른 납부세액공제를 한 후의 세액의
 *     합계액」 · 재산상속46014-1276(2000.10.24.) 1차분 산출세액 + 2차분(산출세액 − 1차 기납부세액)
 *   (KoreanLaw MCP 원문 2026-12-27. 1천만원 미만이라 합산되지 않은 회차를 직접 다룬 회신은 찾지 못했다 — 문언과 위 산식의 적용.)
 * 예: 타인 2018 990만(⑦ 99만) → 2020 3억(⑦ 5천만) → 2022 1억 = 공제 50,990,000(종전 50,000,000). 상속세 사전증여 자동 세액
 * (`autoComputePriorGiftTaxInList`)과 같은 값이다.
 *
 * 합산 여부는 입력 행 합(1천만원 이상)이나 그 회차 「그 회차 증여세 과세가액」으로 정한다(`roundAggregatedEarlier`). 정할 수 없으면
 * 종전대로 합산한 것으로 두고 ⑧·⑫가 과세가액을 요구한다(추정 금지).
 * 한계(확인 필요):
 *   - 뒤 회차나 앞 회차에 §71 감면 농지(㉯ < 가액)가 있으면 그 회차는 다루지 않는다 — 앞 회차 ⑦은 농지 전액 기준인데 이번에 가산하는
 *     것은 ㉯뿐이라 더할 세액을 정할 근거가 없다(종전대로).
 *   - 앞 회차 ⑦이 0(과세최저한 — ⑤ 50만원 미만)이면 판정 근거를 요구하지 않는다. §58② 분자에서 그 ⑤만 빠질 수 있다.
 */
import { priorAggregatedValue } from "./gift-prior-round-rules";
import { roundAggregatedEarlier } from "./gift-prior-round-rules";
import { roundEnteredEarlierMeetsThreshold } from "./gift-prior-round-rules";
import { roundNetTaxesFor602 } from "./gift-prior-round-rules";
import { roundRowsOn } from "./gift-prior-round-rules";
import { isReducedFarmlandRow } from "./gift-prior-round-rules";
import type { RoundNetTax } from "./gift-prior-round-rules";
import type { GiftDonorRelation, PriorGift } from "./types/inheritance-gift.types";

export interface SeparateRounds {
  /** 회차가 앞선 증여를 합산했는지 입력 행만으로 정할 수 없고 앞 회차에 세액이 있다 — 그 회차 「그 회차 증여세 과세가액」이 필요하다 */
  undecided: boolean;
  /** 따로 과세된 회차별 ⑦·납부세액공제(증여일 오름차순, ⑦ 0인 회차 제외). 납부세액공제가 비었으면 undefined */
  netTaxes: RoundNetTax[] | undefined;
  /** 「그 회차 납부세액공제」가 필요한 따로 과세된 회차 증여일(⑦ > 0) */
  creditDates: string[];
  /** 따로 과세된 회차의 과세표준 합 — 회차마다 min(⑤, 그 회차 행 가액 합). ⑤에 이번에 가산하지 않는 더 이른 증여가 들어 있을 수 있다 */
  taxBase: number;
}

const NONE: SeparateRounds = { undecided: false, netTaxes: [], creditDates: [], taxBase: 0 };

export function sumNetTaxes(rounds: readonly RoundNetTax[] | undefined): number {
  return (rounds ?? []).reduce((s, r) => s + r.computedTax - r.priorTaxCredit, 0);
}

/**
 * `latestDate` 회차가 합산하지 않은 앞 회차.
 * @param rows 세액을 따질 앞 증여(가산 회차 또는 탈락 회차) — `latestDate` 이후 행은 여기서 뺀다
 */
export function separateRoundsBefore(
  priorGifts: readonly PriorGift[],
  latestDate: string,
  rows: readonly PriorGift[],
  giftDate: string,
  currentDonor: GiftDonorRelation,
): SeparateRounds {
  const farmlandDates = new Set(rows.filter(isReducedFarmlandRow).map((g) => g.giftDate));
  const earlier = rows.filter((g) => g.giftDate < latestDate && !farmlandDates.has(g.giftDate));
  const taxed = earlier.some((g) => (g.computedTax ?? 0) > 0);
  if (!taxed && !earlier.some((g) => (g.giftTaxBase ?? 0) > 0)) return NONE;
  if (roundEnteredEarlierMeetsThreshold(priorGifts, latestDate, giftDate, currentDonor)) return NONE;
  if (roundRowsOn(priorGifts, latestDate, giftDate, currentDonor).some(isReducedFarmlandRow)) return NONE;
  if (roundAggregatedEarlier(priorGifts, latestDate, giftDate, currentDonor)) return { ...NONE, undecided: taxed };

  const dates = [...new Set(earlier.map((g) => g.giftDate))].sort();
  const rowsOn = (date: string) => earlier.filter((g) => g.giftDate === date);
  // ⑦·⑤는 그 날 첫 행(엔진 직전 회차와 같은 규칙) — 같은 날 증여는 한 신고라 증여일마다 한 번만 더한다
  const creditDates = dates.filter((d) => (rowsOn(d)[0].computedTax ?? 0) > 0);
  return {
    undecided: taxed,
    netTaxes: roundNetTaxesFor602(earlier.filter((g) => creditDates.includes(g.giftDate))),
    creditDates,
    taxBase: dates.reduce(
      (s, d) => s + Math.min(rowsOn(d)[0].giftTaxBase ?? 0, rowsOn(d).reduce((a, g) => a + priorAggregatedValue(g), 0)),
      0,
    ),
  };
}
