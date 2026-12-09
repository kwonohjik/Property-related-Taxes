import { describe, it, expect } from "vitest";
import { calcCapitalIncreaseGift } from "@/lib/tax-engine/gift-deemed/capital-increase";
import { calcCapitalIncreaseAllocation } from "@/lib/tax-engine/gift-deemed/capital-increase-allocation";
import type { CapShareholder } from "@/lib/tax-engine/gift-deemed/types";

// 집행기준 39-29-3 「저가발행 실권주 재배정 증여이익 계산사례」 원단위 anchor.
// A사 발행주식 20,000주(액면 5,000) · 2008.10.31. 유상증자 20,000주 × 인수가 10,000원 ·
// 甲(10,000주 배정)이 전부 실권 → 乙이 실권주 10,000주를 모두 인수(재배정, 「상증령」§29②1호 가목).
// 증자 전 1주당 평가: 상장 20,000(권리락일 전 2개월 종가평균) · 비상장 15,000(보충적 평가).
// 증자 후 1주당 평가: 상장 min[① 18,000(권리락일 후 2개월 종가평균), ② 이론적 권리락 주가 15,000] = 15,000 ·
//   비상장 ② 12,500.  교재 답: 상장 乙 50,000,000 · 비상장 乙 25,000,000.

const GIFT_DATE = new Date("2008-10-31");

const single = {
  direction: "low" as const,
  subType: "forfeited_realloc" as const,
  newSharePrice: 10_000,
  preIssueShares: 20_000,
  issuedShares: 20_000,
  forfeitedShares: 10_000,
  giftDate: GIFT_DATE,
};

function sh(id: string, pre: number, sub: number, re: number, rel: string[]): CapShareholder {
  return { id, name: id, preShares: pre, entitledShares: pre, subscribedShares: sub, reallocatedShares: re, relatedTo: rel };
}
const table = (rel: string[]) => [
  sh("甲", 10_000, 0, 0, rel),
  sh("乙", 5_000, 15_000, 10_000, rel),
  sh("丙", 2_000, 2_000, 0, []),
  sh("소액주주", 3_000, 3_000, 0, []),
];

describe("[CI-S39-29-3] 집행기준 39-29-3 — 단건(재배정 가목)", () => {
  it("비상장 — (12,500 − 10,000) × 10,000주 = 25,000,000", () => {
    const r = calcCapitalIncreaseGift({ ...single, preIssuePrice: 15_000 });
    expect(r.deemedGiftValue).toBe(25_000_000);
    expect(r.breakdown.find((b) => b.label === "증자 후 1주당 가액")?.amount).toBe(12_500);
  });
  it("상장 — Min[① 18,000, ② 15,000] = 15,000 → (15,000 − 10,000) × 10,000주 = 50,000,000", () => {
    const r = calcCapitalIncreaseGift({ ...single, preIssuePrice: 20_000, isListed: true, listedMarketAvg: 18_000 });
    expect(r.deemedGiftValue).toBe(50_000_000);
    expect(r.breakdown.find((b) => b.label === "증자 후 1주당 가액")?.amount).toBe(15_000);
  });
  it("경계 짝 — ①이 ②보다 작으면 ①(14,000) → 40,000,000", () => {
    const r = calcCapitalIncreaseGift({ ...single, preIssuePrice: 20_000, isListed: true, listedMarketAvg: 14_000 });
    expect(r.deemedGiftValue).toBe(40_000_000);
  });
});

describe("[CI-S39-29-3] 집행기준 39-29-3 — cap-table(주주 4인 표)", () => {
  const run = (pre: number, listed: boolean, rel: string[]) =>
    calcCapitalIncreaseAllocation({
      direction: "low", preIssuePrice: pre, newSharePrice: 10_000, shareholders: table(rel), isListed: listed, giftDate: GIFT_DATE,
    });
  const total = (r: ReturnType<typeof run>, id: string) => r.perBeneficiary.find((b) => b.beneficiaryId === id)?.total;

  it("비상장 — 증자 후 12,500 · 乙 25,000,000 · 甲 −25,000,000 · 丙·소액주주 0", () => {
    const r = run(15_000, false, ["乙"]);
    expect(r.perShareAfter).toBe(12_500);
    expect(total(r, "乙")).toBe(25_000_000);
    expect(r.byShareholder.map((b) => b.delta)).toEqual([-25_000_000, 25_000_000, 0, 0]);
    expect(r.reconciliation.balanced).toBe(true);
  });
  it("상장 — 증자 후 15,000 · 乙 50,000,000 · 甲 −50,000,000", () => {
    const r = run(20_000, true, ["乙"]);
    expect(r.perShareAfter).toBe(15_000);
    expect(total(r, "乙")).toBe(50_000_000);
    expect(r.byShareholder.map((b) => b.delta)).toEqual([-50_000_000, 50_000_000, 0, 0]);
  });
});
