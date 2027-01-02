/**
 * 매수 건이 있는 종목의 **세율군별 소득금액**과 **매도 건 단위 기본공제** — 단건·다종목 공용 leaf
 *
 * - 단기(§104①11호 가목 1))·장기(가목 2)) 몫: 통산·공제가 같은 분해를 쓴다.
 * - 법 §103② 「먼저 양도한 자산의 양도소득금액에서부터 순서대로 공제」 — 양도한 자산은 입력 종목 묶음이 아니라
 *   매도 건이다. 같은 날은 30% 단기분부터(재일46014-1685 준용 — 신고 세액이 가장 낮은 순서).
 */

import type { MatchedSubLot } from "./types/stock-transfer.types";

export type HoldingGroup = "short" | "long";

export interface SaleUnit {
  /** 매도일(epoch ms) */
  date: number;
  holding: HoldingGroup;
  /** 이 매도일·세율군의 양도소득금액 */
  income: number;
}

/** 행 순차익 — 그 매수 건에 바로 딸린 필요경비(이월과세 증여자 자본적지출 · 증여세 상당액)와 나눈 공통 필요경비를 뺀 차익 */
export const netLotGain = (m: MatchedSubLot): number =>
  m.perLotGain - (m.carryoverExpense?.deducted ?? 0) - (m.commonExpense ?? 0);

/** 매도일별 기본공제 몫을 잡는 행 순차익 — 세율군별 소득에는 쓰지 않는다 (결정 Q-26·Q-27) */
export const saleDateGain = (m: MatchedSubLot): number =>
  netLotGain(m) - (m.saleDateExpense?.common ?? 0) - (m.saleDateExpense?.clause1 ?? 0);

/** floor(a × b ÷ c) — 음수에서도 아래로. c ≠ 0 */
function floorMulDiv(a: number, b: number, c: number): number {
  const n = BigInt(a) * BigInt(b);
  const d = BigInt(c);
  const q = n / d;
  return Number(n % d !== 0n && n < 0n !== d < 0n ? q - 1n : q);
}

/**
 * 종목 소득금액(필요경비 차감 후)을 단기·장기로 나눈다.
 * 두 군 차익의 부호가 같으면 차익 비율, 갈리면 손실 군은 총차손 그대로 두고 이익 군이 필요경비를 진다.
 * 세율이 갈리는 혼합 종목은 공통 필요경비를 행에서 이미 뺐으므로(`commonExpense` · 결정 Q-25) 두 군의 합이 `income`과 같다.
 */
export function splitIncomeByHolding(
  income: number,
  shortGain: number,
  totalGain: number,
): Record<HoldingGroup, number> {
  const longGain = totalGain - shortGain;
  if (shortGain > 0 && longGain < 0) return { short: income - longGain, long: longGain };
  if (shortGain < 0 && longGain > 0) return { short: shortGain, long: income - shortGain };
  const short = totalGain === 0 ? 0 : floorMulDiv(income, shortGain, totalGain);
  return { short, long: income - short };
}

/**
 * 세율군별 소득금액을 매도일에 나눈다 — 그 군에서 차익이 난 매도일의 순차익(`saleDateGain`) 비율(잔액은 마지막 날).
 * `holdingOf`가 한 군만 주면(세율이 보유기간으로 갈리지 않는 종목) 매도일별 합계가 된다.
 */
export function saleUnitsOf(
  matched: readonly MatchedSubLot[],
  incomeByHolding: Record<HoldingGroup, number>,
  holdingOf: (sub: MatchedSubLot) => HoldingGroup = (sub) => (sub.isShortTerm ? "short" : "long"),
): SaleUnit[] {
  const units: SaleUnit[] = [];
  for (const holding of ["short", "long"] as const) {
    const income = incomeByHolding[holding];
    if (income <= 0) continue;
    const gainByDate = new Map<number, number>();
    for (const sub of matched) {
      if (holdingOf(sub) !== holding) continue;
      const date = sub.saleDate.getTime();
      gainByDate.set(date, (gainByDate.get(date) ?? 0) + saleDateGain(sub));
    }
    const gains = [...gainByDate].filter(([, g]) => g > 0).sort((a, b) => a[0] - b[0]);
    // 차익이 난 날이 없는데 소득이 있으면(매칭 밖 가산) 마지막 매도일에 둔다
    if (gains.length === 0) {
      units.push({ date: Math.max(...matched.map((m) => m.saleDate.getTime())), holding, income });
      continue;
    }
    const total = gains.reduce((s, [, g]) => s + g, 0);
    let rest = income;
    gains.forEach(([date, gain], i) => {
      const share = i === gains.length - 1 ? rest : floorMulDiv(income, gain, total);
      rest -= share;
      units.push({ date, holding, income: share });
    });
  }
  return units;
}

/** 매도 건 순서(같은 날은 단기 먼저)로 공제를 나눠 준 뒤, 단기분이 받은 금액 */
export function shortDeductionBySaleOrder(units: readonly SaleUnit[], deduction: number): number {
  const ordered = [...units].sort(
    (a, b) => a.date - b.date || Number(a.holding === "long") - Number(b.holding === "long"),
  );
  let left = deduction;
  let short = 0;
  for (const u of ordered) {
    const take = Math.min(left, u.income);
    left -= take;
    if (u.holding === "short") short += take;
  }
  return short;
}
