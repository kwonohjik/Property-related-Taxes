/**
 * 교재 §45의3 일감몰아주기 — 계산 사례 3건 anchor (엔진 수정 없음 · 손계산·엔진·교재 일치).
 *
 *  ① 사례2 일반기업 甲 직접 20%: 세후영업이익 60억 = [100억 − 30억×(100/120)] × (1 − 20/100)
 *     · 거래비율 62.5% = (70−20)/(100−20) − 5% = 57.5% · 보유 20% − 0% → **690,000,000**
 *     (과세제외 20억 B법인의 사유는 교재에 없다 — 전액 제외 호면 산식이 같으므로 ⑩2호로 둔다.)
 *  ② 간접보유비율 0.1% 미만 제외(상증령 §34의3⑬) 중견기업: 세후 1억 · 거래 75% − 20% = 55%
 *     · 직접 20% / 간접 6.95%(관계2 0.05%는 제외) − 5%(간접에서 먼저) = 1.95%
 *     → 11,000,000 + 1,072,500 = **12,072,500**
 *  ③ 사례3 배당 공제(상증령 §34의3⑮): 직접 20억 − 10억×20억/(100억×40%) = **15억**
 *     · 간접 10억 − 5억×10억/[(80억 + 100억×50%)×40%] = 903,846,154 (교재 **9.04억**)
 *
 * ⚠️ ②의 간접출자법인은 지배주주가 50%를 보유해야 §34의3⑱ 간접출자법인이 된다 — 10% 보유로 두면
 *    ⑬이 아니라 ⑱에서 먼저 빠져 같은 금액이 나오므로 ⑬을 검증하지 못한다(`sec13ExcludedCount`로 확인).
 */
import { describe, it, expect } from "vitest";
import { calcRelatedCorpGift } from "@/lib/tax-engine/gift-deemed/related-corp";
import type { RelatedCorpInput } from "@/lib/tax-engine/gift-deemed/types";

const R = (pct: number) => ({ numer: Math.round(pct * 100), denom: 10_000 });

const CASE2: RelatedCorpInput = {
  enterpriseSize: "large", totalSales: 10_000_000_000,
  preTaxAdjOperatingIncome: 10_000_000_000, taxableIncome: 12_000_000_000, corporateTaxNet: 3_000_000_000,
  shareholders: [
    { id: "gap", name: "甲", relation: "self", directRatio: R(20), isCorporate: false },
    { id: "x", name: "기타", relation: "other", directRatio: R(80), isCorporate: false },
  ],
  intermediaryCorps: [],
  salesPartners: [
    { id: "A", name: "A법인", salesAmount: 1_000_000_000, isRelated: true },
    { id: "B", name: "B법인", salesAmount: 2_000_000_000, isRelated: true, exclusionTypes: ["sec10_2"] },
    { id: "C", name: "C법인", salesAmount: 4_000_000_000, isRelated: true },
    { id: "E", name: "기타 법인", salesAmount: 3_000_000_000, isRelated: false },
  ],
};

const CASE_SEC13: RelatedCorpInput = {
  enterpriseSize: "medium", totalSales: 10_000_000_000,
  preTaxAdjOperatingIncome: 100_000_000, taxableIncome: 100_000_000, corporateTaxNet: 0,
  shareholders: [
    { id: "gap", name: "갑", relation: "self", directRatio: R(20), isCorporate: false },
    { id: "P1", name: "P1법인", relation: "other", directRatio: R(13.9), isCorporate: true },
    { id: "P2", name: "P2법인", relation: "other", directRatio: R(0.1), isCorporate: true },
    { id: "x", name: "기타", relation: "other", directRatio: R(66), isCorporate: false },
  ],
  intermediaryCorps: [
    { corpShareholderId: "P1", stakeInBeneficiary: R(13.9), owners: [{ individualId: "gap", ratio: R(50) }] },
    { corpShareholderId: "P2", stakeInBeneficiary: R(0.1), owners: [{ individualId: "gap", ratio: R(50) }] },
  ],
  salesPartners: [
    { id: "D", name: "D", salesAmount: 7_500_000_000, isRelated: true },
    { id: "E", name: "기타", salesAmount: 2_500_000_000, isRelated: false },
  ],
};

const CASE3: RelatedCorpInput = {
  enterpriseSize: "large", totalSales: 10_000_000_000,
  preTaxAdjOperatingIncome: 10_000_000_000, taxableIncome: 10_000_000_000, corporateTaxNet: 0,
  distributableProfit: 10_000_000_000,
  shareholders: [
    { id: "gap", name: "갑", relation: "self", directRatio: R(40), isCorporate: false, dividendFromBeneficiary: 1_000_000_000 },
    { id: "B", name: "B법인", relation: "other", directRatio: R(50), isCorporate: true },
    { id: "x", name: "기타", relation: "other", directRatio: R(10), isCorporate: false },
  ],
  intermediaryCorps: [
    { corpShareholderId: "B", stakeInBeneficiary: R(50), distributableProfit: 8_000_000_000,
      owners: [{ individualId: "gap", ratio: R(40), dividendIncome: 500_000_000 }] },
  ],
  salesPartners: [
    { id: "D", name: "D", salesAmount: 5_500_000_000, isRelated: true },
    { id: "E", name: "기타", salesAmount: 4_500_000_000, isRelated: false },
  ],
};

const row = (inp: RelatedCorpInput) => {
  const r = calcRelatedCorpGift(inp);
  expect(r.recipientBreakdown).toHaveLength(1);
  return { total: r.deemedGiftValue, b: r.recipientBreakdown![0] };
};

describe("교재 §45의3 계산 사례 anchor", () => {
  it("[RC-TB-1] 사례2 일반기업 — 세후영업이익 60억 × 57.5% × 20% = 690,000,000", () => {
    const { total, b } = row(CASE2);
    expect(b.pretaxProfit).toBe(6_000_000_000);
    expect(b.totalExclusion).toBe(2_000_000_000);
    expect(b.directGain).toBe(690_000_000);
    expect(b.indirectGain).toBe(0);
    expect(total).toBe(690_000_000);
  });

  it("[RC-TB-2] 간접보유 0.05% 관계는 §⑬으로 제외 — 11,000,000 + 1,072,500 = 12,072,500", () => {
    const { total, b } = row(CASE_SEC13);
    expect(b.sec13ExcludedCount).toBe(1);
    expect(b.directGain).toBe(11_000_000);
    expect(b.indirectGain).toBe(1_072_500); // 6.95% − 5% = 1.95% (0.05% 관계가 남으면 2% → 1,100,000)
    expect(total).toBe(12_072_500);
  });

  it("[RC-TB-3] 사례3 배당 공제 — 직접 15억 · 간접 9.04억(903,846,154)", () => {
    const { total, b } = row(CASE3);
    expect(b.directGain).toBe(2_000_000_000);
    expect(b.indirectGain).toBe(1_000_000_000);
    expect(b.dividendDeduction).toBe(500_000_000 + 96_153_846); // 1호 5억 + 2호 floor(5억×10억/52억)
    expect(total).toBe(1_500_000_000 + 903_846_154);
  });
});
