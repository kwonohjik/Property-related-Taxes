/**
 * 상속인별 배부 — 배부 합이 결정세액과 어긋나는 구성의 마무리 조정. 결정세액은 바꾸지 않는다(배부표만).
 *
 * 1. allocateUnratedTaxByReceived — 상증령 §3①의 비율(1호 나목·2호 분모)이 0 이하라 ⑪로 나눌 수 없는 산출세액을
 *    납부의무자에게 받은 순재산(다목) 비율로 배부한다(사용자 결정 2027-01-01). 명문 규정·직접 해석례를 찾지 못했다(확인 필요).
 * 2. balanceNegativeTax — ⑬ 합계가 음수가 되는 구성(간접배부 음수 등)에서 ⑬ 합계를 0으로 맞춘다.
 *
 * Pure Engine.
 */

import type { HeirTaxBreakdown } from "./types/inheritance-gift.types";
import type { UnratedTaxEcho } from "./types/inheritance-allocation-result.types";
import { bigIntRoundDiv } from "./inheritance-allocation-corporate";
import { proRata } from "./inheritance-allocation-other-credits";

export interface UnratedTaxInput {
  perHeir: Record<string, HeirTaxBreakdown>;
  /** §3의2① 납부의무자 id */
  payerIds: string[];
  distributableTax: number;
  /** 배부되지 않은 산출세액에서 §29·§30 등이 이미 뺀 몫(allocateOtherCredits held) — 그만큼은 나누지 않는다 */
  heldByCredits: number;
  computedTaxShareDenominator: number;
  indirectNumerator: number;
  indirectDenominator: number;
  /** 다목(0 하한) */
  netShareOf: (id: string) => number;
  isFiledOnTime: boolean;
  filingRatePct: number;
}

export function allocateUnratedTaxByReceived(i: UnratedTaxInput): UnratedTaxEcho | null {
  const noDenominator = i.computedTaxShareDenominator <= 0;
  if (!noDenominator && !(i.indirectDenominator <= 0 && i.indirectNumerator > 0)) return null;
  const total = i.distributableTax - Object.values(i.perHeir).reduce((s, h) => s + h.computedTaxShare, 0) - i.heldByCredits;
  if (total <= 0) return null;
  const payers = i.payerIds.filter((id) => i.perHeir[id]);
  let weight = new Map(payers.map((id) => [id, i.netShareOf(id)]));
  const byTaxableValue = payers.every((id) => (weight.get(id) ?? 0) <= 0);
  if (byTaxableValue) weight = new Map(payers.map((id) => [id, Math.max(0, i.perHeir[id].taxableValueShare)]));
  const ids = payers.filter((id) => (weight.get(id) ?? 0) > 0);
  if (ids.length === 0) return null;

  const share = proRata(total, ids, weight);
  for (const id of ids) {
    const h = i.perHeir[id];
    const add = share.get(id) ?? 0;
    h.unratedTaxShare = add;
    h.unratedTaxWeight = weight.get(id) ?? 0;
    h.computedTaxShare += add;
    h.preFilingCreditTax += add;
    h.filingCredit = i.isFiledOnTime ? bigIntRoundDiv(BigInt(h.preFilingCreditTax) * BigInt(i.filingRatePct), 100n) : 0;
    h.finalTax = h.preFilingCreditTax - h.filingCredit;
  }
  return {
    total,
    cause: noDenominator ? "nonPayerGiftBase" : "nonPositiveIndirectBase",
    byTaxableValue,
    ...(i.heldByCredits > 0 ? { heldByCredits: i.heldByCredits } : {}),
    weightTotal: ids.reduce((s, id) => s + (weight.get(id) ?? 0), 0),
  };
}

/**
 * ⑬ 합계 < 0 — 결정세액은 0원인데 배부표 ⑮ 합계가 음수가 된다.
 *   ① 일반 증여세액공제가 ⑪ + *4를 넘는 사람의 ⑫c를 넘는 범위에서 줄인다(§28② 「각자가 납부할 상속세액에서 공제」).
 *   ② 그래도 음수면(⑪ 자체가 음수) 음수인 ⑬을 0 쪽으로 올린다.
 * 사람별로가 아니라 합계가 음수일 때만 — 합계가 맞는 음수 ⑬ 행은 그대로 둔다(특례 문언 계산).
 */
export function balanceNegativeTax(perHeir: Record<string, HeirTaxBreakdown>, payerIds: string[]): void {
  const ids = payerIds.filter((id) => perHeir[id]);
  let short = -ids.reduce((s, id) => s + perHeir[id].preFilingCreditTax, 0);
  const raise = (h: HeirTaxBreakdown, amount: number) => {
    h.preFilingCreditTax += amount;
    h.finalTax += amount; // ⑭는 뒤의 allocateFilingCreditByLargestRemainder가 다시 낸다
    short -= amount;
  };
  for (const id of ids) {
    const h = perHeir[id];
    const over = h.priorGiftCredit - h.computedTaxShare - h.generationSkipSurcharge;
    const cut = Math.min(short, over, h.priorGiftCredit - (h.priorGiftSpecialCredit ?? 0));
    if (cut <= 0) continue;
    h.priorGiftCredit -= cut;
    h.priorGiftCreditTrimmed = cut;
    raise(h, cut);
  }
  for (const id of ids) {
    const h = perHeir[id];
    const add = Math.min(short, -h.preFilingCreditTax);
    if (add <= 0) continue;
    h.negativeTaxRestored = add;
    raise(h, add);
  }
}
