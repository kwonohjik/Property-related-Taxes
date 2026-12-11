/**
 * R-6 — 3차 증여(재차증여 체인) §58 가산재산 marginal 산출세액·과표 + §57 한도 보정
 *
 * 산식 출처: 재재산-610(2007.5.23) 3차 증여 계산사례 (조부→손자 세대생략).
 *   구법 사례(3천만 공제·10% 신고공제·5년 cutoff)라 절대숫자 재현 아님 —
 *   "직전회차가 그 자신의 사전증여를 합산했고 그 사전증여가 금번 cutoff에서 탈락한 경우"
 *   ⑭=가산재산 산출세액=직전⑦−그전⑦, ⑤_prior=가산재산 과표(안분) 구조를 현행법으로 검증.
 *
 * 현행법 합성: 조부→손자, 1차(2013,10억)·2차(2020,3억)·3차(2024,1억). prior 값은 probe 동결.
 *   3차 cutoff(2014)에서 1차(2013) 탈락 → drop-out 발동.
 *
 * ⑤_prior 기대값 교체(2026-12-11): 종전 「과세표준 × 가산/(가산+순현재)」 안분(262.5M) — 421·366·교재와 다름 —
 * 법규과-2208(2026.8.25.) 을설로 대체(사용자 결정 2026-12-11). 직전 회차(2차) 공제 = (10억 + 3억) − 12.5억 = 5천만원을
 * 탈락한 1차가 먼저 다 받아(상증령 §46①1호 순차) 2차 가액 3억에 적용된 공제 0 → ⑤_prior = min(⑤ 350M, 12.5억 − max(0, 10억 − 5천만)) = 300M.
 * ⑭(115M)·⑦·⑤·§57 ⑨는 그대로.
 */

import { describe, it, expect } from "vitest";
import { calcGiftTax } from "@/lib/tax-engine/gift-tax";
import type {
  GiftTaxInput,
  PriorGift,
} from "@/lib/tax-engine/types/inheritance-gift.types";

function base(date: string, value: number, priors: PriorGift[]): GiftTaxInput {
  return {
    giftDate: date,
    donorRelation: "lineal_ascendant_adult",
    donor: "grandparent",
    giftItems: [{ id: "g", category: "cash", name: "현금", marketValue: value }],
    priorGiftsWithin10Years: priors,
    isGenerationSkip: true,
    isMinorDonee: false,
    deductionInput: { donorRelation: "lineal_ascendant_adult" },
    creditInput: { isFiledOnTime: false },
  };
}

// 현행법 probe 동결값 (1차 standalone·2차 with 1차 prior — 기존 정확 경로)
const prior1: PriorGift = {
  giftDate: "2013-01-01",
  donor: "grandparent",
  isHeir: false,
  giftAmount: 1_000_000_000,
  giftTaxPaid: 0,
  computedTax: 225_000_000, // 1차 ⑦
  giftTaxBase: 950_000_000, // 1차 ⑤
  wasGenerationSkip: true,
  additionalGenerationSkipSurcharge: 67_500_000, // 1차 ⑫
};
const prior2: PriorGift = {
  giftDate: "2020-01-01",
  donor: "grandparent",
  isHeir: false,
  giftAmount: 300_000_000,
  giftTaxPaid: 0,
  computedTax: 340_000_000, // 2차 ⑦ (1차 합산된 값)
  giftTaxBase: 1_250_000_000, // 2차 ⑤ (1차 합산된 값)
  wasGenerationSkip: true,
  additionalGenerationSkipSurcharge: 34_500_000, // 2차 ⑫
};

describe("R-6 무회귀 — 2차(직전=1차 단일, drop-out 없음)", () => {
  const r2 = calcGiftTax(base("2020-01-01", 300_000_000, [prior1]));
  it("⑭=1차⑦ 225M · ⑤_prior=1차⑤ 950M · 결정세액 149.5M (현행 불변)", () => {
    expect(r2.priorGiftCreditDetail?.priorComputedTax).toBe(225_000_000);
    expect(r2.priorGiftCreditDetail?.priorAddedTaxBase).toBe(950_000_000);
    expect(r2.finalTax).toBe(149_500_000);
  });
});

describe("R-6 — 3차(직전=2차 합산회차, 1차 금번 cutoff 탈락 → marginal)", () => {
  const r3 = calcGiftTax(base("2024-01-01", 100_000_000, [prior1, prior2]));

  it("⑦=60M · ⑤=350M (불변)", () => {
    expect(r3.taxBase).toBe(350_000_000);
    expect(r3.computedTax).toBe(60_000_000);
  });

  it("§58 ⑭ 가산재산 산출세액 = 직전⑦ − 그전⑦ = 340M − 225M = 115M (marginal)", () => {
    expect(r3.priorGiftCreditDetail?.priorComputedTax).toBe(115_000_000);
  });

  it("§58 ⑤_prior 가산재산 과표 = 2차 가액 300M(공제 미적용 — 법규과-2208 을설, 종전 안분 262.5M)", () => {
    expect(r3.priorGiftCreditDetail?.priorAddedTaxBase).toBe(300_000_000);
  });

  it("§58 ⑮ 한도 = ⑦ × ⑤_prior/⑤ = 60M × 300/350 = 51,428,571 / ⑯ = min(⑭,⑮) = 51,428,571 (종전 45M)", () => {
    expect(r3.priorGiftCreditDetail?.creditLimit).toBe(51_428_571);
    expect(r3.priorGiftCreditDetail?.priorPaidCredit).toBe(51_428_571);
  });

  // 2016.2.5. 이후 증여 — ⑩ 한도 없음(상증령 §46의3②). 종전 한도식이면 ⑩ 13.5M → ⑫ 4.5M이었다.
  it("§57 ⑩ 한도 없음(2016.2.5. 이후) / ⑪ = ⑨ 34.5M / ⑫ = Max(0, ⑧18M − 34.5M) = 0", () => {
    expect(r3.generationSkipSurchargeDetail?.surchargeCreditLimit).toBeNull();
    expect(r3.generationSkipSurchargeDetail?.priorSurchargeCredit).toBe(34_500_000);
    expect(r3.generationSkipSurchargeDetail?.additionalSurcharge).toBe(0);
    expect(r3.additionalGenerationSkipSurcharge).toBe(0);
  });

  it("결정세액 = ⑬ 60M − ⑯ 51,428,571 = 8,571,429 (신고세액공제 없음 · 종전 15M)", () => {
    expect(r3.totalTaxCredit).toBe(51_428_571);
    expect(r3.finalTax).toBe(8_571_429);
  });
});

/**
 * §57 ⑩ 한도 시행일 경계 — 상증령 §46의3②(2016.2.5. 신설)는 「− 종전에 납부한 할증과세액」만 정하고
 * 한도식이 없다. 2016.2.4. 증여까지는 종전 해석(서면4팀-3707·재산세과-818)의 한도식을 쓴다.
 * R-6 체인을 날짜만 옮긴 것(1차 2005 → 3차 cutoff에서 탈락), 세액 구조는 위와 같다.
 */
describe("§57 ⑩ 한도 — 2016.2.4. 증여는 한도, 2016.2.5. 증여는 한도 없음", () => {
  const shifted = [
    { ...prior1, giftDate: "2005-01-01" },
    { ...prior2, giftDate: "2012-01-01" },
  ];
  const before = calcGiftTax(base("2016-02-04", 100_000_000, shifted));
  const after = calcGiftTax(base("2016-02-05", 100_000_000, shifted));

  // ⑩ = ⑧ 18M × ⑤_prior 300M / ⑤ 350M — ⑤_prior가 §58②와 같은 분자라 함께 바뀜(종전 262.5M → ⑩ 13.5M · ⑫ 4.5M · 19.5M).
  // 421·366·교재와 다름 — 법규과-2208(2026.8.25.) 을설로 대체(사용자 결정 2026-12-11)
  it("2016.2.4.: ⑩ 15,428,571 → ⑪ 15,428,571 → ⑫ 2,571,429 · 결정세액 11,142,858", () => {
    expect(before.generationSkipSurchargeDetail?.surchargeCreditLimit).toBe(15_428_571);
    expect(before.generationSkipSurchargeDetail?.priorSurchargeCredit).toBe(15_428_571);
    expect(before.generationSkipSurchargeDetail?.additionalSurcharge).toBe(2_571_429);
    expect(before.finalTax).toBe(11_142_858);
  });

  it("2016.2.5.: ⑩ 없음 → ⑪ = ⑨ 34.5M → ⑫ 0 · 결정세액 8,571,429 (§58 한도만 바뀜 · 종전 15M)", () => {
    expect(after.generationSkipSurchargeDetail?.surchargeCreditLimit).toBeNull();
    expect(after.generationSkipSurchargeDetail?.priorSurchargeCredit).toBe(34_500_000);
    expect(after.generationSkipSurchargeDetail?.additionalSurcharge).toBe(0);
    expect(after.finalTax).toBe(8_571_429);
  });
});
