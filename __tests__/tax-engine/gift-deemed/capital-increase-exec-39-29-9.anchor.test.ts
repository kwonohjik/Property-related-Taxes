import { describe, it, expect } from "vitest";
import { calcCapitalIncreaseGift } from "@/lib/tax-engine/gift-deemed/capital-increase";

/**
 * 상증세 집행기준 39-29-9 「고가발행 제3자 직접배정시 증여이익」 — 「상증법」§39①2호 다목·라목 · 「상증령」§29②5호.
 * 증여이익 = (신주 1주당 인수가액 − 증자 후 1주당 평가가액) × 기존주주의 신주미배정수(균등지분 미달 배정수)
 *          × (신주미배정자 등과 특수관계자의 인수주식수 ÷ 제3자 및 균등지분 초과 배정자의 신주인수총수).
 * 이익규모 요건 없음 · 상장은 Max[권리락 후 2개월 평균, 이론적 주가].
 *
 * 39-29-9에는 숫자 사례가 없어 교재 사례6(고가 제3자 직접배정+초과배정)의 숫자를 단건 입력으로 쓴다.
 * 다주주 표 경로는 capital-increase-textbook-case6.anchor.test.ts · capital-increase-case-anchor.test.ts [CI-S39-C6].
 *
 * A법인 100,000주 × 10,000 · 신주 100,000주 × 20,000. 병(40,000)·정(10,000) 미배정.
 * 갑 초과배정 20,000 · 을 제3자 직접배정 30,000 ⇒ 분모 50,000.
 * ㉯ = (10,000×100,000 + 20,000×100,000) ÷ 200,000 = 15,000.
 */

function run(forfeitedShares: number, relatedAcquiredShares: number, extra: { newSharePrice?: number; listedMarketAvg?: number } = {}) {
  return calcCapitalIncreaseGift({
    direction: "high",
    subType: "third_party",
    preIssuePrice: 10_000,
    preIssueShares: 100_000,
    newSharePrice: extra.newSharePrice ?? 20_000,
    issuedShares: 100_000,
    forfeitedShares,
    relatedAcquiredShares,
    ratioDenomShares: 50_000,
    isListed: extra.listedMarketAvg != null,
    listedMarketAvg: extra.listedMarketAvg,
    giftDate: new Date(Date.UTC(2025, 7, 1)),
  });
}

describe("[EX-39-29-9-SINGLE] 집행기준 39-29-9 — 단건 고가 다·라목 (교재 사례6 숫자)", () => {
  it.each([
    ["병 ← 갑", 40_000, 20_000, 80_000_000],
    ["병 ← 을", 40_000, 30_000, 120_000_000],
    ["정 ← 갑", 10_000, 20_000, 20_000_000],
    ["정 ← 을", 10_000, 30_000, 30_000_000],
  ])("%s — 미배정 %i주 × 특수관계자 인수 %i주 ÷ 50,000 → %i", (_label, forfeited, related, expected) => {
    const r = run(forfeited, related);
    expect(r.applied).toBe(true);
    expect(r.deemedGiftValue).toBe(expected);
    expect(r.breakdown.find((s) => s.label === "증자 후 1주당 가액")?.amount).toBe(15_000);
  });

  it("상장 — 종가평균 16,000 > 이론값 15,000 ⇒ Max 16,000 · 병 ← 갑 64,000,000", () => {
    const r = run(40_000, 20_000, { listedMarketAvg: 16_000 });
    expect(r.breakdown.find((s) => s.label === "증자 후 1주당 가액")?.amount).toBe(16_000);
    expect(r.deemedGiftValue).toBe(64_000_000);
  });

  it("상장 — 종가평균 14,000 < 이론값 15,000 ⇒ 이론값 유지 · 80,000,000", () => {
    const r = run(40_000, 20_000, { listedMarketAvg: 14_000 });
    expect(r.breakdown.find((s) => s.label === "증자 후 1주당 가액")?.amount).toBe(15_000);
    expect(r.deemedGiftValue).toBe(80_000_000);
  });

  it("이익규모 요건 없음 — 차이비율 20%(30% 미만)·3억 미만이어도 과세", () => {
    // 인수가 15,100 ⇒ ㉯ 12,550 · (15,100 − 12,550) ÷ 12,550 = 20.3%
    const r = run(40_000, 20_000, { newSharePrice: 15_100 });
    expect(r.applied).toBe(true);
    expect(r.deemedGiftValue).toBe(40_800_000);
  });
});
