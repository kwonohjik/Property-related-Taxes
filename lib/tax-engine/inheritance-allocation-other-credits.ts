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
 *   - 안분 대상 합 = §29 + §30 실제 공제액(요약 경로 한도·§30③ 클램프 후) [+ 아래 특례 초과분].
 *   - 가중치 = 납세의무자의 과세표준상당액. 영리법인·비납세 수유자 몫은 이 비율에 들어가지 않고
 *     자연인 납세의무자가 비례로 흡수한다(Σ안분 = 공제 합 — 요약 §69 기준과 Σ⑬을 맞춘다).
 *   - ⑬ = ⑪ + 할증 − ⑫c − 안분액. ⑬이 음수가 되는 납세의무자는 0으로 두고, 다 못 뺀 금액은 나머지 납세의무자에게
 *     같은 비율로 다시 안분한다(재배부로 또 음수가 되면 반복).
 *   - 조특법 §30의5⑩ 특례 증여세액(⑫c 특례분)이 그 상속인의 ⑪ + 할증을 넘으면 넘는 부분도 같은 풀에 넣는다.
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
}

export interface OtherCreditAllocationResult {
  /** 처음 비율대로 안분한 몫을 넘어 다른 납세의무자에게 다시 안분한 금액 합 */
  redistributed: number;
  /** 납세의무자 ⑬을 모두 0으로 만들어도 남은 금액(배부 불가) */
  unallocated: number;
}

/** 비율(weight)대로 pool을 나누고 반올림 잔차는 최대 가중치가 흡수. */
function proRata(pool: number, ids: string[], weight: Map<string, number>): Map<string, number> {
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

/**
 * 납세의무자별 ⑬·⑭·⑮ 재계산. 안분할 공제도 특례 초과분도 없으면 null(perHeir 무변경).
 */
export function allocateOtherCredits(
  i: OtherCreditAllocationInput,
): OtherCreditAllocationResult | null {
  const payers = i.payerIds.filter((id) => i.perHeir[id]);
  if (payers.length === 0) return null;

  // 안분 전 ⑬(= ⑪ + 할증 − ⑫c). 음수는 특례 ⑫c가 그 상속인 세액을 넘은 경우뿐 — 넘는 부분을 풀에 넣는다.
  const cap = new Map<string, number>();
  let specialOverflow = 0;
  for (const id of payers) {
    const h = i.perHeir[id];
    const pre = h.computedTaxShare + h.generationSkipSurcharge - h.priorGiftCredit;
    if (pre < 0) {
      const cut = Math.min(-pre, h.priorGiftSpecialCredit ?? 0);
      specialOverflow += cut;
      h.priorGiftCredit -= cut;
      h.priorGiftSpecialCredit = (h.priorGiftSpecialCredit ?? 0) - cut;
    }
    cap.set(id, Math.max(0, pre));
  }
  const pool = i.totalCredit + specialOverflow;
  if (pool <= 0) return null;

  const weight = new Map(payers.map((id) => [id, i.perHeir[id].taxBaseShare]));
  const alloc = new Map(payers.map((id) => [id, 0]));
  let active = payers.filter((id) => (cap.get(id) ?? 0) > 0 && (weight.get(id) ?? 0) > 0);
  let remaining = pool;
  let first: Map<string, number> | undefined;
  while (remaining > 0 && active.length > 0) {
    const tentative = proRata(remaining, active, weight);
    first ??= tentative;
    const over = active.filter((id) => (tentative.get(id) ?? 0) > (cap.get(id) ?? 0));
    if (over.length === 0) {
      for (const id of active) alloc.set(id, tentative.get(id) ?? 0);
      remaining = 0;
      break;
    }
    for (const id of over) {
      alloc.set(id, cap.get(id) ?? 0); // ⑬ = 0 — 다 못 뺀 몫은 다음 회차에서 나머지에게
      remaining -= cap.get(id) ?? 0;
    }
    active = active.filter((id) => !over.includes(id));
  }

  let redistributed = 0;
  for (const id of payers) {
    const moved = (alloc.get(id) ?? 0) - (first?.get(id) ?? 0);
    if (moved > 0) redistributed += moved;
  }

  for (const id of payers) {
    const h = i.perHeir[id];
    const share = alloc.get(id) ?? 0;
    if (share > 0) h.otherCreditShare = share;
    h.preFilingCreditTax = (cap.get(id) ?? 0) - share;
    h.filingCredit = i.isFiledOnTime
      ? bigIntRoundDiv(BigInt(h.preFilingCreditTax) * BigInt(i.filingRatePct), 100n)
      : 0;
    h.finalTax = h.preFilingCreditTax - h.filingCredit;
  }
  return { redistributed, unallocated: remaining };
}
