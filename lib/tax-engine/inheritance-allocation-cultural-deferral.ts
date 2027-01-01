/**
 * 상속인별 배부 — 상증법 §69①1호: §74 징수유예액의 상속인별 몫을 신고세액공제(⑭) 기준에서 뺀다.
 *
 * §69①: 「상속세산출세액(…)에서 다음 각 호의 금액을 공제한 금액의 100분의 3 … 1. 제74조에 따라 징수를 유예받은 금액」.
 * 요약 경로(calcInheritanceTaxCredits)는 징수유예 전액을 기준에서 빼므로, 배부표 Σ(⑬ − 몫)이 같은 기준이 되도록
 * 징수유예 전액을 납세의무자에게 나눈다(reconcileSummaryWithAllocation 가드 정합).
 *
 * 귀속 규칙 — 사용자 결정(2026-12-08). 징수유예를 상속인별로 어떻게 나누는지 정한 명문 규정·서식(별지9호 부표2에 세액
 *   칸 없음)·해석례는 찾지 못했다(확인 필요). §74②·③·④가 징수유예를 그 재산을 「상속받은 상속인 또는 수유자」와
 *   「징수유예를 받으려는 자」에 묶어 두므로:
 *   1. 징수유예 대상 자산을 받은 상속인에게 그 자산 협의분할(heirAllocations — 미입력이면 배부 엔진과 같은 법정상속분)
 *      비율로 귀속한다(round-half-up, 잔차는 가장 많이 받은 상속인). 세대생략 할증 중 문화유산 몫(서면4팀-1746)은
 *      그 할증을 부담한 상속인에게 직접 귀속하고, 위 비율 배부는 나머지 기본 몫에만 한다(사용자 결정 2026-12-09).
 *   2. 몫이 그 상속인의 ⑬(0 하한)을 넘거나 받은 자가 납세의무자가 아니면(영리법인 등) 넘는 부분은 다른 자연인 납세의무자에게
 *      납부비율(과세표준상당액)로 다시 배부한다 — §29·§30 안분과 같은 distribute 재사용, 넘으면 반복.
 *   3. ⑭ = round((⑬ − 몫) × 율), ⑮ = ⑬ − ⑭. ⑬ 자체와 ⑮의 정의는 바꾸지 않는다(결정세액에서 징수유예를 빼지 않는 설계 —
 *      Σ⑮ = 결정세액). 몫이 0인 상속인은 종전 ⑭를 그대로 둔다.
 *
 * Pure Engine.
 */

import type { HeirTaxBreakdown } from "./types/inheritance-gift.types";
import type { EstateItem } from "./types/inheritance-gift.types";
import type { LegalShareResult } from "./inheritance-legal-share";
import { bigIntRoundDiv } from "./inheritance-allocation-corporate";
import { resolveAllocationsByHeir } from "./inheritance-allocation-deductions";
import { distribute, proRata } from "./inheritance-allocation-other-credits";

export interface CulturalDeferralAllocationInput {
  perHeir: Record<string, HeirTaxBreakdown>;
  /** §3의2① 납세의무자(영리법인·비납세 수유자 제외) id */
  payerIds: string[];
  /** 징수유예 대상 자산(구 §12 2호 비과세로 빠진 자산 제외) */
  items: EstateItem[];
  valuatedAmountById: Map<string, number>;
  legalShares: LegalShareResult;
  /** 요약 경로 §74 징수유예액 (상증령 §76① 기본 몫 + 세대생략 할증 중 문화유산 몫) */
  deferredTax: number;
  /** 세대생략 할증 중 문화유산 몫 — 그 할증을 부담한 상속인에게 직접 귀속(사용자 결정 2026-12-09) */
  surchargeShares?: { heirId: string; share: number }[];
  /** 과세가액에서 뺀 출연 재산과 겹쳐 유예 대상에서 뺀 상속인별 금액 */
  deductedByHeir?: Map<string, number>;
  isFiledOnTime: boolean;
  /** §69 연도율(정수 퍼센트) */
  filingRatePct: number;
}

export interface CulturalDeferralAllocationResult {
  /** 납세의무자에게 귀속한 징수유예 몫 합 */
  total: number;
  /** 수령 상속인이 다 못 받아 다른 납세의무자에게 다시 배부한 금액 합 */
  redistributed: number;
  /** 납세의무자 ⑬을 모두 써도 남은 금액(배부 불가) */
  unallocated: number;
}

export function allocateCulturalDeferral(
  i: CulturalDeferralAllocationInput,
): CulturalDeferralAllocationResult | null {
  // 기한 내 신고가 아니면 ⑭가 0이라 나눌 이유가 없다 — 요약 경로도 이때는 §69 기준에서 빼지 않는다(정합)
  if (i.deferredTax <= 0 || !i.isFiledOnTime) return null;
  const payers = i.payerIds.filter((id) => i.perHeir[id]);
  if (payers.length === 0) return null;

  // 1. 수령 상속인 귀속 — 기본 몫은 자산 협의분할(미입력은 법정상속분) 비율, 할증 몫은 그 세대생략 상속인에게 직접
  const received = resolveAllocationsByHeir(
    i.items,
    (it) => i.valuatedAmountById.get(it.id) ?? 0,
    i.legalShares,
  );
  for (const [id, v] of i.deductedByHeir ?? []) received.set(id, (received.get(id) ?? 0) - v);
  const recipients = [...received.keys()].filter((id) => (received.get(id) ?? 0) > 0);
  const surchargeTotal = (i.surchargeShares ?? []).reduce((s, r) => s + r.share, 0);
  // 납세의무자 ⑬ 합(0 하한)보다 많이 나누지 않는다 — 특례 등으로 ⑬ 합이 0원이면 뺄 세액이 없다
  const taxSum = payers.reduce((s, id) => s + i.perHeir[id].preFilingCreditTax, 0);
  const baseTax = Math.max(0, Math.min(i.deferredTax, taxSum) - surchargeTotal);
  const primaryRaw = recipients.length > 0 ? proRata(baseTax, recipients, received) : new Map<string, number>();
  for (const r of i.surchargeShares ?? []) primaryRaw.set(r.heirId, (primaryRaw.get(r.heirId) ?? 0) + r.share);

  const capOf = (id: string) => Math.max(0, i.perHeir[id]?.preFilingCreditTax ?? 0);
  const share = new Map(payers.map((id) => [id, 0]));
  let overflow = recipients.length > 0 ? 0 : baseTax;
  for (const [id, v] of primaryRaw) {
    const take = payers.includes(id) ? Math.min(v, capOf(id)) : 0;
    share.set(id, take);
    overflow += v - take;
  }

  // 2. 넘는 부분 — 다른 납세의무자에게 납부비율로 (남은 ⑬ 한도 안에서). 할증 몫이 그 상속인 ⑬을 넘으면 넘는 부분도
  //    여기서 다른 납세의무자에게 간다 — 요약 공제(Σ⑭)와 맞추기 위한 종전 규칙 그대로(귀속 명문 규정 없음 — 확인 필요).
  const weight = new Map(payers.map((id) => [id, i.perHeir[id].taxBaseShare]));
  const re = distribute(overflow, payers, weight, (id) => capOf(id) - (share.get(id) ?? 0));
  for (const [id, v] of re.alloc) share.set(id, (share.get(id) ?? 0) + v);
  //    그래도 남으면 과세표준상당액이 0원이라 비율이 없는 사람(세대생략 할증만 있는 수유자)의 남은 ⑬에서 — 요약 기준과 맞춘다
  const left = new Map(payers.map((id) => [id, capOf(id) - (share.get(id) ?? 0)]));
  const last = distribute(re.remaining, payers, left, (id) => left.get(id) ?? 0);
  for (const [id, v] of last.alloc) share.set(id, (share.get(id) ?? 0) + v);

  // 3. ⑭·⑮ 재계산 — 몫이 있는 납세의무자만
  let total = 0;
  for (const id of payers) {
    const s = share.get(id) ?? 0;
    if (s <= 0) continue;
    const h = i.perHeir[id];
    h.culturalDeferralShare = s;
    h.filingCredit = i.isFiledOnTime
      ? bigIntRoundDiv(BigInt(h.preFilingCreditTax - s) * BigInt(i.filingRatePct), 100n)
      : 0;
    h.finalTax = h.preFilingCreditTax - h.filingCredit;
    total += s;
  }
  return { total, redistributed: overflow - last.remaining, unallocated: last.remaining };
}
