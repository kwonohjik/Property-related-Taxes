import { describe, it, expect } from "vitest";
import { calcCapitalIncreaseAllocation } from "@/lib/tax-engine/gift-deemed/capital-increase-allocation";
import type { CapShareholder } from "@/lib/tax-engine/gift-deemed/types";

/**
 * 교재 계산사례 「고가 발행한 신주를 제3자 직접배정 및 주주에게 초과배정한 경우」 — 증여자 분할·검증내역 표 anchor.
 * 「상증법」§39①2호 다목·라목 · 「상증령」§29②3호 — 신주 인수 포기자와 인수자가 특수관계이면 시가·인수가액 차액비율·3억원 요건 불문 과세.
 * 수증자별 합계는 capital-increase-case-anchor.test.ts [CI-S39-C6].
 *
 * A법인 100,000주 · 1주당 10,000 · 신주 100,000주 × 20,000. 병(40,000주)·정(10,000주) 신주 인수 포기.
 * 갑(父) 50,000주 균등 인수 + 초과배정 20,000주 · 을(母) 주주 아님 · 제3자 직접배정 30,000주.
 * 손계산: ㉯ (10,000×100,000 + 20,000×100,000) ÷ 200,000 = 15,000
 *   병 (20,000−15,000)×40,000 = 200,000,000 = 갑 ×20,000/50,000 80,000,000 + 을 ×30,000/50,000 120,000,000
 *   정 (20,000−15,000)×10,000 =  50,000,000 = 갑 20,000,000 + 을 30,000,000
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
    direction: "high",
    preIssuePrice: 10_000,
    newSharePrice: 20_000,
    giftDate: new Date(Date.UTC(2025, 7, 1)),
    shareholders: [
      sh("갑", 50_000, 50_000, 70_000, 20_000, []),
      sh("을", 0, 0, 30_000, 30_000, []),
      sh("병", 40_000, 40_000, 0, 0, related ? ["갑", "을"] : []),
      sh("정", 10_000, 10_000, 0, 0, related ? ["갑", "을"] : []),
    ],
  });
}

describe("[CI-S39-C6-TABLE] 교재 사례6 고가 제3자 직접배정+초과배정 — 특수관계 있음", () => {
  const r = run(true);

  it("증여자 분할 — 병 ← 갑 80,000,000 · 을 120,000,000 / 정 ← 갑 20,000,000 · 을 30,000,000", () => {
    expect(r.perShareAfter).toBe(15_000);
    expect(r.splits.filter((s) => s.value !== 0).map((s) => [s.beneficiaryId, s.donorId, s.value])).toEqual([
      ["병", "갑", 80_000_000],
      ["병", "을", 120_000_000],
      ["정", "갑", 20_000_000],
      ["정", "을", 30_000_000],
    ]);
  });

  it("검증내역 표 — 증자 전 평가 · 납입대금 · 증자 후 평가 · 증감", () => {
    expect(r.byShareholder.map((b) => [b.name, b.preValuation, b.paidIn, b.postValuation, b.delta])).toEqual([
      ["갑", 500_000_000, 1_400_000_000, 1_800_000_000, -100_000_000],
      ["을", 0, 600_000_000, 450_000_000, -150_000_000],
      ["병", 400_000_000, 0, 600_000_000, 200_000_000],
      ["정", 100_000_000, 0, 150_000_000, 50_000_000],
    ]);
  });

  it("검증내역 합계 행 — 1,000,000,000 · 2,000,000,000 · 3,000,000,000 · 0", () => {
    const sum = (pick: (b: (typeof r.byShareholder)[number]) => number) => r.byShareholder.reduce((a, b) => a + pick(b), 0);
    expect(sum((b) => b.preValuation)).toBe(1_000_000_000);
    expect(sum((b) => b.paidIn)).toBe(2_000_000_000);
    expect(sum((b) => b.postValuation)).toBe(3_000_000_000);
    expect(sum((b) => b.delta)).toBe(0);
    expect(r.reconciliation).toEqual({ totalGain: 250_000_000, totalLoss: 250_000_000, balanced: true });
  });
});

describe("[CI-S39-C6-TABLE] 특수관계 없음 — 고가는 §39①2호 특수관계 요건 불충족 → 과세 0 (검증내역은 보존)", () => {
  const r = run(false);

  it("수증자 병·정 과세 0 · 검증내역 증감은 그대로", () => {
    expect(r.perBeneficiary.filter((b) => b.total > 0)).toEqual([]);
    expect(r.byShareholder.map((b) => b.delta)).toEqual([-100_000_000, -150_000_000, 200_000_000, 50_000_000]);
  });
});
