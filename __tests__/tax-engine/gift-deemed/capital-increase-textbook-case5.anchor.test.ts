import { describe, it, expect } from "vitest";
import { calcCapitalIncreaseGift } from "@/lib/tax-engine/gift-deemed/capital-increase";
import { calcCapitalIncreaseAllocation } from "@/lib/tax-engine/gift-deemed/capital-increase-allocation";
import type { CapShareholder } from "@/lib/tax-engine/gift-deemed/types";

/**
 * 교재 계산사례 「고가 발행 실권주를 실권처리하는 경우」 — 「상증법」§39①2호 나목 · 「상증령」§29②4호.
 *
 * A법인 100,000주(갑 父 50,000·을 母 10,000·병 子 30,000·소액주주 10,000) · ㉮ 10,000 · 신주 100,000주 · ㉰ 30,000.
 * 병·소액주주 인수 포기 → 실권처리(재배정 없음). 실제 증가 60,000주.
 * ㉯ = (10,000×100,000 + 30,000×60,000) ÷ 160,000 = 17,500 · 차이비율 12,500 ÷ 17,500 = 71.4% ≥ 30%.
 * 증여재산가액 = (㉰ − ㉯) × 포기자의 실권주수 × (특수관계인이 인수한 신주수 ÷ 균등 증자 시 증자주식 총수 100,000).
 * 병 = 갑 187,500,000 + 을 37,500,000 = 225,000,000 · 소액주주 산식상 75,000,000은 특수관계 없어 과세 0.
 *
 * 수증자 합계·증여자별 분할·소액주주 0은 capital-increase-case-anchor.test.ts [CI-S39-C5]가 고정한다.
 * 여기는 교재 「4. 검증내역」 표의 전 칸과 단건 입력의 증여자별 산식이다.
 */

function sh(id: string, preShares: number, subscribed: number, relatedTo: string[]): CapShareholder {
  return { id, name: id, preShares, entitledShares: preShares, subscribedShares: subscribed, reallocatedShares: 0, relatedTo };
}

describe("[CI-S39-C5-VERIFY] 교재 검증내역 표 — 주주별 증자 전 평가·납입대금·증자 후 평가·증감", () => {
  const r = calcCapitalIncreaseAllocation({
    direction: "high",
    preIssuePrice: 10_000,
    newSharePrice: 30_000,
    shareholders: [
      sh("갑", 50_000, 50_000, []),
      sh("을", 10_000, 10_000, []),
      sh("병", 30_000, 0, ["갑", "을"]),
      sh("소액주주", 10_000, 0, []),
    ],
  });

  it("㉯ 17,500 (분모 = 증자 전 100,000 + 실제 증가 60,000)", () => {
    expect(r.perShareAfter).toBe(17_500);
  });

  it.each([
    ["갑", 500_000_000, 1_500_000_000, 1_750_000_000, -250_000_000],
    ["을", 100_000_000, 300_000_000, 350_000_000, -50_000_000],
    ["병", 300_000_000, 0, 525_000_000, 225_000_000],
    ["소액주주", 100_000_000, 0, 175_000_000, 75_000_000],
  ])("%s — %i · %i · %i · %i", (id, preValuation, paidIn, postValuation, delta) => {
    expect(r.byShareholder.find((b) => b.id === id)).toMatchObject({ preValuation, paidIn, postValuation, delta });
  });

  it("합계 — 증자 전 1,000,000,000 + 납입 1,800,000,000 = 증자 후 2,800,000,000", () => {
    const sum = (k: "preValuation" | "paidIn" | "postValuation") => r.byShareholder.reduce((a, b) => a + b[k], 0);
    expect([sum("preValuation"), sum("paidIn"), sum("postValuation")]).toEqual([1_000_000_000, 1_800_000_000, 2_800_000_000]);
    expect(r.reconciliation).toMatchObject({ totalGain: 300_000_000, totalLoss: 300_000_000, balanced: true });
  });
});

describe("[CI-S39-C5-SINGLE] 단건 입력 — 증여자별 산식 (증자 주식수 = 실제 증가 60,000 · 분모 = 균등 증자 100,000)", () => {
  it.each([
    ["병 ← 갑(부)", 30_000, 50_000, 187_500_000],
    ["병 ← 을(모)", 30_000, 10_000, 37_500_000],
    ["병 합산", 30_000, 60_000, 225_000_000],
  ])("%s — 포기자 실권 %i주 × 특수관계인 인수 %i주 → %i", (_label, forfeitedShares, relatedAcquiredShares, expected) => {
    const r = calcCapitalIncreaseGift({
      direction: "high",
      subType: "no_realloc",
      preIssuePrice: 10_000,
      preIssueShares: 100_000,
      newSharePrice: 30_000,
      issuedShares: 60_000,
      forfeitedShares,
      relatedAcquiredShares,
      ratioDenomShares: 100_000,
    });
    expect(r.applied).toBe(true); // 나목 — 차이비율 71.4% ≥ 30%(「상증령」§29②4호 괄호)
    expect(r.deemedGiftValue).toBe(expected);
  });
});
