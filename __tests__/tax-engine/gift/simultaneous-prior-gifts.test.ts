/**
 * A-7 anchor — 사전증여 합산 포함 (건1 조부모 건에 priorGifts 있는 경우)
 *
 * 법령: 상증법 §47② 동일인 10년 합산 · 상증령 §46①1호(순차)·2호(안분)
 *
 * 건0: 부(father) → 성년 130M / priorGifts 없음 / 이미 공제받은 금액 30M(조부 사전증여분)
 * 건1: 조부(grandparent) → 성년 70M + 3년 전 조부모 30M 사전증여
 *
 * 건1 §47 합산: aggregatedGiftValue = 70M(금번) + 30M(사전) = 100M
 *
 * 2026-12-01 갱신(H-1 번복, 교재 방식): 종전 기대값 공제 17,500,000(금번 70M 기준 안분 · 부 건 U=0 입력)을
 * 교재 규칙으로 교체. 합산 사전증여 30M은 그때 공제 D=30M을 먼저 가져가고(§46①1호),
 * 남은 한도 R=50M−30M=20M을 합산 후 과세가액 비율로 안분(§46①2호):
 *   건1 공제 = 30M + floor(20M × 100M / (100M+130M)) = 30M + 8,695,652 = 38,695,652
 *   과세표준 = 100M − 38,695,652 = 61,304,348, 산출세액 = floor(61,304,348 × 10%) = 6,130,434
 *   건0 공제 = floor(20M × 130M / 230M) = 11,304,347 (건0은 U=30M 입력 — 조부분. U=0이면 R 불일치 경고)
 */

import { describe, it, expect } from "vitest";
import { calcSimultaneousGifts } from "@/lib/tax-engine/gift-simultaneous";
import type { GiftTaxInput } from "@/lib/tax-engine/types/inheritance-gift.types";

const gift0_father130M: GiftTaxInput = {
  giftDate: "2024-05-01",
  donorRelation: "lineal_ascendant_adult",
  donor: "father",
  giftItems: [{ id: "g0", category: "cash", name: "현금", marketValue: 130_000_000 }],
  priorGiftsWithin10Years: [],
  isGenerationSkip: false,
  isMinorDonee: false,
  // 이 건에 합산되지 않는 조부 사전증여 30M에서 이미 받은 공제 30M (교재: 모친 건 U=조부분)
  deductionInput: { donorRelation: "lineal_ascendant_adult", priorUsedDeduction: 30_000_000 },
  creditInput: { isFiledOnTime: false },
};

/** 건1: 조부(grandparent) 70M + 3년 전 조부 30M 사전증여 */
const gift1_grandparent70M_withPrior: GiftTaxInput = {
  giftDate: "2024-05-01",
  donorRelation: "lineal_ascendant_adult",
  donor: "grandparent",
  giftItems: [{ id: "g1", category: "cash", name: "현금", marketValue: 70_000_000 }],
  priorGiftsWithin10Years: [
    {
      giftDate: "2021-05-01",  // 3년 전 — 10년 이내
      giftAmount: 30_000_000,
      donor: "grandparent",
      giftTaxPaid: 0,
      giftTaxBase: 0, // 그때 30M 전액 공제 — ⑤가 있으면 그만큼은 미공제분이다
      isHeir: false,
    },
  ],
  isGenerationSkip: true,
  isMinorDonee: false,
  deductionInput: { donorRelation: "lineal_ascendant_adult" },
  creditInput: { isFiledOnTime: false },
};

describe("A-7 — 사전증여 합산 포함 (건1 조부모 70M + 3년 전 30M)", () => {
  it("결과 배열 길이 = 2", () => {
    const results = calcSimultaneousGifts([gift0_father130M, gift1_grandparent70M_withPrior]);
    expect(results).toHaveLength(2);
  });

  it("건1 §47 합산 과세가액 = 100M (70M + 30M)", () => {
    const [, r1] = calcSimultaneousGifts([gift0_father130M, gift1_grandparent70M_withPrior]);
    // aggregatedGiftValue = netCurrentGiftValue(70M) + priorTotal(30M)
    expect(r1.aggregatedGiftValue).toBe(100_000_000);
  });

  it("건1 공제 = 합산 사전증여 D 30M + 남은 한도 20M 안분 8,695,652 = 38,695,652 (교재 방식)", () => {
    const [, r1] = calcSimultaneousGifts([gift0_father130M, gift1_grandparent70M_withPrior]);
    expect(r1.totalDeduction).toBe(38_695_652);
  });

  it("건0 공제 = floor(20M × 130M / 230M) = 11,304,347", () => {
    const [r0] = calcSimultaneousGifts([gift0_father130M, gift1_grandparent70M_withPrior]);
    expect(r0.totalDeduction).toBe(11_304_347);
  });

  it("건1 과세표준 = 61,304,348 (합산 100M − 공제 38,695,652)", () => {
    const [, r1] = calcSimultaneousGifts([gift0_father130M, gift1_grandparent70M_withPrior]);
    expect(r1.taxBase).toBe(61_304_348);
  });

  it("건1 산출세액 = 6,130,434 (61,304,348 × 10%)", () => {
    const [, r1] = calcSimultaneousGifts([gift0_father130M, gift1_grandparent70M_withPrior]);
    expect(r1.computedTax).toBe(6_130_434);
  });
});
