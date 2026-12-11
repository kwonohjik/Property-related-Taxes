/**
 * §45의3 다층(3단계 이상) 소유 그래프 + ⑭2호·4호 테스트 공용 빌더.
 *
 * 계획서(`docs/02-design/features/gift-related-corp-45-3-sec14-2-4.plan.md`) §4 케이스 매트릭스의
 * 공통 베이스 S0를 그대로 만든다 — 총매출 100억 · 세후영업이익 앞부분 16억 · 한계보유비율 10% ·
 * 정상거래비율 50% → 초과거래비율 20%(과세제외 없을 때).
 */
import type { RelatedCorpInput } from "@/lib/tax-engine/gift-deemed/types";

export type Ratio = { numer: number; denom: number };
/** 퍼센트(소수 2자리까지) → 분모 10,000 분수 — ④의 `parseRatio`와 같은 형태 */
export const pct = (p: number): Ratio => ({ numer: Math.round(p * 100), denom: 10_000 });

export type Share = {
  id: string;
  name: string;
  relation: "self" | "relative" | "other";
  d: number; // 수혜법인 직접지분 %
  corp?: boolean;
  dividendFromBeneficiary?: number;
};
export type Node = {
  id: string;
  name?: string;
  stake: number; // 수혜법인 직접지분 % (상위 전용 법인은 0)
  owners?: [string, number, number?][]; // [개인 id, %, 배당소득]
  corpOwners?: [string, number][]; // [상위 법인 id, %]
  distributableProfit?: number;
};
export type Partner = {
  id: string;
  name: string;
  amount: number;
  related: boolean;
  types?: string[];
  beneficiaryStake?: number;
  corpId?: string;
  rulingStakes?: Record<string, number>;
  sec14n2?: unknown;
  sec14n4?: unknown;
};

export const gap = (d = 0): Share => ({ id: "gap", name: "갑", relation: "self", d });
export const eul = (d = 0): Share => ({ id: "eul", name: "을", relation: "relative", d });
export const byung = (d: number): Share => ({ id: "byung", name: "병", relation: "other", d });
export const corpRow = (id: string, d: number): Share => ({ id, name: id, relation: "other", d, corp: true });

export function build(
  shares: Share[],
  nodes: Node[],
  partners: Partner[],
  extra: Partial<RelatedCorpInput> = {},
): RelatedCorpInput {
  const input = {
    fiscalYearEndDate: "2025-12-31",
    enterpriseSize: "small",
    totalSales: 10_000_000_000,
    preTaxAdjOperatingIncome: 2_000_000_000,
    taxableIncome: 2_000_000_000,
    corporateTaxNet: 400_000_000,
    shareholders: shares.map((s) => ({
      id: s.id,
      name: s.name,
      relation: s.relation,
      directRatio: pct(s.d),
      isCorporate: !!s.corp,
      ...(s.dividendFromBeneficiary != null ? { dividendFromBeneficiary: s.dividendFromBeneficiary } : {}),
    })),
    intermediaryCorps: nodes.map((n) => ({
      corpShareholderId: n.id,
      ...(n.name != null ? { name: n.name } : {}),
      stakeInBeneficiary: n.stake > 0 ? pct(n.stake) : { numer: 0, denom: 1 },
      ...(n.distributableProfit != null ? { distributableProfit: n.distributableProfit } : {}),
      owners: (n.owners ?? []).map(([individualId, p, div]) => ({
        individualId,
        ratio: pct(p),
        ...(div != null ? { dividendIncome: div } : {}),
      })),
      ...(n.corpOwners ? { corpOwners: n.corpOwners.map(([corpId, p]) => ({ corpId, ratio: pct(p) })) } : {}),
    })),
    salesPartners: partners.map((p) => ({
      id: p.id,
      name: p.name,
      salesAmount: p.amount,
      isRelated: p.related,
      ...(p.types ? { exclusionTypes: p.types } : {}),
      ...(p.beneficiaryStake != null ? { beneficiaryStakeInPartner: pct(p.beneficiaryStake) } : {}),
      ...(p.corpId ? { intermediaryCorpShareholderId: p.corpId } : {}),
      ...(p.rulingStakes
        ? { rulingShareholderStakes: Object.entries(p.rulingStakes).map(([shareholderId, v]) => ({ shareholderId, ratio: pct(v) })) }
        : {}),
      ...(p.sec14n2 ? { sec14n2: p.sec14n2 } : {}),
      ...(p.sec14n4 ? { sec14n4: p.sec14n4 } : {}),
    })),
    ...extra,
  };
  return input as unknown as RelatedCorpInput;
}

/** 매출처 B(특수관계 70억) + C(비특수 30억) */
export const partnersBC = (bExtra: Partial<Partner> = {}): Partner[] => [
  { id: "B", name: "B", amount: 7_000_000_000, related: true, ...bExtra },
  { id: "C", name: "C", amount: 3_000_000_000, related: false },
];

export const facts2 = { holdingCompany: true, beneficiaryIsSubOrGrandchild: true, partnerIsOtherSubOrGrandchild: true };
export const facts4 = { childCorpRelation: true, noRulingHolding: true, noCrossHolding: true, noInterveningHolding: true };
export const link = (via: string, stakePct: number, facts: unknown) => ({
  viaCorpShareholderId: via,
  stakeInPartner: pct(stakePct),
  facts,
});
