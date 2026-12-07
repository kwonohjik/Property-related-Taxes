/**
 * 단기재상속공제 §30 — 구 §30③ 시기 구분 anchor
 *
 * 2차 상속개시일 2003.1.1.~2019.12.31.: 「재상속분의 재산가액은 전의 상속재산가액에서
 * 전의 상속세 상당액을 차감한 것」(구 상증법 §30③, 법률 제6780호 신설 · 법률 제16846호 부칙 §2로
 * 2020.1.1. 이후 상속개시분부터 현행). 납부 여부·재원과 관계없이 전액 차감(조심2015부0091).
 *
 * 교재 「재상속된 과세가액 계산방법에 대한 개정연혁」 사례:
 *   1차 재산 50억 · 공과금 5억 · 과세가액 45억 · 산출세액 12.9억
 *   2003.1.1. 이후 — 상속재산으로 납부(물납 등)·고유재산으로 납부·미납 모두 공제 ≒ 9.6억
 *   = 12.9억 × (50억 − 12.9억) / 50억 (공제율 100%)
 */
import { describe, it, expect } from "vitest";
import {
  calcShortTermReinheritCredit,
  isShortTermReinheritPre2020Regime,
} from "@/lib/tax-engine/credits/short-term-reinheritance";
import { calcInheritanceTaxCredits } from "@/lib/tax-engine/inheritance-gift-tax-credit";

const PRIOR_TAX = 1_290_000_000;
const PRIOR_ESTATE = 5_000_000_000;

function credit(deathDate: string, assetValue: number, equivalent?: number) {
  return calcShortTermReinheritCredit({
    priorTaxPaid: PRIOR_TAX,
    elapsedYears: 1, // 100%
    currentComputedTax: 10_000_000_000,
    assets: [{ name: "재산", priorValue: assetValue }],
    shortTermReinheritPriorEstateValue: PRIOR_ESTATE,
    currentDeathDate: deathDate,
    priorTaxEquivalent: equivalent,
  });
}

describe("구 §30③ 시기 구분 — 2차 상속개시일", () => {
  it("[P-0] 경계: 2003.1.1.~2019.12.31.만 구법", () => {
    expect(isShortTermReinheritPre2020Regime("2002-12-31")).toBe(false);
    expect(isShortTermReinheritPre2020Regime("2003-01-01")).toBe(true);
    expect(isShortTermReinheritPre2020Regime("2019-12-31")).toBe(true);
    expect(isShortTermReinheritPre2020Regime("2020-01-01")).toBe(false);
    expect(isShortTermReinheritPre2020Regime(undefined)).toBe(false);
  });

  it("[P-1] 교재 — 고유재산으로 납부: 50억 − 12.9억 → 957,180,000 (≒ 9.6억)", () => {
    const r = credit("2015-06-01", 5_000_000_000, 1_290_000_000);
    expect(r.creditAmount).toBe(957_180_000);
    expect(r.pre2020Deduction).toEqual({
      grossValue: 5_000_000_000,
      priorTaxEquivalent: 1_290_000_000,
      netValue: 3_710_000_000,
    });
    expect(r.perAsset).toHaveLength(1);
  });

  it("[P-2] 교재 — 상속재산으로 납부(물납 등): 남은 37.1억만 입력·상당액 0 → 같은 957,180,000", () => {
    expect(credit("2015-06-01", 3_710_000_000, 0).creditAmount).toBe(957_180_000);
  });

  it("[P-3] 2019.12.31. 상속개시 — 구법 차감", () => {
    expect(credit("2019-12-31", 5_000_000_000, 1_290_000_000).creditAmount).toBe(957_180_000);
  });

  it("[P-4] 2020.1.1. 상속개시 — 현행: 상당액을 넣어도 빼지 않음 → 1,290,000,000", () => {
    const r = credit("2020-01-01", 5_000_000_000, 1_290_000_000);
    expect(r.creditAmount).toBe(1_290_000_000);
    expect(r.pre2020Deduction).toBeUndefined();
  });

  it("[P-5] 상당액 > 재상속분 합계 → 차감 후 0, 공제 0", () => {
    const r = credit("2015-06-01", 1_000_000_000, 1_290_000_000);
    expect(r.pre2020Deduction?.netValue).toBe(0);
    expect(r.creditAmount).toBe(0);
  });

  it("[P-6] 재산 여러 건 — 합계에서 한 번 차감 (교재 2020 사례 수치를 2019년 상속개시로)", () => {
    // 440,000,000 × (2,490,000,000 − 213,714,286) / 4,300,000,000 × 80%
    const r = calcShortTermReinheritCredit({
      priorTaxPaid: 440_000_000,
      elapsedYears: 3,
      currentComputedTax: 704_000_000,
      assets: [
        { name: "비상장주식", priorValue: 1_300_000_000 },
        { name: "토지1", priorValue: 700_000_000 },
        { name: "토지2", priorValue: 490_000_000 },
      ],
      shortTermReinheritPriorEstateValue: 4_300_000_000,
      currentDeathDate: "2019-10-10",
      priorTaxEquivalent: 213_714_286,
    });
    // base = floor(440,000,000 × 2,276,285,714 / 4,300,000,000) = 232,922,259
    expect(r.perAsset[0].base).toBe(232_922_259);
    expect(r.creditAmount).toBe(186_337_807);
  });
});

describe("구 §30③ — 오케스트레이터 배선", () => {
  it("[P-7] deathDate·상당액이 엔진에 도달하고 결과 detail에 차감 내역이 실린다", () => {
    const r = calcInheritanceTaxCredits({
      creditInput: {
        isFiledOnTime: false,
        shortTermReinheritPriorDeathDate: "2015-01-01",
        shortTermReinheritTaxPaid: PRIOR_TAX,
        shortTermReinheritPriorEstateValue: PRIOR_ESTATE,
        shortTermReinheritAssets: [{ name: "재산", priorValue: 5_000_000_000 }],
        shortTermReinheritPriorTaxEquivalent: 1_290_000_000,
      },
      computedTax: 10_000_000_000,
      generationSkipSurcharge: 0,
      taxableEstateValue: 50_000_000_000,
      deathDate: "2015-06-01",
    });
    expect(r.shortTermReinheritCredit).toBe(957_180_000);
    expect(r.shortTermReinheritDetail?.pre2020Deduction?.netValue).toBe(3_710_000_000);
  });
});
