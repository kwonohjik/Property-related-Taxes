/**
 * 조특법 특례 2-스트림 경로 ↔ 메인 경로 정합 (2026-12-06 리뷰 결함 2건)
 *
 * 1. 2-스트림 일반 스트림도 메인 STEP 6.5 가산재산 산출세액 보정을 받는다
 *    — 재차증여 탈락(재재산-610) · 증여자 사망 안분(서일46014-11750).
 *    종전: 직전 회차 ⑦ 전체를 §58 공제에 써서 일반분 세액 15,000,000 → 0.
 * 2. 동시증여에서 2-스트림 건도 §53 안분 풀에 들어간다 (상증령 §46①2호).
 *    종전: 2-스트림 건이 상대 건 풀에서 빠져 공제 합계 7,500만(한도 5,000만).
 *
 * 기준값은 같은 일반분을 메인 경로로 계산한 값이다 — 특례 재산이 일반 스트림 세액을 바꾸면 안 된다.
 */

import { describe, it, expect } from "vitest";
import { calcGiftTax } from "@/lib/tax-engine/gift-tax";
import { calcSimultaneousGifts } from "@/lib/tax-engine/gift-simultaneous";
import type {
  GiftDonorRelation,
  GiftTaxInput,
  PriorGift,
} from "@/lib/tax-engine/types/inheritance-gift.types";

function input(
  giftDate: string,
  donor: GiftDonorRelation,
  cash: number,
  priors: PriorGift[],
  startupFund?: number,
): GiftTaxInput {
  const giftItems: GiftTaxInput["giftItems"] = [
    { id: "cash", category: "cash", name: "현금", marketValue: cash, ...(startupFund ? { isSpecialTreatmentAsset: false } : {}) },
  ];
  if (startupFund) {
    giftItems.push({ id: "fund", category: "cash", name: "창업자금", marketValue: startupFund, isSpecialTreatmentAsset: true });
  }
  return {
    giftDate,
    donorRelation: "lineal_ascendant_adult",
    donor,
    giftItems,
    priorGiftsWithin10Years: priors,
    isGenerationSkip: donor === "grandparent",
    isMinorDonee: false,
    deductionInput: { donorRelation: "lineal_ascendant_adult" },
    creditInput: startupFund ? { isFiledOnTime: false, specialTreatment: "startup", specialTreatmentDoneeAge: 30, specialTreatmentDonorAge: 65 } : { isFiledOnTime: false },
  };
}

/** 그 회차를 메인 경로로 계산한 값을 사전증여 행으로 */
function priorOf(
  giftDate: string,
  donor: GiftDonorRelation,
  amount: number,
  priors: PriorGift[],
  extra: Partial<PriorGift> = {},
): PriorGift {
  const r = calcGiftTax(input(giftDate, donor, amount, priors));
  return {
    giftDate,
    donor,
    isHeir: false,
    giftAmount: amount,
    giftTaxPaid: r.finalTax,
    computedTax: r.computedTax,
    giftTaxBase: r.taxBase,
    ...extra,
  };
}

describe("결함 1 — 2-스트림 일반 스트림의 STEP 6.5 가산재산 보정", () => {
  it("재차증여 탈락: 부 2013 10억 · 부 2020 3억 → 2024 부 현금 1억 + 창업자금 5억", () => {
    const p1 = priorOf("2013-01-01", "father", 1_000_000_000, []);
    const p2 = priorOf("2020-01-01", "father", 300_000_000, [p1]);
    const main = calcGiftTax(input("2024-01-01", "father", 100_000_000, [p1, p2]));
    const two = calcGiftTax(input("2024-01-01", "father", 100_000_000, [p1, p2], 500_000_000));

    // ⑤_prior 기대값 교체(2026-12-11): 종전 안분 262,500,000 · 결정세액 15,000,000 — 421·366·교재와 다름 —
    // 법규과-2208(2026.8.25.) 을설로 대체(사용자 결정 2026-12-11). 2차 공제 5천만원을 탈락 1차가 다 받아 2차 가액 3억 그대로.
    expect(main.finalTax).toBe(8_571_429);
    expect(two.ordinaryStreamTax).toBe(8_571_429);
    expect(two.priorGiftCreditDetail?.priorComputedTax).toBe(main.priorGiftCreditDetail?.priorComputedTax);
    expect(two.priorGiftCreditDetail?.priorAddedTaxBase).toBe(300_000_000);
    expect(two.priorGiftCreditDetail?.priorAddedTaxBase).toBe(main.priorGiftCreditDetail?.priorAddedTaxBase);
    expect(two.priorGiftCreditDetail?.priorPaidCredit).toBe(main.priorGiftCreditDetail?.priorPaidCredit);
  });

  it("증여자 사망 안분: 부 2020 2억(2022 사망) · 모 2021 3억 → 2024 모 현금 1억 + 창업자금 5억", () => {
    const pf = priorOf("2020-01-01", "father", 200_000_000, []);
    const pm = priorOf("2021-01-01", "mother", 300_000_000, [pf]);
    const pfDeceased = { ...pf, donorDeceasedDate: "2022-06-01" };
    const main = calcGiftTax(input("2024-01-01", "mother", 100_000_000, [pfDeceased, pm]));
    const two = calcGiftTax(input("2024-01-01", "mother", 100_000_000, [pfDeceased, pm], 500_000_000));

    expect(main.finalTax).toBe(15_000_000);
    expect(two.ordinaryStreamTax).toBe(15_000_000);
    expect(two.priorGiftCreditDetail?.priorComputedTax).toBe(main.priorGiftCreditDetail?.priorComputedTax);
    expect(two.priorGiftCreditDetail?.deceasedExclusion).toBe(true);
    expect(two.priorGiftCreditDetail?.deceasedMarginalNumerator).toBe(300_000_000);
    expect(two.priorGiftCreditDetail?.deceasedMarginalDenominator).toBe(500_000_000);
  });
});

describe("결함 2 — 동시증여 §53 안분 풀에 2-스트림 건 포함", () => {
  it("2024 같은 날 부(창업자금 5억 + 현금 1억) · 조부(현금 1억) — 공제 합계 = 한도 5,000만", () => {
    const father = input("2024-01-01", "father", 100_000_000, [], 500_000_000);
    const grandparent = input("2024-01-01", "grandparent", 100_000_000, []);
    const [f, g] = calcSimultaneousGifts([father, grandparent]);
    const [fPlain, gPlain] = calcSimultaneousGifts([
      input("2024-01-01", "father", 100_000_000, []),
      grandparent,
    ]);

    expect(f.totalDeduction + g.totalDeduction).toBe(50_000_000);
    expect(g.totalDeduction).toBe(25_000_000);
    expect(g.finalTax).toBe(gPlain.finalTax);
    expect(g.finalTax).toBe(9_750_000);
    expect(f.ordinaryStreamTax).toBe(fPlain.finalTax);
  });

  it("2-스트림 결과도 안분 분모용 순 과세가액·미공제분을 내보낸다", () => {
    const r = calcGiftTax(input("2024-01-01", "father", 100_000_000, [], 500_000_000));
    expect(r.netCurrentGiftValue).toBe(100_000_000);
    expect(r.priorUndeductedAmount).toBe(0);
  });
});
