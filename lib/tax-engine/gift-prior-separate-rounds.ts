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
 * 그 날 회차에 이번 증여일 전 사망한 증여자의 같은 날 증여가 있으면 그 ⑦·⑤에 사망자분이 들어 있다 — 생존 증여자분 가액 비율만
 * 반영한다(서일46014-11750의 비율을 적용. 따로 과세된 회차를 직접 다룬 회신은 찾지 못했다 — 확인 필요).
 *
 * 합산 여부는 입력 행 합(1천만원 이상)이나 그 회차 「그 회차 증여세 과세가액」으로 정한다(`roundAggregatedEarlier`). 정할 수 없으면
 * 종전대로 합산한 것으로 두고 ⑧·⑫가 과세가액을 요구한다(추정 금지).
 * 앞 회차에 §71 감면 농지(㉯ < 가액)가 있으면 이번에 가산하는 것은 과세부분 ㉯뿐이라, 그 회차 ⑤·⑦에서 감면분을 뺀 값을 쓴다
 * (`farmlandRoundCreditBasis` — 사용자 결정 2026-12-30 방식, 2027-01-01 적용. 그 과세부분의 세액을 정한 직접 회신은 없다 — 확인 필요).
 * 정할 수 없으면 ⑧·⑫가 감면분을 뺀 ⑤·⑦을 요구한다(`farmlandValueDates`). 그 세액이 0이면 아무것도 요구하지 않는다.
 * 한계(확인 필요):
 *   - 뒤 회차에 §71 감면 농지가 있으면 다루지 않는다(종전대로).
 *   - 앞 회차 ⑦이 0(과세최저한 — ⑤ 50만원 미만)이면 판정 근거를 요구하지 않는다. §58② 분자에서 그 ⑤만 빠질 수 있다.
 */
import { aggregatedRoundRows } from "./gift-prior-round-rules";
import { priorAggregatedValue } from "./gift-prior-round-rules";
import { roundAggregatedEarlier } from "./gift-prior-round-rules";
import { farmlandRoundCreditBasis } from "./gift-prior-round-rules";
import { farmlandRoundValue } from "./gift-prior-round-rules";
import { roundEnteredEarlierMeetsThreshold } from "./gift-prior-round-rules";
import { roundNetTaxesFor602 } from "./gift-prior-round-rules";
import { roundRowsOn } from "./gift-prior-round-rules";
import { isReducedFarmlandRow } from "./gift-prior-round-rules";
import { roundTax } from "./gift-prior-round-rules";
import { sameDateDeceasedPriors } from "./gift-prior-round-rules";
import { livingShareOf } from "./gift-prior-deceased-share";
import type { RoundNetTax } from "./gift-prior-round-rules";
import type { GiftDonorRelation, PriorGift } from "./types/inheritance-gift.types";

export interface SeparateRounds {
  /** 회차가 앞선 증여를 합산했는지 입력 행만으로 정할 수 없고 앞 회차에 세액이 있다 — 그 회차 「그 회차 증여세 과세가액」이 필요하다 */
  undecided: boolean;
  /** 따로 과세된 회차별 ⑦·납부세액공제(증여일 오름차순, ⑦ 0인 회차 제외). 납부세액공제가 비었으면 undefined */
  netTaxes: RoundNetTax[] | undefined;
  /** 「그 회차 납부세액공제」가 필요한 따로 과세된 회차 증여일(⑦ > 0) */
  creditDates: string[];
  /** 감면 농지 회차인데 과세부분의 세액을 구할 ⑤·⑦을 정할 수 없는 증여일 */
  farmlandValueDates?: string[];
  /** 감면분을 뺀 ⑤·⑦로 계산한 감면 농지 회차(⑦ > 0) */
  farmlandDates?: string[];
  /** 그중 같은 날 사망 증여자 행이 §71 감면 농지인 증여일 — 계산 미지원 */
  deceasedFarmlandDates?: string[];
  /** 따로 과세된 회차의 과세표준 합 — 회차마다 min(⑤, 그 회차 행 가액 합). ⑤에 이번에 가산하지 않는 더 이른 증여가 들어 있을 수 있다 */
  taxBase: number;
}

const NONE: SeparateRounds = { undecided: false, netTaxes: [], creditDates: [], taxBase: 0 };

export function sumNetTaxes(rounds: readonly RoundNetTax[] | undefined): number {
  return (rounds ?? []).reduce((s, r) => s + (r.share?.netTax ?? r.computedTax - r.priorTaxCredit), 0);
}

/**
 * 한 증여일의 감면 농지 회차에서 이번에 가산하는 과세부분의 ⑤·⑦. "ordinary" = 감면 농지 회차가 아니거나, 사망한 증여자의 행이 감면 농지라
 * 종전대로 둔다(세액이 있으면 `deceasedFarmlandDates`로 막는다). "unknown" = 입력한 ⑤가 감면분을 뺀 값인지 가릴 수 없다.
 * @param own 그 날 행 가운데 이번에 세액을 따질 행(전액 감면 행 ㉯ 0은 합산 목록에 없어 빠져 있다)
 */
function separateFarmlandValue(
  priorGifts: readonly PriorGift[],
  own: readonly PriorGift[],
  giftDate: string,
  currentDonor: GiftDonorRelation,
): "ordinary" | "unknown" | { giftTaxBase: number; computedTax: number; roundPriorTaxCredit?: number } {
  const date = own[0].giftDate;
  const rowsOnDate = roundRowsOn(priorGifts, date, giftDate, currentDonor);
  if (!rowsOnDate.some(isReducedFarmlandRow)) return "ordinary";
  const deceased = sameDateDeceasedPriors(priorGifts, date, giftDate, currentDonor);
  const deceasedFarmland = deceased.some(isReducedFarmlandRow);
  if (deceasedFarmland && !rowsOnDate.some((g) => isReducedFarmlandRow(g) && !deceased.includes(g))) return "ordinary";
  const { giftTaxBase = 0, computedTax = 0 } = own[0];
  const round = aggregatedRoundRows(priorGifts, date, giftDate, currentDonor);
  const sumOf = (valueOf: (g: PriorGift) => number) => round.reduce((s, g) => s + valueOf(g), 0);
  const taxableSum = sumOf(priorAggregatedValue);
  const excludedValue = sumOf((g) => g.giftAmount) - taxableSum;
  // 과세부분의 세액이 없다 — ⑤가 과세부분 합보다 커 감면분이 들어 있는데 감면분을 빼면 남지 않는다
  if (computedTax === 0 || (giftTaxBase > taxableSum && giftTaxBase <= excludedValue)) return { giftTaxBase: 0, computedTax: 0 };
  if (deceasedFarmland) return "ordinary";
  const state = farmlandRoundValue(priorGifts, date, giftDate, currentDonor)?.state;
  if (state === "includes_reduced") {
    const basis = farmlandRoundCreditBasis(priorGifts, date, giftDate, currentDonor)!;
    // 더 이른 감면 농지까지 합산한 회차는 「그 회차 납부세액공제」도 감면분이 든 값이라 자동으로 빼지 않는다
    return basis.computedTax > 0 && round.some((g) => g.giftDate < date && isReducedFarmlandRow(g))
      ? "unknown"
      : {
          giftTaxBase: basis.giftTaxBase,
          computedTax: basis.computedTax,
          // 감면분을 뺀 산출세액보다 그 회차 납부세액공제가 크면 그 회차분 세액은 0이다
          ...(own[0].roundPriorTaxCredit === undefined || own.some((g) => g.roundPriorTaxCredit !== own[0].roundPriorTaxCredit)
            ? {}
            : { roundPriorTaxCredit: Math.min(own[0].roundPriorTaxCredit, basis.computedTax) }),
        };
  }
  if (state === "needs_used_deduction" || giftTaxBase > taxableSum || computedTax !== roundTax(giftTaxBase)) return "unknown";
  return { giftTaxBase, computedTax };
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
  const deceasedOn = (date: string) => sameDateDeceasedPriors(priorGifts, date, giftDate, currentDonor);
  const farmlandValueDates: string[] = [];
  const farmlandDates: string[] = [];
  const candidates = rows.filter((g) => g.giftDate < latestDate);
  const earlier = [...new Set(candidates.map((g) => g.giftDate))].flatMap((date) => {
    const own = candidates.filter((g) => g.giftDate === date);
    const value = separateFarmlandValue(priorGifts, own, giftDate, currentDonor);
    if (value === "ordinary") return own;
    if (value === "unknown") farmlandValueDates.push(date);
    else if (value.computedTax > 0) farmlandDates.push(date);
    return value === "unknown" ? own : own.map((g) => ({ ...g, ...value }));
  });
  const taxed = earlier.some((g) => (g.computedTax ?? 0) > 0);
  if (!taxed && !earlier.some((g) => (g.giftTaxBase ?? 0) > 0)) return NONE;
  if (roundEnteredEarlierMeetsThreshold(priorGifts, latestDate, giftDate, currentDonor)) return NONE;
  if (roundRowsOn(priorGifts, latestDate, giftDate, currentDonor).some(isReducedFarmlandRow)) return NONE;
  if (roundAggregatedEarlier(priorGifts, latestDate, giftDate, currentDonor)) return { ...NONE, undecided: taxed };
  const farmland = {
    ...(farmlandValueDates.length > 0 ? { farmlandValueDates } : {}),
    ...(farmlandDates.length > 0 ? { farmlandDates } : {}),
  };

  const dates = [...new Set(earlier.map((g) => g.giftDate))].sort();
  const rowsOn = (date: string) => earlier.filter((g) => g.giftDate === date);
  // ⑦·⑤는 그 날 첫 행(엔진 직전 회차와 같은 규칙) — 같은 날 증여는 한 신고라 증여일마다 한 번만 더한다
  const creditDates = dates.filter((d) => (rowsOn(d)[0].computedTax ?? 0) > 0);
  const valueSum = (list: readonly PriorGift[]) => list.reduce((s, g) => s + priorAggregatedValue(g), 0);
  /** 그 날 회차에 사망자분이 없으면 undefined */
  const shareOn = (date: string, amount: number) => livingShareOf(rowsOn(date), deceasedOn(date), amount);
  const netTaxes = roundNetTaxesFor602(earlier.filter((g) => creditDates.includes(g.giftDate)))?.map((r) => {
    const share = shareOn(r.giftDate, r.computedTax - r.priorTaxCredit);
    return share ? { ...r, share } : r;
  });
  return {
    ...farmland,
    undecided: taxed,
    netTaxes,
    creditDates,
    // 사망자 행이 감면 농지면 나눌 금액을 정할 근거가 없다 — ⑧·⑫가 막는다. 만료 회차는 공제할 세액이 없어 나눌 것도 없다(§58① 단서)
    deceasedFarmlandDates: creditDates.filter(
      (d) => deceasedOn(d).some(isReducedFarmlandRow) && !rowsOn(d).every((g) => g.giftTaxTimeBarred === true),
    ),
    taxBase: dates.reduce((s, d) => {
      const base = rowsOn(d)[0].giftTaxBase ?? 0;
      return s + Math.min(shareOn(d, base)?.netTax ?? base, valueSum(rowsOn(d)));
    }, 0),
  };
}
