/**
 * 상속인별 배부 — §29 외국납부·§30 단기재상속 세액공제의 납세의무자별 안분 (⑬ 차감).
 * inheritance-allocation.ts에서 분리 (File Size Policy, 2026-12-08).
 *
 * 법령 구조: §28②만 「각자가 납부할 상속세액에서 공제」라고 상속인별 귀속을 명문으로 두고, §29·§30①·§69는
 * 「상속세산출세액에서 공제」(전체 단위)라서 상속인별로 어떻게 나누는지 정한 규정이 없다. §3의2①·상증령 §3①은
 * 상속인별 납부비율(과세표준 상당액 비율)만 정한다. 이 배부 방식을 직접 정한 해석례·심판례는 찾지 못했다(확인 필요).
 * → 사용자 결정(2026-12-08): ⑪ 배부와 같은 납부비율(과세표준상당액)로 납세의무자에게 안분한다.
 *
 * 규칙 (docs: __tests__/tax-engine/inheritance/heir-allocation-other-credits-29-30.anchor.test.ts):
 *   - 안분 대상 합 = §29 + §30 실제 공제액(요약 경로 한도·§30③ 클램프 후).
 *   - 가중치 = 납세의무자의 과세표준상당액. 영리법인·비납세 수유자 몫은 이 비율에 들어가지 않고
 *     자연인 납세의무자가 비례로 흡수한다(Σ안분 = 공제 합 — 요약 §69 기준과 Σ⑬을 맞춘다).
 *   - ⑬ = ⑪ + 할증 − ⑫c − (⑫c 초과분 재배부) − 안분액. 안분 몫이 ⑬을 넘는 납세의무자는 ⑬을 0으로 두고,
 *     다 못 뺀 금액은 나머지 납세의무자에게 같은 비율로 다시 안분한다(재배부로 또 넘으면 반복).
 *     처음부터 ⑬이 0 이하인 납세의무자도 처음 비율 계산에는 들어가므로 그 몫이 옮겨 가면 재배부로 센다.
 *   - 조특법 §30의5⑩ 특례 증여세액(⑫c 특례분)이 그 상속인의 ⑪ + 할증을 넘으면 넘는 부분(⑫c 초과분)은 §29·§30과
 *     별도 풀로 먼저 같은 비율로 다른 납세의무자에게 배부한다(echo priorGiftOverflowShare — §29·§30 안분과 섞지 않는다).
 *   - 안분 전부터 ⑬이 음수인 납세의무자(일반 §28 공제가 ⑪ + 할증을 넘는 경우 — 간접배부 음수 등)는 종전처럼 음수 ⑬을
 *     그대로 둔다(Σ⑬ 보존). 이 음수는 §29·§30 안분 대상이 아니다(해석 확인 필요).
 *   - 비율대로 나누고도 남은 §29·§30은 ⑬이 남은 납세의무자에게 남은 ⑬ 비율로 뺀다(세액공제 리뷰 N-19). 과세표준상당액이 0원이고
 *     세대생략 할증만 있는 수유자는 비율이 없어 안분에 들지 못하는데, 요약 경로는 할증까지 포함한 세액에서 공제하므로(§29 — 할증에서도
 *     빼는지는 확인 필요) 그대로 두면 Σ⑮가 결정세액보다 크다. ⑫c 초과분(특례 증여세) 풀은 종전대로 비율 안분만 한다.
 *   - 안분 몫 반올림은 round-half-up(bigIntRoundDiv), 반올림 잔차는 가중치 최대 납세의무자가 흡수한다.
 *
 * Pure Engine.
 */

import type { HeirTaxBreakdown } from "./types/inheritance-gift.types";
import { bigIntRoundDiv } from "./inheritance-allocation-corporate";

export interface OtherCreditAllocationInput {
  perHeir: Record<string, HeirTaxBreakdown>;
  /** §3의2① 납세의무자(영리법인·비납세 수유자 제외) id */
  payerIds: string[];
  /** §29 + §30 실제 공제액 합 */
  totalCredit: number;
  isFiledOnTime: boolean;
  /** §69 연도율(정수 퍼센트) */
  filingRatePct: number;
  /**
   * 요약 경로에서 공제하지 않은 특례 증여세(남은 상속세보다 많은 차액 — 조특법 §30의5 「환급하지 아니한다」).
   * ⑫c 초과분 풀에서 남은 금액 중 이 금액까지만 비환급으로 떼고, 나머지는 배부 불가(unallocated)로 둔다 —
   * 영리법인·비납세 수유자 몫이 커서 납세의무자 ⑬이 모자란 경우는 비환급이 아니다(요약 경로는 전액 공제).
   */
  specialNonRefundableCap?: number;
  /**
   * 어느 납세의무자의 ⑪에도 배부되지 않은 산출세액(배부 분모가 0 이하인 구성). 남은 §29·§30은 이 금액에서 공제된 몫이므로
   * 세대생략 할증에서 빼지 않는다.
   */
  undistributedTax?: number;
}

export interface OtherCreditAllocationResult {
  /** 처음 비율대로 안분한 몫을 넘어 다른 납세의무자에게 다시 안분한 §29·§30 금액 합 */
  redistributed: number;
  /** 비율대로 나누고 남아, 과세표준상당액이 0원인 납세의무자의 남은 ⑬(세대생략 할증)에서 뺀 §29·§30 금액 합 */
  zeroShareCredit: number;
  /** 납세의무자 ⑬을 모두 0으로 만들어도 남은 금액(§29·§30 + 비환급이 아닌 ⑫c 초과분, 배부 불가) */
  unallocated: number;
  /** ⑫c 초과분 풀에서 남은 금액 중 요약 경로의 비환급 특례 증여세(specialNonRefundableCap)까지 — 배부 대상이 아니다 */
  specialNonRefundable: number;
  /** 특례 ⑫c가 수증 상속인 세액을 넘어 다른 납세의무자에게 배부한 ⑫c 초과분 합 */
  overflow: number;
}

/** 비율(weight)대로 pool을 나누고 반올림 잔차는 최대 가중치가 흡수. */
export function proRata(pool: number, ids: string[], weight: Map<string, number>): Map<string, number> {
  const total = ids.reduce((s, id) => s + (weight.get(id) ?? 0), 0);
  const out = new Map<string, number>();
  let assigned = 0;
  for (const id of ids) {
    const v = bigIntRoundDiv(BigInt(pool) * BigInt(weight.get(id) ?? 0), BigInt(total));
    out.set(id, v);
    assigned += v;
  }
  const top = ids.reduce((a, c) => ((weight.get(c) ?? 0) > (weight.get(a) ?? 0) ? c : a));
  out.set(top, (out.get(top) ?? 0) + (pool - assigned));
  return out;
}

interface DistributeResult {
  alloc: Map<string, number>;
  /** 첫 회차 비율 안분(cap 무시) — 재배부 판정 기준 */
  first?: Map<string, number>;
  remaining: number;
}

/** pool을 weight>0인 ids에 비율대로 나누되 각자 capOf를 넘으면 cap까지만 채우고 나머지는 다시 안분(반복). */
export function distribute(
  pool: number,
  ids: string[],
  weight: Map<string, number>,
  capOf: (id: string) => number,
): DistributeResult {
  const alloc = new Map(ids.map((id) => [id, 0]));
  let active = ids.filter((id) => (weight.get(id) ?? 0) > 0);
  let remaining = pool;
  let first: Map<string, number> | undefined;
  while (remaining > 0 && active.length > 0) {
    const tentative = proRata(remaining, active, weight);
    first ??= tentative;
    const over = active.filter((id) => (tentative.get(id) ?? 0) > capOf(id));
    if (over.length === 0) {
      for (const id of active) alloc.set(id, tentative.get(id) ?? 0);
      remaining = 0;
      break;
    }
    for (const id of over) {
      alloc.set(id, capOf(id)); // ⑬ = 0 — 다 못 뺀 몫은 다음 회차에서 나머지에게
      remaining -= capOf(id);
    }
    active = active.filter((id) => !over.includes(id));
  }
  return { alloc, first, remaining };
}

/**
 * 납세의무자별 ⑬·⑭·⑮ 재계산. 안분할 공제도 ⑫c 초과분도 없으면 null(perHeir 무변경).
 */
export function allocateOtherCredits(
  i: OtherCreditAllocationInput,
): OtherCreditAllocationResult | null {
  const payers = i.payerIds.filter((id) => i.perHeir[id]);
  if (payers.length === 0) return null;

  // 안분 전 ⑬(= ⑪ + 할증 − ⑫c). 음수는 ⑫c가 그 상속인 세액을 넘은 경우 — 특례분은 넘는 부분을 별도 풀(⑫c 초과분)로 뺀다.
  // 일반 §28 공제 때문에 남는 음수는 종전대로 음수 ⑬으로 둔다.
  const rawCap = new Map<string, number>();
  let overflowPool = 0;
  for (const id of payers) {
    const h = i.perHeir[id];
    let pre = h.computedTaxShare + h.generationSkipSurcharge - h.priorGiftCredit;
    if (pre < 0 && (h.priorGiftSpecialCredit ?? 0) > 0) {
      const cut = Math.min(-pre, h.priorGiftSpecialCredit ?? 0);
      overflowPool += cut;
      h.priorGiftCredit -= cut;
      h.priorGiftSpecialCredit = (h.priorGiftSpecialCredit ?? 0) - cut;
      h.priorGiftSpecialCut = cut;
      pre += cut;
    }
    rawCap.set(id, pre);
  }
  if (i.totalCredit + overflowPool <= 0) return null;

  const weight = new Map(payers.map((id) => [id, i.perHeir[id].taxBaseShare]));
  const effCap = new Map(payers.map((id) => [id, Math.max(0, rawCap.get(id) ?? 0)]));

  // ① ⑫c 초과분 먼저(⑫c → §29 → §30 순서), ② §29·§30 — 남은 ⑬ 한도 안에서
  const overflowRes = distribute(overflowPool, payers, weight, (id) => effCap.get(id) ?? 0);
  const creditRes = distribute(
    i.totalCredit,
    payers,
    weight,
    (id) => (effCap.get(id) ?? 0) - (overflowRes.alloc.get(id) ?? 0),
  );

  // ③ 비율(과세표준상당액)이 0인 납세의무자에게 남은 ⑬ — 남은 공제를 남은 ⑬ 비율로 뺀다
  const leftCap = new Map(
    payers.map((id) => [id, (effCap.get(id) ?? 0) - (overflowRes.alloc.get(id) ?? 0) - (creditRes.alloc.get(id) ?? 0)]),
  );
  //   ⑪로 배부되지 않은 산출세액에서 공제된 몫(heldBack)은 넘기지 않는다
  const heldBack = Math.min(creditRes.remaining, Math.max(0, i.undistributedTax ?? 0));
  const zeroShareRes = distribute(creditRes.remaining - heldBack, payers, leftCap, (id) => leftCap.get(id) ?? 0);

  let redistributed = 0;
  for (const id of payers) {
    const moved = (creditRes.alloc.get(id) ?? 0) - (creditRes.first?.get(id) ?? 0);
    if (moved > 0) redistributed += moved;
  }

  for (const id of payers) {
    const h = i.perHeir[id];
    const overflowShare = overflowRes.alloc.get(id) ?? 0;
    const share = (creditRes.alloc.get(id) ?? 0) + (zeroShareRes.alloc.get(id) ?? 0);
    if (overflowShare > 0) h.priorGiftOverflowShare = overflowShare;
    if (share > 0) h.otherCreditShare = share;
    h.preFilingCreditTax = (rawCap.get(id) ?? 0) - overflowShare - share;
    h.filingCredit = i.isFiledOnTime
      ? bigIntRoundDiv(BigInt(h.preFilingCreditTax) * BigInt(i.filingRatePct), 100n)
      : 0;
    h.finalTax = h.preFilingCreditTax - h.filingCredit;
  }
  const specialNonRefundable = Math.min(overflowRes.remaining, Math.max(0, i.specialNonRefundableCap ?? 0));
  return {
    redistributed,
    zeroShareCredit: creditRes.remaining - heldBack - zeroShareRes.remaining,
    unallocated: heldBack + zeroShareRes.remaining + overflowRes.remaining - specialNonRefundable,
    specialNonRefundable,
    overflow: overflowPool - overflowRes.remaining,
  };
}
