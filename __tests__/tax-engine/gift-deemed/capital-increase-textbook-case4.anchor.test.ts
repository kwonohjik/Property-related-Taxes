import { describe, it, expect } from "vitest";
import { calcCapitalIncreaseGift } from "@/lib/tax-engine/gift-deemed/capital-increase";
import { calcCapitalIncreaseAllocation } from "@/lib/tax-engine/gift-deemed/capital-increase-allocation";
import type { CapShareholder } from "@/lib/tax-engine/gift-deemed/types";

/**
 * 교재 계산사례 「고가발행 실권주를 재배정하는 경우」 — 「상증법」§39①2호 가목 · 「상증령」§29②3호.
 *
 * A법인 100,000주(갑 父 50,000·을 母 10,000·병 子 30,000·정 子 10,000) · ㉮ 10,000 · 신주 100,000주 · ㉰ 30,000.
 * 병·정 실권 40,000주 → 갑 30,000주·을 10,000주 재배정.
 * ㉯ = (10,000×100,000 + 30,000×100,000) ÷ 200,000 = 20,000.
 * 증여재산가액 = (㉰ − ㉯) × 포기자의 실권주수 × (특수관계인이 인수한 실권주수 ÷ 실권주 총수 40,000).
 *
 * 수증자 합계·증여자별 분할은 capital-increase-case-anchor.test.ts [CI-S39-C4]가 고정한다.
 * 여기는 교재 「4. 검증내역」 표의 전 칸과 단건 입력의 증여자별 산식 6줄이다.
 */

function sh(id: string, preShares: number, subscribed: number, realloc: number, relatedTo: string[]): CapShareholder {
  return { id, name: id, preShares, entitledShares: preShares, subscribedShares: subscribed, reallocatedShares: realloc, relatedTo };
}

describe("[CI-S39-C4-VERIFY] 교재 검증내역 표 — 주주별 증자 전 평가·납입대금·증자 후 평가·증감", () => {
  const r = calcCapitalIncreaseAllocation({
    direction: "high",
    preIssuePrice: 10_000,
    newSharePrice: 30_000,
    shareholders: [
      sh("갑", 50_000, 80_000, 30_000, []),
      sh("을", 10_000, 20_000, 10_000, []),
      sh("병", 30_000, 0, 0, ["갑", "을"]),
      sh("정", 10_000, 0, 0, ["갑", "을"]),
    ],
  });

  it.each([
    ["갑", 500_000_000, 2_400_000_000, 2_600_000_000, -300_000_000],
    ["을", 100_000_000, 600_000_000, 600_000_000, -100_000_000],
    ["병", 300_000_000, 0, 600_000_000, 300_000_000],
    ["정", 100_000_000, 0, 200_000_000, 100_000_000],
  ])("%s — %i · %i · %i · %i", (id, preValuation, paidIn, postValuation, delta) => {
    expect(r.byShareholder.find((b) => b.id === id)).toMatchObject({ preValuation, paidIn, postValuation, delta });
  });

  it("합계 — 증자 전 1,000,000,000 + 납입 3,000,000,000 = 증자 후 4,000,000,000", () => {
    const sum = (k: "preValuation" | "paidIn" | "postValuation") => r.byShareholder.reduce((a, b) => a + b[k], 0);
    expect([sum("preValuation"), sum("paidIn"), sum("postValuation")]).toEqual([1_000_000_000, 3_000_000_000, 4_000_000_000]);
    expect(r.reconciliation).toMatchObject({ totalGain: 400_000_000, totalLoss: 400_000_000, balanced: true });
  });
});

describe("[CI-S39-C4-SINGLE] 단건 입력 — 증여자별 산식 (분모 = 실권주 총수 40,000)", () => {
  it.each([
    ["병 ← 갑(부)", 30_000, 30_000, 225_000_000],
    ["병 ← 을(모)", 30_000, 10_000, 75_000_000],
    ["병 합산", 30_000, 40_000, 300_000_000],
    ["정 ← 갑(부)", 10_000, 30_000, 75_000_000],
    ["정 ← 을(모)", 10_000, 10_000, 25_000_000],
    ["정 합산", 10_000, 40_000, 100_000_000],
  ])("%s — 포기자 실권 %i주 × 특수관계인 인수 %i주 → %i", (_label, forfeitedShares, relatedAcquiredShares, expected) => {
    const r = calcCapitalIncreaseGift({
      direction: "high",
      subType: "forfeited_realloc",
      preIssuePrice: 10_000,
      preIssueShares: 100_000,
      newSharePrice: 30_000,
      issuedShares: 100_000,
      forfeitedShares,
      relatedAcquiredShares,
      ratioDenomShares: 40_000,
    });
    expect(r.applied).toBe(true); // 가목 — 30%·3억 기준금액 없음(정 25,000,000도 과세)
    expect(r.deemedGiftValue).toBe(expected);
  });
});
