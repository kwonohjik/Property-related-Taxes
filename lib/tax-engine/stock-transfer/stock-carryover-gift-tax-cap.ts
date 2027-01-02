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

/**
 * 산입액을 행의 안분 증여세 비율로 나누되 행마다 여유(`rooms`)까지만 — 넘친 금액은 여유가 남은 행에 다시 같은 비율로.
 * 누적 금액을 내림하므로 몫의 합이 산입액과 같다(여유의 합 ≥ 산입액).
 */
function spreadWithin(included: number, giftTaxes: readonly number[], rooms: readonly number[]): number[] {
  const out = giftTaxes.map(() => 0);
  let left = included;
  let open = out.map((_, i) => i).filter((i) => rooms[i] > 0);
  while (left > 0 && open.length > 0) {
    // 여유가 남은 행의 안분 증여세가 모두 0원(1원 미만 절사)이면 똑같이 나눈다
    const even = open.every((i) => giftTaxes[i] === 0);
    const weight = (i: number) => BigInt(even ? 1 : giftTaxes[i]);
    const total = open.reduce((s, i) => s + weight(i), 0n);
    const amount = BigInt(left);
    let sum = 0n;
    for (const i of open) {
      const before = (amount * sum) / total;
      sum += weight(i);
      const add = Math.min(Number((amount * sum) / total - before), rooms[i] - out[i]);
      out[i] += add;
      left -= add;
    }
    open = open.filter((i) => out[i] < rooms[i]);
  }
  return out;
}

/**
 * 행마다 실제로 뺀 금액(`deducted`)을 채운 새 행 — 세율군·매도일별 소득이 읽는다 (법 §97의2① 「해당 자산」 · 결정 Q-24)
 *
 * 건별 산입액은 그 건의 행에만 나누고, 증여세가 행에 차손을 만들지 않게 행의 남은 차익을 넘기지 않는다.
 * 남은 차익은 나눈 공통 필요경비(`commonExpense`)까지 뺀 금액이다 — 건 한도가 같은 몫을 뺀 금액이다.
 */
export function withLotDeducted(
  matched: readonly MatchedSubLot[],
  caps: readonly CarryoverGiftTaxCap[],
  donorCapexDeducted: boolean,
): MatchedSubLot[] {
  const capexOf = (m: MatchedSubLot) => (donorCapexDeducted ? m.carryoverExpense!.donorCapex : 0);
  const included = new Map<MatchedSubLot, number>();
  for (const cap of caps) {
    const rows = matched.filter((m) => m.carryoverExpense && m.carryoverLotIndex === cap.lotIndex);
    const rooms = rows.map((m) => Math.max(0, m.perLotGain - capexOf(m) - (m.commonExpense ?? 0)));
    const shares = spreadWithin(cap.included, rows.map((m) => m.carryoverExpense!.giftTax), rooms);
    rows.forEach((m, i) => included.set(m, shares[i]));
  }
  return matched.map((m) =>
    m.carryoverExpense
      ? { ...m, carryoverExpense: { ...m.carryoverExpense, deducted: capexOf(m) + (included.get(m) ?? 0) } }
      : m,
  );
}

const saleAmountOf = (m: MatchedSubLot) => m.saleAmount ?? m.saleShares * m.perShareSalePrice;

/** 행별 공통 필요경비 — 누적 금액을 내림해 앞까지의 합을 뺀다(합계 = 총액) */
export function apportionBySale(matched: readonly MatchedSubLot[], commonExpenses: number): number[] {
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
