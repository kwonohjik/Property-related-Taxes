/**
 * §74① 징수유예 대상과 과세가액에서 뺀 출연 재산(§16①·§17①)의 겹침 — 순수 함수 (N-32, 사용자 결정).
 *
 * 어느 재산을 출연했는지는 입력에 없다. 입력만으로 **확정되는 하한**만 징수유예 분자에서 빼고 나머지는 안내만 한다.
 *   (a) 전체: max(0, 불산입한 출연액 − 문화유산 아닌 상속재산)
 *   (b) 출연자별: Σ max(0, 출연액 − 그가 받은 문화유산 아닌 재산) — 누가 무엇을 받았는지 정해진 때만
 *       (모든 상속재산에 협의분할이 있거나 상속인이 1명. 법정상속분 가정은 확정이 아니다)
 *   둘 중 큰 값, 문화유산 가액 상한.
 *
 * 불산입액은 비과세 평가 결과(exemptAmount)다 — §16② 주식 한도 초과분은 과세되므로 겹침에서 뺀다. 초과분이 누구의
 * 출연인지 알 수 없어 출연자별 하한에서는 초과분 전액을 뺀다. 문화유산 아닌 재산에는 §15 추정상속재산도 넣는다.
 * 구 §12 2호 비과세 문화유산은 넣지 않는다 — 이미 과세가액에서 빠져 불산입 출연액의 원천이 아니다.
 * 협의분할 합계가 청구액을 넘는 출연 항목(API 입력)의 배분은 (b)에 쓰지 않는다 — 불산입액보다 많이 빼게 된다.
 */

import { aggregateEstateByHeir } from "./inheritance-allocation-aggregate";
import { computePresumedByHeir } from "./inheritance-allocation-deductions";
import { computeLegalShares } from "./inheritance-legal-share";
import { isLegacyNonTaxableCulturalHeritage } from "./inheritance-legacy-cultural-nontaxable";
import type { ExemptionCheckedItem, ExemptionItemResult } from "./types/inheritance-exemption.types";
import type { EstateItem, Heir, PresumedInheritanceItem } from "./types/inheritance-gift.types";

/** 과세가액 불산입 출연 항목 — 공익법인(§16)·공익신탁(§17) */
const CONTRIBUTION_RULE_IDS: ReadonlySet<string> = new Set(["inh_public_interest", "inh_public_trust"]);

export interface CulturalContributionOverlapParams {
  estateItems: EstateItem[];
  /** 징수유예 대상 문화유산 등 (estateItems의 부분집합) */
  culturalItems: EstateItem[];
  valuatedAmountById: Map<string, number>;
  /** 상속개시일 — 구 §12 2호 비과세 문화유산을 「문화유산 아닌 재산」에서 뺀다 */
  deathDate?: string;
  /** 비과세·과세가액 불산입 입력 — 출연자별 금액(heirAllocations) */
  exemptionItems?: ExemptionCheckedItem[];
  /** 그 평가 결과 — 실제 불산입액 */
  exemptionResults?: ExemptionItemResult[];
  heirs?: Heir[];
  presumedItems?: PresumedInheritanceItem[];
  presumedAddedById?: Map<string, number>;
}

export interface CulturalContributionOverlap {
  /** 징수유예 분자에서 빼는 확정 겹침 금액 */
  deducted: number;
  /** 출연자별 확정 겹침 금액 — 누가 무엇을 받았는지 정해진 때만 */
  deductedByHeir: Map<string, number>;
  /** 상속인별 문화유산 수령액 (협의분할, 미입력은 법정상속분) */
  culturalByHeir: Map<string, number>;
  /** 확정되지 않는 겹침이 더 있을 수 있음 — 안내 */
  mayRemain: boolean;
}

export function calcCulturalContributionOverlap(p: CulturalContributionOverlapParams): CulturalContributionOverlap {
  const heirs = p.heirs ?? [];
  const legalShares = computeLegalShares(heirs);
  const amountOf = (it: EstateItem) => p.valuatedAmountById.get(it.id) ?? 0;
  const total = (items: EstateItem[]) => items.reduce((s, it) => s + amountOf(it), 0);
  const byHeirOf = (items: EstateItem[]) =>
    heirs.length > 0 ? aggregateEstateByHeir(items, p.valuatedAmountById, legalShares) : new Map<string, number>();

  const culturalIds = new Set(p.culturalItems.map((i) => i.id));
  const otherItems = p.estateItems.filter(
    (i) => !culturalIds.has(i.id) && !isLegacyNonTaxableCulturalHeritage(i, p.deathDate),
  );
  const culturalByHeir = byHeirOf(p.culturalItems);
  const culturalTotal = total(p.culturalItems);
  const none = { deducted: 0, deductedByHeir: new Map<string, number>(), culturalByHeir, mayRemain: false };

  const results = (p.exemptionResults ?? []).filter((r) => CONTRIBUTION_RULE_IDS.has(r.ruleId));
  const excluded = results.reduce((s, r) => s + r.exemptAmount, 0);
  if (excluded <= 0 || culturalTotal <= 0) return none;
  const overflow = results.reduce((s, r) => s + r.taxableOverflow, 0);

  const contributions = (p.exemptionItems ?? []).filter((i) => CONTRIBUTION_RULE_IDS.has(i.ruleId));
  const claimed = contributions.reduce((s, i) => s + i.claimedAmount, 0);
  const allocatedSum = (a: { amount: number }[] | undefined) => (a ?? []).reduce((s, x) => s + x.amount, 0);
  const byContributor = new Map<string, number>();
  const consistent = contributions.filter((i) => allocatedSum(i.heirAllocations) <= i.claimedAmount);
  for (const a of consistent.flatMap((i) => i.heirAllocations ?? [])) {
    if (a.amount > 0) byContributor.set(a.heirId, (byContributor.get(a.heirId) ?? 0) + a.amount);
  }
  const identified = [...byContributor.values()].reduce((s, v) => s + v, 0);

  const presumedItems = p.presumedItems ?? [];
  const presumedAdded = p.presumedAddedById ?? new Map<string, number>();
  const presumedTotal = [...presumedAdded.values()].reduce((s, v) => s + v, 0);

  const determined =
    heirs.length > 0 &&
    (legalShares.shares.length === 1 ||
      (p.estateItems.every((i) => allocatedSum(i.heirAllocations) >= amountOf(i)) &&
        presumedItems.every((i) => (presumedAdded.get(i.id) ?? 0) <= 0 || allocatedSum(i.heirAllocations) > 0)));

  const deductedByHeir = new Map<string, number>();
  if (determined) {
    const otherByHeir = byHeirOf(otherItems);
    const presumedByHeir = computePresumedByHeir(presumedItems, presumedAdded, legalShares);
    for (const [heirId, amount] of byContributor) {
      const received = (otherByHeir.get(heirId) ?? 0) + (presumedByHeir.get(heirId) ?? 0);
      const lower = Math.min(culturalByHeir.get(heirId) ?? 0, Math.max(0, amount - overflow - received));
      if (lower > 0) deductedByHeir.set(heirId, lower);
    }
  }

  const lowerAll = Math.max(0, excluded - total(otherItems) - presumedTotal);
  const lowerByContributor = [...deductedByHeir.values()].reduce((s, v) => s + v, 0);
  const deducted = Math.min(culturalTotal, Math.max(lowerAll, lowerByContributor));

  // 남은 겹침 가능성 — 출연액과 문화유산이 모두 남았고, 그 문화유산을 받았을 수 있는 출연자(또는 미상)가 있을 때
  const unidentified = claimed > identified || byContributor.size === 0;
  const contributorMayHold = [...byContributor].some(([heirId, amount]) => {
    const cultural = culturalByHeir.get(heirId) ?? 0;
    const upper = determined ? Math.min(amount, cultural) : cultural;
    return upper > (deductedByHeir.get(heirId) ?? 0);
  });
  const mayRemain =
    culturalTotal > deducted && excluded > deducted && (unidentified || contributorMayHold || heirs.length === 0);

  return { deducted, deductedByHeir, culturalByHeir, mayRemain };
}
