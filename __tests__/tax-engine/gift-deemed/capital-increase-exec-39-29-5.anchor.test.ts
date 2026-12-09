import { describe, it, expect } from "vitest";
import { calcCapitalIncreaseGift } from "@/lib/tax-engine/gift-deemed/capital-increase";
import { calcCapitalIncreaseAllocation } from "@/lib/tax-engine/gift-deemed/capital-increase-allocation";
import type { CapShareholder } from "@/lib/tax-engine/gift-deemed/types";

/**
 * 상증세 집행기준 39-29-5 「저가발행 실권주 미배정 증여이익의 사례」 — 「상증법」§39①1호 나목 · 「상증령」§29②2호.
 *
 * A사 100,000주 · 유상증자일 2008.10.31. · 신주 100,000주 × 10,000.
 * 甲(父) 40,000주 전부 실권 → 실권처리(재배정 없음). 乙(子) 30,000 · 丙(子) 20,000 · 소액주주 10,000 균등 인수.
 * 증자 후 乙 60,000(37.5%) · 丙 40,000(25%) · 합계 160,000.
 *
 *   상장   증자 전 30,000 · ㉮ Min[권리락 후 2개월 평균 18,000, 이론적 권리락 주가 20,000] = 18,000
 *          30% = (18,000 − 10,000) ÷ 18,000 = 44.4%
 *          乙 (18,000 − 10,000) × 40,000 × 37.5% × 40,000/40,000 = 120,000,000 · 丙 × 25% = 80,000,000
 *   비상장 증자 전 40,000 · ㉮ (40,000×100,000 + 10,000×100,000) ÷ 200,000 = 25,000
 *          30% = 60% · 乙 225,000,000 · 丙 150,000,000
 *
 * 이론적 권리락 주가의 수량은 「균등하게 증자하는 경우의 증가주식수」 100,000이다(§29②2호 가목).
 * 집행기준 본문의 상장 산식 분자 「10,000원 × 10,000주」는 오기다 — 100,000주여야 표의 결과 20,000이 나온다.
 * 같은 사례 표의 丙 증자전 주식수 「20,0000」도 20,000의 오기다(지분율 20%·합계 100,000).
 */

const GIFT_DATE = new Date(Date.UTC(2008, 9, 31));

function single(listed: boolean, subscriberPostShares: number) {
  return calcCapitalIncreaseGift({
    direction: "low",
    subType: "no_realloc",
    preIssuePrice: listed ? 30_000 : 40_000,
    preIssueShares: 100_000,
    newSharePrice: 10_000,
    issuedShares: 60_000, // 실제 증가분(실권 40,000 소멸)
    equalIssueShares: 100_000, // §29②2호 가목 — 균등 증자 가정
    forfeitedShares: 40_000,
    relatedAcquiredShares: 40_000, // 신주인수자(乙·丙)의 특수관계인 甲의 실권주수
    postIssueSubscriberRatio: { numer: subscriberPostShares, denom: 160_000 },
    isListed: listed,
    listedMarketAvg: listed ? 18_000 : undefined,
    giftDate: GIFT_DATE,
  });
}

describe("[EX-39-29-5-SINGLE] 집행기준 39-29-5 — 단건 저가 나목", () => {
  it.each([
    ["상장", true, "乙", 60_000, 120_000_000],
    ["상장", true, "丙", 40_000, 80_000_000],
    ["비상장", false, "乙", 60_000, 225_000_000],
    ["비상장", false, "丙", 40_000, 150_000_000],
  ])("%s %s — 증자 후 %s주 → %i", (_kind, listed, _who, postShares, expected) => {
    const r = single(listed, postShares);
    expect(r.applied).toBe(true);
    expect(r.deemedGiftValue).toBe(expected);
  });

  it("상장 — ㉮ = Min[18,000, 이론값 20,000] (「상증령」§29②2호 가목 단서)", () => {
    const steps = single(true, 60_000).breakdown;
    expect(steps.find((s) => s.label === "증자 후 1주당 가액 (산식 이론값)")?.amount).toBe(20_000);
    expect(steps.find((s) => s.label === "증자 후 1주당 가액")?.amount).toBe(18_000);
  });

  it("비상장 — ㉮ 25,000 (분모 = 증자 전 100,000 + 균등 증자 100,000)", () => {
    expect(single(false, 60_000).breakdown.find((s) => s.label === "증자 후 1주당 가액")?.amount).toBe(25_000);
  });
});

function sh(id: string, preShares: number, subscribed: number, relatedTo: string[]): CapShareholder {
  return { id, name: id, preShares, entitledShares: preShares, subscribedShares: subscribed, reallocatedShares: 0, relatedTo };
}

describe("[EX-39-29-5-CAPTABLE] 집행기준 39-29-5 — 주주표 · 비상장", () => {
  const r = calcCapitalIncreaseAllocation({
    direction: "low",
    preIssuePrice: 40_000,
    newSharePrice: 10_000,
    giftDate: GIFT_DATE,
    shareholders: [
      sh("甲", 40_000, 0, ["乙", "丙"]),
      sh("乙", 30_000, 30_000, ["甲"]),
      sh("丙", 20_000, 20_000, ["甲"]),
      sh("소액주주", 10_000, 10_000, []),
    ],
  });

  it("乙 ← 甲 225,000,000 · 丙 ← 甲 150,000,000 · 소액주주 특수관계 없음 → 0", () => {
    expect(r.splits.map((s) => [s.beneficiaryId, s.donorId, s.value])).toEqual([
      ["乙", "甲", 225_000_000],
      ["丙", "甲", 150_000_000],
      ["소액주주", "甲", 0],
    ]);
    expect(r.reconciliation).toMatchObject({ totalGain: 450_000_000, totalLoss: 450_000_000, balanced: true });
  });
});
