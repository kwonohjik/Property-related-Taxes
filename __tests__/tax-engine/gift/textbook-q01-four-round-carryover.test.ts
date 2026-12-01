/**
 * 교재(회계사 10) 문제 01 「증여세 차감납부세액」 물음 1 — 엔진 출력 ↔ 교재 해답 원단위 anchor.
 *
 * 4회차(2026.3.5. 할머니 현금 / 4.7. 어머니 토지 부담부 / 5.12. 아버지 상가 감정 / 6.2. 배우자 토지).
 * 쟁점: §47③ 부담부증여 채무 객관 입증 인정(시가 350M − 50M = 300M) · §47② 직계존속의 배우자는 동일인(어머니+아버지 합산,
 *       할머니는 별개) · 증여재산공제 한도 5천만은 수증자 기준 → 합산 회차는 «합산 대상이 아닌 그룹의 기공제(15M)»만 차감하고
 *       35M 재계산 · 감정평가수수료 5.5M → 500만 한도(시행령 §20의3③) · §58 납부세액공제 한도 · §69 신고세액공제 3%.
 * 각 회차를 직전 회차들을 prior로 넣어 독립 계산한다(앱 모델 = 금번 1건 + 사전증여 N건).
 * 5.12. 회차의 deductionInput.priorUsedDeduction = 15M — 화면 안내문 «합산 신고 대상이 아닌 동일 그룹에서 10년 내 이미 공제받은 금액».
 */

import { describe, it, expect } from "vitest";
import { calcGiftTax } from "@/lib/tax-engine/gift-tax";
import type { PriorGift } from "@/lib/tax-engine/types/inheritance-gift.types";

const common = {
  isGenerationSkip: false,
  isMinorDonee: false,
  creditInput: { isFiledOnTime: true },
} as const;

const r1 = calcGiftTax({
  ...common,
  giftDate: "2026-03-05",
  donorRelation: "lineal_ascendant_adult",
  donor: "grandparent",
  isGenerationSkip: true,
  giftItems: [{ id: "a", category: "cash", name: "현금", marketValue: 15_000_000 }],
  priorGiftsWithin10Years: [],
  deductionInput: { donorRelation: "lineal_ascendant_adult" },
});
const prior1: PriorGift = {
  giftDate: "2026-03-05",
  donor: "grandparent",
  isHeir: false,
  giftAmount: 15_000_000,
  giftTaxPaid: r1.finalTax,
  computedTax: r1.computedTax,
  giftTaxBase: r1.taxBase,
  wasGenerationSkip: true,
};

const r2 = calcGiftTax({
  ...common,
  giftDate: "2026-04-07",
  donorRelation: "lineal_ascendant_adult",
  donor: "mother",
  giftItems: [
    {
      id: "b",
      category: "real_estate_land",
      name: "토지",
      marketValue: 350_000_000,
      standardPrice: 250_000_000,
      assumedDebtForGift: 50_000_000,
    },
  ],
  priorGiftsWithin10Years: [prior1],
  deductionInput: { donorRelation: "lineal_ascendant_adult", priorUsedDeduction: 15_000_000 },
});
const prior2: PriorGift = {
  giftDate: "2026-04-07",
  donor: "mother",
  isHeir: false,
  giftAmount: 300_000_000,
  giftTaxPaid: r2.finalTax,
  computedTax: r2.computedTax,
  giftTaxBase: r2.taxBase,
};

const r3 = calcGiftTax({
  ...common,
  giftDate: "2026-05-12",
  donorRelation: "lineal_ascendant_adult",
  donor: "father",
  giftItems: [{ id: "c", category: "real_estate_building", name: "상가", appraisedValue: 600_000_000 }],
  priorGiftsWithin10Years: [prior1, prior2],
  deductionInput: { donorRelation: "lineal_ascendant_adult", priorUsedDeduction: 15_000_000 },
  appraisalFee: { realEstateAppraisalFee: 5_500_000 },
});

const r4 = calcGiftTax({
  ...common,
  giftDate: "2026-06-02",
  donorRelation: "spouse",
  donor: "spouse",
  giftItems: [{ id: "d", category: "real_estate_land", name: "토지", marketValue: 700_000_000 }],
  priorGiftsWithin10Years: [prior1, prior2],
  deductionInput: { donorRelation: "spouse" },
});

describe("교재 회계사10 문제01 물음1 — 증여세 4회차 (교재 해답 표)", () => {
  it("3/5 할머니: 과세가액 15M · 공제 15M · 과세표준 0 · 납부 0", () => {
    expect(r1.aggregatedGiftValue).toBe(15_000_000);
    expect(r1.totalDeduction).toBe(15_000_000);
    expect(r1.taxBase).toBe(0);
    expect(r1.finalTax).toBe(0);
  });

  it("4/7 어머니: 과세가액 300M(시가 350M − 채무 50M) · 공제 35M · 과세표준 265M · 산출 43M · 납부 41,710,000", () => {
    expect(r2.debtAssumed).toBe(50_000_000);
    expect(r2.aggregatedGiftValue).toBe(300_000_000);
    expect(r2.totalDeduction).toBe(35_000_000);
    expect(r2.taxBase).toBe(265_000_000);
    expect(r2.computedTax).toBe(43_000_000);
    expect(r2.totalTaxCredit).toBe(1_290_000); // 신고세액공제 3%
    expect(r2.finalTax).toBe(41_710_000);
  });

  it("5/12 아버지: 합산 900M · 공제 35M(할머니분 15M만 기공제) · 수수료 5M · 과세표준 860M · 산출 198M", () => {
    expect(r3.aggregatedGiftValue).toBe(900_000_000);
    expect(r3.totalDeduction).toBe(35_000_000);
    expect(r3.appraisalFeeDeduction).toBe(5_000_000); // 5.5M → 500만 한도
    expect(r3.taxBase).toBe(860_000_000);
    expect(r3.computedTax).toBe(198_000_000);
  });

  it("5/12 기납부세액공제 = Min(43M, 198M × 265/860 = 61,011,627) = 43M · 신고세액공제 4,650,000 · 납부 150,350,000", () => {
    expect(r3.priorGiftCreditDetail?.creditLimit).toBe(61_011_627);
    expect(r3.priorGiftCreditDetail?.priorPaidCredit).toBe(43_000_000);
    expect(r3.totalTaxCredit).toBe(43_000_000 + 4_650_000);
    expect(r3.finalTax).toBe(150_350_000);
  });

  it("6/2 배우자: 과세가액 700M · 공제 600M · 과세표준 100M · 산출 10M · 납부 9,700,000 (직계존속 합산 대상 아님)", () => {
    expect(r4.aggregatedGiftValue).toBe(700_000_000);
    expect(r4.totalDeduction).toBe(600_000_000);
    expect(r4.taxBase).toBe(100_000_000);
    expect(r4.computedTax).toBe(10_000_000);
    expect(r4.finalTax).toBe(9_700_000);
  });
});
