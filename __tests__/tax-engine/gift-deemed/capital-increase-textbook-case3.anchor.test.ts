import { describe, it, expect } from "vitest";
import { calcCapitalIncreaseAllocation } from "@/lib/tax-engine/gift-deemed/capital-increase-allocation";
import type { CapShareholder } from "@/lib/tax-engine/gift-deemed/types";

/**
 * 교재 계산사례 「저가 발행 실권주를 제3자 배정 및 주주에게 초과배정하는 경우」 — 증여자 분할·검증내역 표 anchor.
 * 「상증법」§39①1호 다목·라목(특수관계 문언 없음) · 「상증령」§29②1호(기준금액 없음).
 * 수증자별 합계는 capital-increase-case-anchor.test.ts [CI-S39-C3].
 *
 * A법인 100,000주 · 1주당 30,000 · 2025.8.1. 신주 100,000주 × 10,000.
 * 갑 60,000주 포기 → 을 20,000주 초과배정 · 병(주주 아님) 40,000주 직접배정.
 * 손계산: ㉯ (30,000×100,000 + 10,000×100,000) ÷ 200,000 = 20,000
 *   을 (20,000−10,000)×20,000 = 200,000,000 · 병 (20,000−10,000)×40,000 = 400,000,000 (증여자 갑).
 */

function sh(
  id: string,
  preShares: number,
  entitledShares: number,
  subscribedShares: number,
  reallocatedShares: number,
  relatedTo: string[],
): CapShareholder {
  return { id, name: id, preShares, entitledShares, subscribedShares, reallocatedShares, relatedTo };
}

function run(related: boolean) {
  return calcCapitalIncreaseAllocation({
    direction: "low",
    preIssuePrice: 30_000,
    newSharePrice: 10_000,
    giftDate: new Date(Date.UTC(2025, 7, 1)),
    shareholders: [
      sh("갑", 60_000, 60_000, 0, 0, related ? ["을", "병"] : []),
      sh("을", 30_000, 30_000, 50_000, 20_000, related ? ["갑"] : []),
      sh("병", 0, 0, 40_000, 40_000, related ? ["갑"] : []),
      sh("소액주주", 10_000, 10_000, 10_000, 0, []),
    ],
  });
}

describe.each([
  ["특수관계 있음", true],
  ["특수관계 없음", false],
])("[CI-S39-C3-TABLE] 교재 사례3 저가 초과배정+제3자 직접배정 — %s", (_label, related) => {
  const r = run(related);

  it("증여자 분할 — 갑 → 을 200,000,000 · 갑 → 병 400,000,000, 그 밖의 분할 없음", () => {
    expect(r.perShareAfter).toBe(20_000);
    expect(r.splits.filter((s) => s.value !== 0).map((s) => [s.donorId, s.beneficiaryId, s.value])).toEqual([
      ["갑", "을", 200_000_000],
      ["갑", "병", 400_000_000],
    ]);
  });

  it("검증내역 표 — 증자 전 평가 · 납입대금 · 증자 후 평가 · 증감", () => {
    expect(r.byShareholder.map((b) => [b.name, b.preValuation, b.paidIn, b.postValuation, b.delta])).toEqual([
      ["갑", 1_800_000_000, 0, 1_200_000_000, -600_000_000],
      ["을", 900_000_000, 500_000_000, 1_600_000_000, 200_000_000],
      ["병", 0, 400_000_000, 800_000_000, 400_000_000],
      ["소액주주", 300_000_000, 100_000_000, 400_000_000, 0],
    ]);
  });

  it("검증내역 합계 행 — 3,000,000,000 · 1,000,000,000 · 4,000,000,000 · 0", () => {
    const sum = (pick: (b: (typeof r.byShareholder)[number]) => number) => r.byShareholder.reduce((a, b) => a + pick(b), 0);
    expect(sum((b) => b.preValuation)).toBe(3_000_000_000);
    expect(sum((b) => b.paidIn)).toBe(1_000_000_000);
    expect(sum((b) => b.postValuation)).toBe(4_000_000_000);
    expect(sum((b) => b.delta)).toBe(0);
    expect(r.reconciliation).toEqual({ totalGain: 600_000_000, totalLoss: 600_000_000, balanced: true });
  });
});
