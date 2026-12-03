import { describe, it, expect } from "vitest";
import { calcConvertibleBondGift } from "@/lib/tax-engine/gift-deemed/convertible-bond";
import { evaluateConvertibleBond } from "@/lib/tax-engine/property-valuation";
import type { EstateItem } from "@/lib/tax-engine/types/inheritance-gift.types";

/**
 * 교재 계산사례 「특수관계인으로부터 저가로 취득한 경우」 — 「상증법」§40①1호 가목 · 「상증령」§30②1호 · §58의2②1호 나목.
 * [을]이 부(父) [갑]이 2022.6.30. 지분대로 인수한 A법인 전환사채 10억원(액면가액)을 2023.6.30. 9억1천만원에 취득.
 * 전환사채: 발행 2022.6.30. · 만기 2027.6.30. · 사채발행이율 3%(매년 지급) · 전환청구기간 2023.7.1.~2027.6.29. → 취득일은 전환 불가 기간.
 * 적정할인율 8%(2010.11.5.~ — 엔진 시대표 2011-07-26 행) ≥ 사채발행이율 3% → 「낮은 이자율」은 3%.
 * 교재 해설: 시가 = 원금 PV 862,610,000 + 이자 PV 137,390,000 + 발생이자 30,000,000 = 1,030,000,000
 *   증여재산가액 = 1,030,000,000 − 910,000,000 = 120,000,000 ≥ min(시가×30% 309,000,000, 1억) = 1억 → 과세.
 * 수증자별 기존 anchor: convertible-bond-textbook-cases.test.ts «사례1» (시가를 입력값으로 받는다).
 */

const cb = (p: Partial<EstateItem> = {}): EstateItem => ({
  id: "cb-textbook-1",
  name: "A법인 전환사채",
  category: "convertible_bond",
  cbSecurityType: "convertible_bond",
  cbTradedOnExchange: false,
  cbConvertible: false, // 전환청구기간 2023.7.1. 개시 전
  cbPrincipal: 1_000_000_000,
  cbCouponRate: 3,
  cbMaturityYears: 5,
  cbHasRedemptionPremium: false,
  cbInterestBaseDate: new Date("2022-06-30"),
  cbValuationDate: new Date("2023-06-30"),
  ...p,
});

describe("[CB-ACQ-TEXTBOOK] 시가 평가 — 상증령 §58의2②1호 나목 (전환 불가 기간)", () => {
  it("시가 1,030,000,000 = 발행일 현재가치 1,000,000,000 + 발생이자 30,000,000 (365일)", () => {
    const r = evaluateConvertibleBond(cb());
    expect(r.valuatedAmount).toBe(1_030_000_000);
    expect(r.breakdown.map((b) => [b.label, b.amount])).toEqual([
      ["발행일 현재가치", 1_000_000_000],
      ["(+) 평가기준일까지 발생이자상당액", 30_000_000],
      ["전환사채등 평가액 (1호나목)", 1_030_000_000],
    ]);
  });

  it("교재 현가계수 검산 — 원금 PV 862,610,000 + 이자 PV(연금계수 4.57971) = 발행가액 1,000,000,000 (교재는 이자 PV 137,391,300을 137,390,000으로 표기)", () => {
    const principalPv = (1_000_000_000 * 86_261) / 100_000; // 0.86261
    const couponPv = (30_000_000 * 457_971) / 100_000; // 4.57971
    expect(principalPv).toBe(862_610_000);
    expect(couponPv).toBe(137_391_300);
    expect(Math.round((principalPv + couponPv) / 10_000) * 10_000).toBe(1_000_000_000);
  });

  it("교재 «364/365 ≒ 30,000,000» — 정확히는 29,917,808 (발생이자 일수 364일이면 시가 1,029,917,808)", () => {
    const r = evaluateConvertibleBond(cb({ cbValuationDate: new Date("2023-06-29") }));
    expect(r.valuatedAmount).toBe(1_029_917_808);
    expect(Math.floor((1_000_000_000 * 3 * 364) / (100 * 365))).toBe(29_917_808);
  });
});

describe("[CB-ACQ-TEXTBOOK] 증여재산가액 — 상증법 §40①1호 가목 · 영 §30②1호", () => {
  const run = (acquisitionPrice: number, bondMarketValue = 1_030_000_000) =>
    calcConvertibleBondGift({ caseType: "acquisition", bondMarketValue, acquisitionPrice });

  it("120,000,000 ≥ min(309,000,000, 1억) = 1억 → 과세", () => {
    const r = run(910_000_000);
    expect(r.applied).toBe(true);
    expect(r.deemedGiftValue).toBe(120_000_000);
    expect(r.thresholdEcho).toEqual({ gain: 120_000_000, threshold: 100_000_000 });
  });

  it("평가 → 증여재산가액 연결 — 평가 엔진 시가를 그대로 넣어도 120,000,000", () => {
    const v = evaluateConvertibleBond(cb()).valuatedAmount;
    expect(run(910_000_000, v).deemedGiftValue).toBe(120_000_000);
  });

  it("경계: 이익 100,000,000(취득가 930,000,000) → 「이상」이므로 과세", () => {
    const r = run(930_000_000);
    expect(r.applied).toBe(true);
    expect(r.deemedGiftValue).toBe(100_000_000);
  });

  it("경계 짝: 이익 99,999,999(취득가 930,000,001) → 기준금액 미만 → 미적용", () => {
    const r = run(930_000_001);
    expect(r.applied).toBe(false);
    expect(r.deemedGiftValue).toBe(0);
  });

  it("발생이자를 364일로 평가한 시가 1,029,917,808이면 증여재산가액 119,917,808 (그래도 과세)", () => {
    const r = run(910_000_000, 1_029_917_808);
    expect(r.applied).toBe(true);
    expect(r.deemedGiftValue).toBe(119_917_808);
  });
});
