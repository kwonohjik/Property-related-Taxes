/**
 * §45의3 일감몰아주기 — 출자관계별 ⑭ 추가 과세제외 anchor 공용 입력.
 * 책자: 국세청 「2026년 일감몰아주기 증여세 신고안내」 제2장 [사례 2](간접출자법인 매출) · 제4장 작성사례[1]·[2] · 기획재정부 재산세제과-228.
 * 계획서: docs/02-design/features/gift-related-corp-45-3-per-path-exclusion.plan.md §5.
 */
import type { RcSalesPartner, RelatedCorpInput } from "@/lib/tax-engine/gift-deemed/types";

export type Ratio = { numer: number; denom: number };
/** 정수 퍼센트 → 분수(분모 100) */
export const r = (n: number, d = 100): Ratio => ({ numer: n, denom: d });
const M = 1_000_000;
const B = 1_000_000_000;

/** 책자 제2장 [사례 2] — 직접 20% + A경유 18%(50%×36%), 일반기업. 기대 250,800,000 */
export function bookCase2(aOverrides: Partial<RcSalesPartner> = {}): RelatedCorpInput {
  return {
    fiscalYearEndDate: "2025-12-31",
    enterpriseSize: "large",
    totalSales: 8 * B,
    preTaxAdjOperatingIncome: 2 * B,
    taxableIncome: 2_500 * M,
    corporateTaxNet: 500 * M,
    shareholders: [
      { id: "kap", name: "甲", relation: "self", directRatio: r(20), isCorporate: false },
      { id: "A", name: "A법인", relation: "other", directRatio: r(36), isCorporate: true },
      { id: "etc", name: "기타", relation: "other", directRatio: r(44), isCorporate: false },
    ],
    intermediaryCorps: [{ corpShareholderId: "A", stakeInBeneficiary: r(36), owners: [{ individualId: "kap", ratio: r(50) }] }],
    salesPartners: [
      { id: "pa", name: "A", salesAmount: 4 * B, isRelated: true, intermediaryCorpShareholderId: "A", rulingShareholderStakes: [{ shareholderId: "kap", ratio: r(50) }], ...aOverrides },
      { id: "pb", name: "B", salesAmount: 2_500 * M, isRelated: true },
      { id: "pc", name: "기타", salesAmount: 1_500 * M, isRelated: false },
    ],
  };
}

/** 기획재정부 재산세제과-228 사례 — 총매출 200억·특관 100억(⑩3호 30%)·지배주주 30%/특관 40%·세후 100억. 기대 523,500,000 */
export function ruling228(): RelatedCorpInput {
  return {
    fiscalYearEndDate: "2025-12-31",
    enterpriseSize: "large",
    totalSales: 20 * B,
    preTaxAdjOperatingIncome: 10 * B,
    taxableIncome: 10 * B,
    corporateTaxNet: 0,
    shareholders: [
      { id: "g", name: "지배주주", relation: "self", directRatio: r(30), isCorporate: false },
      { id: "z", name: "기타", relation: "other", directRatio: r(70), isCorporate: false },
    ],
    intermediaryCorps: [],
    salesPartners: [
      { id: "p", name: "특관", salesAmount: 10 * B, isRelated: true, exclusionTypes: ["sec10_3"], beneficiaryStakeInPartner: r(30), rulingShareholderStakes: [{ shareholderId: "g", ratio: r(40) }] },
      { id: "q", name: "일반", salesAmount: 10 * B, isRelated: false },
    ],
  };
}

/** 책자 작성사례[1] — 중소 (주)서울. 기대 김일감 29,160,000 + 정배우 37,800,000 = 66,960,000 */
export function bookCase1(): RelatedCorpInput {
  return {
    fiscalYearEndDate: "2025-12-31",
    enterpriseSize: "small",
    totalSales: 20_000 * M,
    preTaxAdjOperatingIncome: 2_500 * M,
    taxableIncome: 1_800 * M,
    corporateTaxNet: 340 * M,
    shareholders: [
      { id: "ki", name: "김일감", relation: "self", directRatio: r(30), isCorporate: false },
      { id: "jb", name: "정배우", relation: "relative", directRatio: r(10), isCorporate: false },
      { id: "pk", name: "박기타", relation: "other", directRatio: r(15), isCorporate: false },
      { id: "gn", name: "강남", relation: "other", directRatio: r(35), isCorporate: true },
      { id: "dj", name: "동작", relation: "other", directRatio: r(10), isCorporate: true },
    ],
    intermediaryCorps: [
      { corpShareholderId: "gn", stakeInBeneficiary: r(35), owners: [{ individualId: "ki", ratio: r(20) }, { individualId: "jb", ratio: r(40) }] },
      { corpShareholderId: "dj", stakeInBeneficiary: r(10), owners: [{ individualId: "ki", ratio: r(10) }] },
    ],
    salesPartners: [
      { id: "a", name: "강남", salesAmount: 3_000 * M, isRelated: true, exclusionTypes: ["sec10_1"], intermediaryCorpShareholderId: "gn" },
      { id: "b", name: "강동", salesAmount: 10_000 * M, isRelated: true, rulingShareholderStakes: [{ shareholderId: "ki", ratio: r(30) }] },
      { id: "c", name: "강서", salesAmount: 2_000 * M, isRelated: true, exclusionTypes: ["sec10_5"] },
      { id: "d", name: "강북", salesAmount: 5_000 * M, isRelated: false },
    ],
  };
}

/** 책자 작성사례[2] — 일반기업 (주)광주. 기대 3,652,485,176 (직접 2,593,513,863 · 군산 664,650,713 · 남원 394,320,600) */
export function bookCase2Write(): RelatedCorpInput {
  return {
    fiscalYearEndDate: "2025-12-31",
    enterpriseSize: "large",
    totalSales: 600_000 * M,
    preTaxAdjOperatingIncome: 25_600 * M,
    taxableIncome: 24_000 * M,
    corporateTaxNet: 4_360 * M,
    distributableProfit: 14_500 * M,
    shareholders: [
      { id: "kn", name: "김납세", relation: "self", directRatio: r(35), isCorporate: false, dividendFromBeneficiary: 500 * M },
      { id: "kj", name: "김자녀", relation: "relative", directRatio: r(0), isCorporate: false },
      { id: "gs", name: "군산", relation: "other", directRatio: r(30), isCorporate: true },
      { id: "nw", name: "남원", relation: "other", directRatio: r(20), isCorporate: true },
      { id: "nj", name: "나주", relation: "other", directRatio: r(15), isCorporate: false },
    ],
    intermediaryCorps: [
      { corpShareholderId: "gs", stakeInBeneficiary: r(30), distributableProfit: 5_000 * M, owners: [{ individualId: "kn", ratio: r(40), dividendIncome: 400 * M }], corpOwners: [{ corpId: "mp", ratio: r(15) }] },
      { corpShareholderId: "nw", stakeInBeneficiary: r(20), owners: [{ individualId: "kn", ratio: r(30) }] },
      { corpShareholderId: "mp", name: "목포", stakeInBeneficiary: r(0, 1), owners: [{ individualId: "kj", ratio: r(30) }] },
    ],
    salesPartners: [
      { id: "gsP", name: "군산", salesAmount: 100_000 * M, isRelated: true, intermediaryCorpShareholderId: "gs", rulingShareholderStakes: [{ shareholderId: "kn", ratio: r(40) }] },
      { id: "nwP", name: "남원", salesAmount: 70_000 * M, isRelated: true, intermediaryCorpShareholderId: "nw", rulingShareholderStakes: [{ shareholderId: "kn", ratio: r(30) }] },
      { id: "jjP", name: "전주", salesAmount: 30_000 * M, isRelated: true, rulingShareholderStakes: [{ shareholderId: "kn", ratio: r(30) }] },
      { id: "scP", name: "순천", salesAmount: 180_000 * M, isRelated: true, exclusionTypes: ["sec10_3"], beneficiaryStakeInPartner: r(30) },
      { id: "hnP", name: "해남", salesAmount: 220_000 * M, isRelated: false },
    ],
  };
}

const base = { fiscalYearEndDate: "2025-12-31", enterpriseSize: "large" as const, totalSales: 100 * B, preTaxAdjOperatingIncome: 10 * B, taxableIncome: 10 * B, corporateTaxNet: 0 };

/** S-1: 甲 직접 20% + A경유 10%(甲→A 50%·A→수혜 20%). 총매출 1,000억·세후 100억 */
export function simpleS1(): RelatedCorpInput {
  return {
    ...base,
    shareholders: [
      { id: "k", name: "甲", relation: "self", directRatio: r(20), isCorporate: false },
      { id: "A", name: "A", relation: "other", directRatio: r(20), isCorporate: true },
      { id: "z", name: "기타", relation: "other", directRatio: r(60), isCorporate: false },
    ],
    intermediaryCorps: [{ corpShareholderId: "A", stakeInBeneficiary: r(20), owners: [{ individualId: "k", ratio: r(50) }] }],
    salesPartners: [
      { id: "pa", name: "A", salesAmount: 20 * B, isRelated: true, intermediaryCorpShareholderId: "A", rulingShareholderStakes: [{ shareholderId: "k", ratio: r(50) }] },
      { id: "pb", name: "B", salesAmount: 30 * B, isRelated: true },
      { id: "px", name: "X", salesAmount: 50 * B, isRelated: false },
    ],
  };
}

/** M-1/M-2: 甲 직접 10%, A(甲 50%·수혜 10%), B(A 50%·수혜 60%). partners를 바꿔 쓴다 */
export function multiLevel(partners: RcSalesPartner[]): RelatedCorpInput {
  return {
    ...base,
    shareholders: [
      { id: "k", name: "甲", relation: "self", directRatio: r(10), isCorporate: false },
      { id: "A", name: "A", relation: "other", directRatio: r(10), isCorporate: true },
      { id: "B", name: "B", relation: "other", directRatio: r(60), isCorporate: true },
      { id: "z", name: "기타", relation: "other", directRatio: r(20), isCorporate: false },
    ],
    intermediaryCorps: [
      { corpShareholderId: "A", stakeInBeneficiary: r(10), owners: [{ individualId: "k", ratio: r(50) }] },
      { corpShareholderId: "B", stakeInBeneficiary: r(60), owners: [], corpOwners: [{ corpId: "A", ratio: r(50) }] },
    ],
    salesPartners: partners,
  };
}
export const mlPartnersB = (): RcSalesPartner[] => [
  { id: "pb", name: "B", salesAmount: 30 * B, isRelated: true, intermediaryCorpShareholderId: "B" },
  { id: "pc", name: "C", salesAmount: 20 * B, isRelated: true },
  { id: "px", name: "X", salesAmount: 50 * B, isRelated: false },
];
export const mlPartnersA = (): RcSalesPartner[] => [
  { id: "pa", name: "A", salesAmount: 30 * B, isRelated: true, intermediaryCorpShareholderId: "A" },
  { id: "pc", name: "C", salesAmount: 20 * B, isRelated: true },
  { id: "px", name: "X", salesAmount: 50 * B, isRelated: false },
];
