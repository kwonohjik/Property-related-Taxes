/**
 * 집행기준 58-0-3(납부세액공제 사례)·59-0-1(외국납부세액공제) — 엔진 ↔ 집행기준 원 단위 anchor.
 *
 * 59-0-1: 한도 = 증여세 산출세액 × 외국납부 증여세 과세표준 ÷ 총 증여세 과세표준.
 *   「증여세산출세액」은 §57 세대생략 할증 前 금액이다(§59 「증여세산출세액에서 공제」·§57 「산출세액에 가산」,
 *   §58 ①과 같은 기준). 할증 포함액을 곱하면 세대생략 증여에서 한도가 부풀려진다.
 */
import { describe, it, expect } from "vitest";
import { calcGiftTax } from "@/lib/tax-engine/gift-tax";
import type { GiftTaxInput } from "@/lib/tax-engine/types/inheritance-gift.types";

describe("집행기준 58-0-3 납부세액공제 사례", () => {
  // 2014.1.1. 부→자 아파트 1억(전세보증금 3천만원 인수 → 증여재산가액 7천만원, 산출세액 200만원)
  // 2018.1.1. 부→자 토지 333,600,000
  const input: GiftTaxInput = {
    giftDate: "2018-01-01",
    donorRelation: "lineal_ascendant_adult",
    donor: "father",
    giftItems: [{ id: "g", category: "real_estate_land", name: "토지", marketValue: 333_600_000 }],
    priorGiftsWithin10Years: [
      {
        giftDate: "2014-01-01",
        donor: "father",
        isHeir: false,
        giftAmount: 70_000_000,
        giftTaxPaid: 2_000_000,
        computedTax: 2_000_000,
        giftTaxBase: 20_000_000,
        wasGenerationSkip: false,
      },
    ],
    isGenerationSkip: false,
    isMinorDonee: false,
    deductionInput: { donorRelation: "lineal_ascendant_adult" },
    creditInput: { isFiledOnTime: false },
  };
  const r = calcGiftTax(input);

  it("① 산출세액 = [333,600,000 + 70,000,000 − 50,000,000] × 20% − 10,000,000 = 60,720,000", () => {
    expect(r.taxBase).toBe(353_600_000);
    expect(r.computedTax).toBe(60_720_000);
  });

  it("② 한도 = 60,720,000 × 20,000,000 ÷ 353,600,000 = 3,434,389 / 공제 = Min(2,000,000, 한도) = 2,000,000", () => {
    expect(r.priorGiftCreditDetail?.creditLimit).toBe(3_434_389);
    expect(r.priorGiftCreditDetail?.priorPaidCredit).toBe(2_000_000);
  });
});

describe("집행기준 59-0-1 외국납부세액공제 한도 — 산출세액은 할증 前", () => {
  // 국내 4억 + 국외 2억 = 6억 − 공제 5천만 = 과세표준 5.5억 → 산출세액 1.05억. 국외분 과세표준 2억.
  // 한도 = 105,000,000 × 200,000,000 ÷ 550,000,000 = 38,181,818 (외국세액 1억 > 한도 → 한도만큼 공제)
  const make = (donor: "father" | "grandparent", skip: boolean): GiftTaxInput => ({
    giftDate: "2024-01-01",
    donorRelation: "lineal_ascendant_adult",
    donor,
    giftItems: [
      { id: "d", category: "real_estate_land", name: "국내", marketValue: 400_000_000 },
      { id: "f", category: "real_estate_land", name: "국외", marketValue: 200_000_000 },
    ],
    priorGiftsWithin10Years: [],
    isGenerationSkip: skip,
    isMinorDonee: false,
    deductionInput: { donorRelation: "lineal_ascendant_adult" },
    creditInput: { isFiledOnTime: false, foreignTaxPaid: 100_000_000, foreignGiftTaxBase: 200_000_000 },
  });

  it("세대생략 없음 — 한도 38,181,818", () => {
    const r = calcGiftTax(make("father", false));
    expect(r.taxBase).toBe(550_000_000);
    expect(r.computedTax).toBe(105_000_000);
    expect(r.totalTaxCredit).toBe(38_181_818); // 신고세액공제·사전증여 없음 → 총 세액공제 = 외국납부 공제
  });

  it("세대생략(할증 31,500,000) — 한도 기준은 할증 前 산출세액 → 같은 38,181,818 (할증 포함 시 49,636,363)", () => {
    const r = calcGiftTax(make("grandparent", true));
    expect(r.generationSkipSurcharge).toBe(31_500_000);
    expect(r.totalTaxCredit).toBe(38_181_818); // 신고세액공제·사전증여 없음 → 총 세액공제 = 외국납부 공제
  });
});
