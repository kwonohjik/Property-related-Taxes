/**
 * §97의2①3호 증여세 상당액의 한도 — 증여 건(매수 건)마다 (영 §163의2② 후단 · 결정 Q-23)
 *
 *   건별 한도   = max(0, Σ 그 건의 양도차익 − 증여자 자본적지출 − 나눈 공통 필요경비)
 *   건별 산입액 = min(건별 안분 증여세, 건별 한도)
 *
 * 종목 차익으로 다시 자르지 않는다 — 다른 매수 건의 차손이 이 건의 한도를 줄이게 된다.
 * 공통 필요경비를 양도가액 비율로 나누는 기준은 조문에 없다 → `apportionUnconfirmed`로 「확인 필요」를 알린다.
 * 예외: 의제취득일 전 매수 건의 ① 정산이 실비를 먼저 양도 주식수 비율로 가른다(기존 결정 A안) → `apportionBasis`.
 */

import type { CarryoverGiftTaxCap, MatchedSubLot } from "./types/stock-transfer.types";

const saleAmountOf = (m: MatchedSubLot) => m.saleAmount ?? m.saleShares * m.perShareSalePrice;

/** 행별 공통 필요경비 — 누적 금액을 내림해 앞까지의 합을 뺀다(합계 = 총액) */
function apportionBySale(matched: readonly MatchedSubLot[], commonExpenses: number): number[] {
  const common = BigInt(Math.floor(commonExpenses)); // 실비는 API가 소수도 받는다
  const totalSale = BigInt(matched.reduce((s, m) => s + saleAmountOf(m), 0));
  if (totalSale <= 0n) return matched.map(() => 0);
  let sale = 0n;
  let given = 0n;
  return matched.map((m) => {
    sale += BigInt(saleAmountOf(m));
    const upTo = (common * sale) / totalSale;
    const share = Number(upTo - given);
    given = upTo;
    return share;
  });
}

/**
 * @param matched        공통 필요경비를 나눌 행 — 이월과세가 아닌 행(매매 건 · 1년이 지난 매도)도 포함한다
 * @param commonExpenses 나눌 공통 필요경비 — 증여자 자본적지출·증여세 제외
 * @param actualSplitMax ① 정산이 실비를 갈랐을 때만 — 가르는 비율에 따라 `commonExpenses`가 될 수 있는 최댓값
 * @returns 증여세 상당액이 있는 증여 건만
 */
export function capLotGiftTax(args: {
  matched: readonly MatchedSubLot[];
  commonExpenses: number;
  /** 증여자 자본적지출이 필요경비에 들어갔는가 — 아니면 한도에서도 빼지 않는다 */
  donorCapexDeducted: boolean;
  /** 이동평균 — 취득가액이 평균단가다(표시용) */
  averageCost: boolean;
  actualSplitMax?: number;
}): CarryoverGiftTaxCap[] {
  const { matched, commonExpenses, donorCapexDeducted, averageCost, actualSplitMax } = args;
  if (!matched.some((m) => (m.carryoverExpense?.giftTax ?? 0) > 0)) return [];

  const shares = apportionBySale(matched, commonExpenses);
  const rowsByLot = new Map<number, number[]>();
  matched.forEach((m, i) => {
    if (!m.carryoverExpense || m.carryoverLotIndex === undefined) return;
    rowsByLot.set(m.carryoverLotIndex, [...(rowsByLot.get(m.carryoverLotIndex) ?? []), i]);
  });

  return [...rowsByLot].flatMap(([lotIndex, rows]): CarryoverGiftTaxCap[] => {
    const sum = (f: (m: MatchedSubLot, i: number) => number) => rows.reduce((s, i) => s + f(matched[i], i), 0);
    const apportioned = sum((m) => m.carryoverExpense!.giftTax);
    if (apportioned <= 0) return [];
    const saleAmount = sum(saleAmountOf);
    const gain = sum((m) => m.perLotGain);
    const donorCapex = donorCapexDeducted ? sum((m) => m.carryoverExpense!.donorCapex) : 0;
    const commonExpense = sum((_, i) => shares[i]);
    /** 공통 필요경비를 x만큼 나눴을 때의 한도 */
    const capAt = (x: number) => Math.max(0, gain - donorCapex - x);
    const cap = capAt(commonExpense);
    // 산입액은 나눈 몫이 커질수록 줄기만 한다 — 양 끝이 같으면 나누는 기준이 결과를 바꾸지 않는다
    const hasOtherRows = rows.length < matched.length;
    const unconfirmed =
      (hasOtherRows || actualSplitMax !== undefined) &&
      Math.min(apportioned, capAt(0)) !== Math.min(apportioned, capAt(actualSplitMax ?? commonExpenses));
    return [
      {
        lotIndex,
        saleAmount,
        acquisitionAmount: saleAmount - gain,
        ...(averageCost ? { averageCost: true as const } : {}),
        donorCapex,
        commonExpense,
        cap,
        apportioned,
        included: Math.min(apportioned, cap),
        ...(unconfirmed ? { apportionUnconfirmed: true as const } : {}),
        ...(unconfirmed && actualSplitMax !== undefined
          ? { apportionBasis: hasOtherRows ? ("shares_and_sale" as const) : ("shares" as const) }
          : {}),
      },
    ];
  });
}
