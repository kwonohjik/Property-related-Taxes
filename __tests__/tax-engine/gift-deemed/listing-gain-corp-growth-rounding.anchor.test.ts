import { describe, it, expect } from "vitest";
import { calcListingGainGift } from "@/lib/tax-engine/gift-deemed/listing-gain";

/**
 * 「상증령」§31의3⑤ — (순손익액 합계 ÷ 분모월수) × 곱수월수. 월평균을 먼저 절사하라는 규정이 없어
 * 곱한 뒤 1주당 원 미만을 한 번만 절사한다(월평균 선절사는 증여이익을 크게 만든다).
 */
const run = (total: number, denom: number) =>
  calcListingGainGift({
    settlementPerSharePrice: 50_000,
    perShareAcqValue: 10_000,
    perShareCorpGrowth: 0,
    shares: 50_000,
    corpGrowthAuto: {
      totalNetIncomePerShare: total,
      monthsBusinessStartToListingPrevDay: denom,
      monthsAcqToSettlement: 27,
    },
  });

const corpGrowth = (r: ReturnType<typeof run>) =>
  r.breakdown.find((s) => s.label === "1주당 기업가치 실질증가이익")?.amount;

describe("§31의3⑤ 기업가치 실질증가이익 — 중간 절사 없음", () => {
  it("[RD-1] 31,000 ÷ 30 × 27 = 27,900 → 증여이익 605,000,000", () => {
    const r = run(31_000, 30);
    expect(corpGrowth(r)).toBe(27_900);
    expect(r.deemedGiftValue).toBe(605_000_000);
  });
  it("[RD-2] 31,000 ÷ 29 × 27 = 28,862.07 → 1주당 28,862 → 556,900,000", () => {
    const r = run(31_000, 29);
    expect(corpGrowth(r)).toBe(28_862);
    expect(r.deemedGiftValue).toBe(556_900_000);
  });
  it("[RD-3] 결손 −31,000 ÷ 30 × 27 = −27,900 → 3,395,000,000", () => {
    const r = run(-31_000, 30);
    expect(corpGrowth(r)).toBe(-27_900);
    expect(r.deemedGiftValue).toBe(3_395_000_000);
  });
});
