/**
 * 상속인이 아닌 사람이 유증받은 재산(§24 1호·§19① B)과 상속포기로 다음 순위가 받은 재산(§24 2호)의 자동 계산.
 *
 * 금액은 **과세가액 상당액** — 받은 재산에서 그 사람이 맡은 공과금·채무와 비과세·불산입 재산을 뺀다.
 *   - 재산세과-3553(2008.10.31.) 「상속인이 아닌 자에게 유증 등을 한 재산의 가액은 상속세 과세가액 상당액으로 계산」
 *   - 제도46014-10995(2001.5.8.) 불산입하는 공익법인 출연재산은 차감하지 않는다
 *   과세가액(§24)과 A항(상증령 §17①)이 이미 뺀 금액이라 총액으로 빼면 같은 금액을 두 번 뺀다.
 *   §19① B는 직접 다룬 해석례가 없다 — 사용자 결정(2026-12-25)으로 §24와 같게 하고 「확인 필요」를 알린다.
 * 장례비는 §24(과세가액)에서만 뺀다 — §19① A는 장례비를 빼지 않는다.
 * 사람별 금액은 상속인별 배부표와 같은 함수로 나눈다. 강행규정이라 화면 토글로 막지 않는다(직접 입력이 우선).
 *
 * 계획서: docs/00-pm/inheritance-statutory-heir-predicate.plan.md
 */
import { resolveAllocationsByHeir } from "../inheritance-allocation-deductions";
import { computeDebtByHeirWithFuneralCap } from "../inheritance-allocation-deductions";
import { computeExemptByHeir } from "../inheritance-allocation-deductions";
import { computePresumedByHeir } from "../inheritance-allocation-deductions";
import { computeLegalShares } from "../inheritance-legal-share";
import { isRealHeir } from "../inheritance-legal-share";
import { nextRankHeirIds } from "../inheritance-legal-share";
import { statutoryHeirIds } from "../inheritance-legal-share";
import { allocationDebtItems } from "../inheritance-tax-estate-steps";
import type { runEstateValuationSteps } from "../inheritance-tax-estate-steps";
import type { InheritanceTaxInput } from "../types/inheritance-gift.types";

export type BequestSourceInput = Pick<
  InheritanceTaxInput,
  "heirs" | "estateItems" | "debtItems" | "exemptions" | "decedentType" | "presumedItems"
>;

export interface BequestAmounts {
  /** §19① B — 상속인이 아닌 사람이 받은 재산(장례비 빼기 전) */
  nonHeirForSpouse: number;
  /** §24 1호 — 위에서 그 사람이 맡은 장례비까지 뺀 금액 */
  nonHeirForLimit: number;
  /** 아무것도 빼지 않은 금액 */
  nonHeirGross: number;
  /** §24 2호 — 상속포기로 상속인이 된 다음 순위가 받은 재산(추정상속재산 포함 — 상증법 §15① 「상속받은 것으로 추정」) */
  nextRankForLimit: number;
  /** nonHeirForLimit 중 뒤 순위 친족 카드 몫 — 앞 순위의 「상속포기」를 켜지 않고 2호 금액만 넣은 배분(⑧은 2호가 이 몫 이상일 때만 받는다) */
  lowerRankForLimit: number;
  /** nonHeirForLimit 중 세대생략 수유자(손자녀) 몫 */
  grandchildForLimit: number;
  /** 배우자 아닌 상속인이 받은 재산(아무것도 빼지 않은 금액) */
  bloodHeirGross: number;
}

export function computeBequestAmounts(
  input: BequestSourceInput,
  estate: ReturnType<typeof runEstateValuationSteps>,
): BequestAmounts {
  const legal = computeLegalShares(input.heirs);
  const valuated = new Map(estate.valuationResults.map((v) => [v.estateItemId, v.valuatedAmount]));
  const received = resolveAllocationsByHeir(input.estateItems, (it) => valuated.get(it.id) ?? 0, legal);
  const debts = computeDebtByHeirWithFuneralCap(
    allocationDebtItems(input, estate.collateralDebts),
    legal,
    estate.funeralDeduction,
    estate.legacyAggregateDebts,
  );
  const exempt = computeExemptByHeir(
    [...(input.exemptions ?? []), ...estate.legacyCulturalNonTaxable.exemptionItems],
    new Map((estate.exemptionDetail?.itemResults ?? []).map((r) => [r.ruleId, r.exemptAmount])),
    legal,
  );
  const deducted = [
    debts.debtPrincipalByHeir,
    debts.publicChargeByHeir,
    debts.aggregateDebtByHeir,
    exempt.nonTaxableByHeir,
    exempt.notIncludedByHeir,
  ];
  const net = (id: string, extra = 0) =>
    Math.max(0, (received.get(id) ?? 0) - extra - deducted.reduce((s, m) => s + (m.get(id) ?? 0), 0));
  const presumed = computePresumedByHeir(
    input.presumedItems ?? [],
    new Map((estate.presumedDetail?.items ?? []).map((r) => [r.id, r.addedAmount])),
    legal,
  );
  const sum = (ids: Iterable<string>, of: (id: string) => number) => [...ids].reduce((s, id) => s + of(id), 0);
  const forLimit = (id: string) => net(id, debts.funeralByHeir.get(id) ?? 0);

  const statutory = statutoryHeirIds(input.heirs);
  const nonHeirs = input.heirs.filter((h) => !statutory.has(h.id));
  const spouseIds = new Set(input.heirs.filter((h) => h.relation === "spouse").map((h) => h.id));
  return {
    nonHeirForSpouse: sum(nonHeirs.map((h) => h.id), net),
    nonHeirForLimit: sum(nonHeirs.map((h) => h.id), forLimit),
    nonHeirGross: sum(nonHeirs.map((h) => h.id), (id) => received.get(id) ?? 0),
    nextRankForLimit: sum(nextRankHeirIds(input.heirs), (id) => net(id, (debts.funeralByHeir.get(id) ?? 0) - (presumed.get(id) ?? 0))),
    lowerRankForLimit: sum(nonHeirs.filter(isRealHeir).map((h) => h.id), forLimit),
    grandchildForLimit: sum(nonHeirs.filter((h) => h.isGenerationSkipBeneficiary).map((h) => h.id), forLimit),
    bloodHeirGross: sum([...statutory].filter((id) => !spouseIds.has(id)), (id) => received.get(id) ?? 0),
  };
}

export interface Section24Amounts {
  /** §19① B */
  legateeForSpouse: number;
  /** §24 1호 */
  legateeForLimit: number;
  /** §24 2호 */
  heirWaiver: number;
}

/** 직접 입력이 있으면 그 금액, 없으면 자동 계산 */
export function resolveSection24Amounts(
  auto: BequestAmounts,
  typed: { legatee?: number; heirWaiver?: number },
): Section24Amounts {
  // 2호를 직접 입력하면 같은 재산을 1호에서 다시 빼지 않는다. 뒤 순위 친족에게 배분한 몫은 2호에 든 것이고(⑧의 통과 조건),
  //   나머지가 상속인이 받은 재산보다 크면 넘는 부분은 수유자 카드로 넣은 손자녀 몫이다.
  const waiver = typed.heirWaiver ?? 0;
  const lowerRank = Math.min(auto.lowerRankForLimit, waiver);
  const grandchild = Math.min(auto.grandchildForLimit, Math.max(0, waiver - lowerRank - auto.bloodHeirGross));
  const overlap = lowerRank + grandchild;
  return {
    legateeForSpouse: typed.legatee ?? auto.nonHeirForSpouse,
    legateeForLimit: typed.legatee ?? auto.nonHeirForLimit - overlap,
    heirWaiver: typed.heirWaiver ?? auto.nextRankForLimit,
  };
}

/** 자동 계산에서 채무·비과세·불산입을 뺐을 때의 고지 (배우자공제가 있는 경우) */
export function spouseLimitBequestNotice(auto: BequestAmounts): string | null {
  if (auto.nonHeirGross === auto.nonHeirForSpouse) return null;
  const won = (n: number) => `${n.toLocaleString("ko-KR")}원`;
  const limit =
    auto.nonHeirForLimit === auto.nonHeirForSpouse ? "" : `(맡은 장례비까지 뺀 ${won(auto.nonHeirForLimit)})`;
  return (
    `상속인이 아닌 사람이 유증받은 재산 ${won(auto.nonHeirGross)}은 그 사람이 맡은 채무·공과금과 비과세·불산입 재산을 뺀 ${won(auto.nonHeirForSpouse)}으로 ` +
    `배우자공제 한도(상증법 §19①)와 공제 종합한도(§24)${limit}에서 뺐습니다. §24는 국세청 회신(재산세과-3553)에 따른 것이고, §19①은 직접 다룬 해석례를 찾지 못했습니다(확인 필요).`
  );
}
