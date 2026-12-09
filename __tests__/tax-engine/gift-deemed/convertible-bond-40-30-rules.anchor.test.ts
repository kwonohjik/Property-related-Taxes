/**
 * 집행기준 40-30-2 ~ 40-30-6 (전환사채등 주식전환등에 따른 이익) 규칙표 anchor.
 * 근거: 「상증법」§40① · 「상증령」§30①2호·②·⑤1호·2호.
 *
 * 규칙표가 말하는 것 중 기존 anchor(textbook-cases / subcase)가 직접 못 박지 않은 분기만 고정한다.
 *  - 40-30-2  고가 양도: 기준금액 = min(시가 30%, 1억) — 30% 쪽 경계
 *  - 40-30-3  이익 = Min[가 양도차익, 나 (a−b)×c−d] · d = 이자손실분과 취득시 과세이익을 **둘 다** 차감
 *  - 40-30-4  교부받은 주식가액: 상장 = Min(① 종가평균, ② 이론주가) / 비상장 = ② (종가평균 무시) / 라목은 Max
 *  - 40-30-6  차감항목 ① 취득시 과세이익 ② 이자손실분 — 각각 따로도 차감
 *
 * 손계산 공통: 전환 전 1주당 9,000 · 발행주식 1,000,000 · 전환가 5,000 · 증가주식 200,000
 *   이론주가 = (9,000×1,000,000 + 5,000×200,000) ÷ 1,200,000 = 8,333.33… → 8,333
 *   (8,333 − 5,000) × 200,000 = 666,600,000
 */
import { describe, it, expect } from "vitest";
import { calcConvertibleBondGift } from "@/lib/tax-engine/gift-deemed/convertible-bond";

const CONV = {
  caseType: "conversion" as const,
  bondMarketValue: 0,
  preConvPrice: 9_000,
  preConvShares: 1_000_000,
  conversionPrice: 5_000,
  increasedShares: 200_000,
};

describe("집행기준 40-30-2 — 특수관계인에게 고가 양도: 기준 min(시가 30%, 1억)", () => {
  it("시가 1억 · 양도 1.3억 → 차액 3,000만 = 시가 30% 경계 → 과세 30,000,000", () => {
    const r = calcConvertibleBondGift({ caseType: "transfer", bondMarketValue: 100_000_000, transferPrice: 130_000_000 });
    expect(r.applied).toBe(true);
    expect(r.deemedGiftValue).toBe(30_000_000);
  });

  it("양도 129,999,999 → 차액 29,999,999 < 3,000만 → 미과세", () => {
    const r = calcConvertibleBondGift({ caseType: "transfer", bondMarketValue: 100_000_000, transferPrice: 129_999_999 });
    expect(r.applied).toBe(false);
    expect(r.deemedGiftValue).toBe(0);
  });
});

describe("집행기준 40-30-4 — 교부받은 주식가액 (상장 Min / 비상장 이론주가)", () => {
  it("비상장: 종가평균 칸이 채워져 있어도 무시하고 이론주가 8,333 → 666,600,000", () => {
    const r = calcConvertibleBondGift({ ...CONV, isListed: false, listedMarketAvg: 4_000 });
    expect(r.deemedGiftValue).toBe(666_600_000);
  });

  it("상장: 종가평균 8,000 < 이론주가 8,333 → 8,000 → 600,000,000", () => {
    const r = calcConvertibleBondGift({ ...CONV, isListed: true, listedMarketAvg: 8_000 });
    expect(r.deemedGiftValue).toBe(600_000_000);
  });

  it("상장: 종가평균 9,500 > 이론주가 8,333 → 8,333 → 666,600,000", () => {
    const r = calcConvertibleBondGift({ ...CONV, isListed: true, listedMarketAvg: 9_500 });
    expect(r.deemedGiftValue).toBe(666_600_000);
  });

  // 라목(2호 라목): 전환가액 > 교부받은 주식가액 — 이론주가 (13,000×1,000,000 + 20,000×50,000) ÷ 1,050,000 = 13,333
  const REV = {
    caseType: "conversion_reverse" as const,
    bondMarketValue: 0,
    preConvPrice: 13_000,
    preConvShares: 1_000_000,
    conversionPrice: 20_000,
    increasedShares: 50_000,
    relatedPreRatio: { numer: 30, denom: 100 },
  };

  it("라목 상장: 종가평균 15,000 > 이론주가 13,333 → Max = 15,000 → (20,000−15,000)×50,000×30% = 75,000,000", () => {
    const r = calcConvertibleBondGift({ ...REV, isListed: true, listedMarketAvg: 15_000 });
    expect(r.deemedGiftValue).toBe(75_000_000);
  });

  it("라목 상장: 종가평균 12,000 < 이론주가 13,333 → Max = 13,333 → 100,005,000", () => {
    const r = calcConvertibleBondGift({ ...REV, isListed: true, listedMarketAvg: 12_000 });
    expect(r.deemedGiftValue).toBe(100_005_000);
  });

  it("라목 비상장: 종가평균 15,000이 있어도 무시 → 이론주가 13,333 → 100,005,000", () => {
    const r = calcConvertibleBondGift({ ...REV, isListed: false, listedMarketAvg: 15_000 });
    expect(r.deemedGiftValue).toBe(100_005_000);
  });
});

describe("집행기준 40-30-3·40-30-6 — 차감항목과 양도차익 한도", () => {
  it("이자손실분만 차감: 666,600,000 − 165,616,400 = 500,983,600", () => {
    const r = calcConvertibleBondGift({ ...CONV, interestLoss: 165_616_400 });
    expect(r.deemedGiftValue).toBe(500_983_600);
  });

  it("취득시 과세이익만 차감: 666,600,000 − 120,000,000 = 546,600,000", () => {
    const r = calcConvertibleBondGift({ ...CONV, acquisitionGainPrior: 120_000_000 });
    expect(r.deemedGiftValue).toBe(546_600_000);
  });

  it("둘 다 차감: 666,600,000 − 165,616,400 − 120,000,000 = 380,983,600", () => {
    const r = calcConvertibleBondGift({ ...CONV, interestLoss: 165_616_400, acquisitionGainPrior: 120_000_000 });
    expect(r.deemedGiftValue).toBe(380_983_600);
  });

  it("양도차익이 더 크면(500,000,000 > 380,983,600) 한도 미작동 → 380,983,600", () => {
    const r = calcConvertibleBondGift({
      ...CONV,
      interestLoss: 165_616_400,
      acquisitionGainPrior: 120_000_000,
      bondTransferGainForCap: 500_000_000,
    });
    expect(r.deemedGiftValue).toBe(380_983_600);
  });

  it("양도차익이 더 작으면(99,999,999) 그 금액이 상한 → 1억 미만이라 미과세", () => {
    const r = calcConvertibleBondGift({
      ...CONV,
      interestLoss: 165_616_400,
      acquisitionGainPrior: 120_000_000,
      bondTransferGainForCap: 99_999_999,
    });
    expect(r.applied).toBe(false);
    expect(r.deemedGiftValue).toBe(0);
  });
});
