/**
 * anchor: §41의2 소득세 상당액 — 35% 구간 원 미만 절사는 정수 연산(`applyRate`)이다.
 *
 * `Math.floor(x * 0.35)`는 0.35의 double이 참값보다 작아, 곱이 정수여야 하는 금액에서 1원 모자란다
 * (90,000 × 0.35 = 31,499.999… → 31,499). 율표(시행규칙 §10의3①)와 종합과세(소득세법 §55) 두 경로가 대상.
 */
import { describe, it, expect } from "vitest";
import {
  applyExcessDividendRateTable,
  EXCESS_DIVIDEND_RATE_TABLE_4BRACKET,
  EXCESS_DIVIDEND_RATE_TABLE_5BRACKET,
  EXCESS_DIVIDEND_RATE_TABLE_6BRACKET,
  EXCESS_DIVIDEND_RATE_TABLE_7BRACKET,
  EXCESS_DIVIDEND_RATE_TABLE_7BRACKET_2021,
} from "@/lib/tax-engine/data/gift-deemed-rates";
import { calcExcessDividendGift } from "@/lib/tax-engine/gift-deemed/excess-dividend";
import type { ExcessDividendInput } from "@/lib/tax-engine/gift-deemed/types";

/** 최대주주 50%(배당 0) · 특수관계인 50% → 초과배당금액 = 실수령 ÷ 2 */
const run = (date: string, excess: number, extra: Partial<ExcessDividendInput> = {}) =>
  calcExcessDividendGift({
    shareholders: [
      { id: "m", role: "major_shareholder", ownershipRatio: { numer: 1, denom: 2 }, actualDividend: 0 },
      { id: "r", role: "related_party", ownershipRatio: { numer: 1, denom: 2 }, actualDividend: excess * 2 },
    ],
    dividendDate: new Date(date),
    incomeTaxMode: "undetermined",
    giftTaxContext: { donorRelationship: "lineal_ascendant_adult", isGenerationSkip: false },
    ...extra,
  });

describe("율표 35% 구간 (8,800만 초과 1.5억 이하)", () => {
  it.each([
    ["2016(4구간)", EXCESS_DIVIDEND_RATE_TABLE_4BRACKET, 15_900_000],
    ["2017(5구간)", EXCESS_DIVIDEND_RATE_TABLE_5BRACKET, 15_900_000],
    ["2018(6구간)", EXCESS_DIVIDEND_RATE_TABLE_6BRACKET, 15_900_000],
    ["2021.3.16.(7구간)", EXCESS_DIVIDEND_RATE_TABLE_7BRACKET_2021, 15_900_000],
    ["2024.3.22.(7구간)", EXCESS_DIVIDEND_RATE_TABLE_7BRACKET, 15_360_000],
  ])("%s: 1만원 단위 전 금액이 기저세액 + 초과액 × 35/100 과 같다", (_label, table, base) => {
    const wrong: number[] = [];
    for (let amount = 88_010_000; amount <= 150_000_000; amount += 10_000) {
      if (applyExcessDividendRateTable(amount, table) !== base + ((amount - 88_000_000) * 35) / 100) wrong.push(amount);
    }
    expect(wrong).toEqual([]);
    expect(applyExcessDividendRateTable(88_090_000, table)).toBe(base + 31_500);
  });

  it("2022 배당 88,090,000 → 소득세 상당액 15,931,500 · 증여재산가액 72,158,500", () => {
    const r = run("2022-06-01", 88_090_000);
    expect(r.excessDividendDetail?.incomeTaxEquivalent).toBe(15_931_500);
    expect(r.deemedGiftValue).toBe(72_158_500);
  });

  it("2020 배당 + 10년 사전증여 10억 → 공제 15,931,500 · 납부 14,304,500", () => {
    const r = run("2020-06-01", 88_090_000, {
      giftTaxContext: {
        donorRelationship: "lineal_ascendant_adult",
        isGenerationSkip: false,
        priorGifts: [{ giftDate: "2015-01-01", giftAmount: 1_000_000_000, giftTaxBase: 950_000_000, computedTax: 225_000_000 }],
      },
    });
    expect(r.excessDividendDetail?.legacyCredit).toMatchObject({
      grossGiftTax: 30_236_000,
      legacyCreditAmount: 15_931_500,
      finalTax: 14_304_500,
    });
  });
});

describe("종합과세 §55 35% 구간", () => {
  const comprehensive = (base: number, excluding: number) =>
    run("2022-06-01", base - excluding, {
      incomeTaxMode: "comprehensive",
      comprehensiveTaxBase: base,
      comprehensiveTaxBaseExcluding: excluding,
    }).excessDividendDetail!;

  it("ⓐ가 35% 구간: 15,931,500 − 1,920,000 = 14,011,500", () => {
    const d = comprehensive(88_090_000, 20_000_000);
    expect(d.comprehensiveMaxDetail).toMatchObject({ taxA: 15_931_500, taxB: 1_920_000 });
    expect(d.incomeTaxEquivalent).toBe(14_011_500);
  });

  it("ⓑ가 35% 구간: 94,600,000 − 15,903,500 = 78,696,500", () => {
    const d = comprehensive(300_000_000, 88_010_000);
    expect(d.comprehensiveMaxDetail).toMatchObject({ taxA: 94_600_000, taxB: 15_903_500 });
    expect(d.incomeTaxEquivalent).toBe(78_696_500);
  });
});
