import { describe, it, expect } from "vitest";
import { calcCapitalIncreaseGift } from "@/lib/tax-engine/gift-deemed/capital-increase";
import type { CapitalIncreaseInput } from "@/lib/tax-engine/gift-deemed/gift-deemed-input-types";

/**
 * 교재 계산사례 「신주를 저가발행하여 일부는 재배정하고 일부는 실권처리하는 경우」 — 단건(목별) 해답 원단위 anchor.
 * cap-table 합계(을 175,000,000 · 병 25,000,000)는 `capital-increase-case-anchor.test.ts` [CI-S39-C2]가 고정한다.
 * 여기서는 교재 「증여재산가액 계산내역」의 목별 중간값을 단건 화면 경로로 고정한다.
 *
 * A법인 증자 전 50,000주 · 1주당 30,000 · 2025.7.1. 10,000원에 50,000주 발행 예정 →
 * 갑(30,000주 배정) 전부 포기 → 을에게 10,000주 재배정 · 20,000주 실권처리(실제 발행 30,000주).
 * 갑↔을·병 특수관계(부자) · 소액주주는 특수관계 없음.
 *
 * 1. 재배정분(「상증법」§39①1호 가목 · 「상증령」§29②1호):
 *    ㉯ = (50,000×30,000 + 30,000×10,000) ÷ 80,000 = 22,500 → 을 (22,500−10,000)×10,000 = 125,000,000
 *    (특수관계·30%·3억 요건 없음)
 * 2. 실권처리분(§39①1호 나목 · 「상증령」§29②2호):
 *    균등 ㉯ = (30,000×50,000 + 10,000×50,000) ÷ (50,000+50,000) = 20,000 · (20,000−10,000)/20,000 = 50% ≥ 30%
 *    을 = (20,000−10,000) × 실권 20,000 × 지분비율 25% × (20,000/20,000) = 50,000,000
 *      — 지분비율 = (30,000 − 재배정 10,000) ÷ 80,000: 재배정분 이익을 따로 계산했으므로 차감(교재가 인용한 재산-60, 2010.2.1. — 해석례 원문은 확인 필요)
 *    병 = (20,000−10,000) × 20,000 × 12.5% × (20,000/20,000) = 25,000,000
 * 3. 합계: 을 125,000,000 + 50,000,000 = 175,000,000 · 병 25,000,000 (cap-table [CI-S39-C2]와 일치)
 */
const COMMON = {
  direction: "low",
  preIssuePrice: 30_000,
  preIssueShares: 50_000,
  newSharePrice: 10_000,
  issuedShares: 30_000,
  giftDate: new Date("2025-07-01"),
} as const;

const realloc: CapitalIncreaseInput = { ...COMMON, subType: "forfeited_realloc", forfeitedShares: 10_000 };

const forfeit = (subscriberPostShares: number): CapitalIncreaseInput => ({
  ...COMMON,
  subType: "no_realloc",
  forfeitedShares: 20_000,
  equalIssueShares: 50_000,
  relatedAcquiredShares: 20_000,
  postIssueSubscriberRatio: { numer: subscriberPostShares, denom: 80_000 },
});

describe("[CI-S39-CASE2-SPLIT] 교재 사례2 목별 내역 — 재배정 125M + 실권 50M = 을 175M · 병 25M", () => {
  it("재배정분(가목) — ㉯ 22,500 · 을 125,000,000", () => {
    const r = calcCapitalIncreaseGift(realloc);
    expect(r.applied).toBe(true);
    expect(r.deemedGiftValue).toBe(125_000_000);
  });

  it("실권처리분(나목) 을 — 균등 ㉯ 20,000 · 50% ≥ 30% · 지분비율 (30,000−10,000)/80,000 → 50,000,000", () => {
    const r = calcCapitalIncreaseGift(forfeit(20_000));
    expect(r.applied).toBe(true);
    expect(r.deemedGiftValue).toBe(50_000_000);
  });

  it("실권처리분(나목) 병 — 지분비율 10,000/80,000 → 25,000,000", () => {
    const r = calcCapitalIncreaseGift(forfeit(10_000));
    expect(r.applied).toBe(true);
    expect(r.deemedGiftValue).toBe(25_000_000);
  });

  it("지분비율에서 재배정 주식을 빼지 않으면(30,000/80,000) 75,000,000 — 재배정분과 이중 계산(교재가 배척한 값)", () => {
    expect(calcCapitalIncreaseGift(forfeit(30_000)).deemedGiftValue).toBe(75_000_000);
  });
});
