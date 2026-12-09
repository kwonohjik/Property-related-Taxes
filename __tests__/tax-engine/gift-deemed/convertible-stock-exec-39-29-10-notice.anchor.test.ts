import { describe, it, expect } from "vitest";
import { calcConvertibleStockGift } from "@/lib/tax-engine/gift-deemed/convertible-stock";
import { calcCapitalIncreaseGift } from "@/lib/tax-engine/gift-deemed/capital-increase";
import type { CapitalIncreaseInput } from "@/lib/tax-engine/gift-deemed/types";

/**
 * 집행기준 39-29-10·11 「이익규모 요건：해당없음」 ↔ 엔진(「상증령」§29②6호 → §29②2호·4호 기준금액 준용) 차이 고지.
 * 사용자 결정 2026-12-09 — 세액은 그대로, 기준금액에 걸려 0원이 된 시점이 있을 때만 「확인 필요」 안내.
 *
 * 고가 나목 leg: 증자 전 100,000주 × 10,000 · 인수가 12,000 · 실제 증가 60,000 · 포기자 실권 1,000 ·
 *   특수관계인 인수 1,000 ÷ 균등 증자 100,000.
 *   ㉯ = (10,000×100,000 + 12,000×60,000) ÷ 160,000 = 10,750 · 차액비율 1,250 ÷ 10,750 = 11.6% < 30%
 *   기준금액 적용 전 = 1,250 × 1,000 × 1,000 ÷ 100,000 = 12,500 (< 3억) ⇒ 0원.
 */

const ISSUED = new Date(Date.UTC(2018, 0, 10));
const CONVERTED = new Date(Date.UTC(2020, 5, 1));

function highNoRealloc(newSharePrice: number, giftDate: Date): CapitalIncreaseInput {
  return {
    direction: "high",
    subType: "no_realloc",
    preIssuePrice: 10_000,
    preIssueShares: 100_000,
    newSharePrice,
    issuedShares: 60_000,
    forfeitedShares: 1_000,
    relatedAcquiredShares: 1_000,
    ratioDenomShares: 100_000,
    giftDate,
  };
}

/** 이익 0인 저가 가목 leg — 인수가 = 증자 전 평가액 */
function zeroLeg(giftDate: Date): CapitalIncreaseInput {
  return {
    direction: "low",
    subType: "forfeited_realloc",
    preIssuePrice: 10_000,
    preIssueShares: 100_000,
    newSharePrice: 10_000,
    issuedShares: 100_000,
    forfeitedShares: 10_000,
    giftDate,
  };
}

describe("[CS-39-29-10-ECHO] 단건 증자 — 기준금액에 걸린 이익 echo (세액 불변)", () => {
  it("고가 나목 기준금액 미달 — 0원 · gateBlockedGain 12,500", () => {
    const r = calcCapitalIncreaseGift(highNoRealloc(12_000, CONVERTED));
    expect(r.deemedGiftValue).toBe(0);
    expect(r.exclusionReason).toBe("이익이 기준금액(증자후가 30%·3억) 미만");
    expect(r.thresholdEcho).toEqual({ gain: 0, gateBlockedGain: 12_500 });
  });

  it("고가 나목 30% 충족 — gateBlockedGain 없음", () => {
    // 인수가 20,000 ⇒ ㉯ 13,750 · 차액비율 45%
    const r = calcCapitalIncreaseGift(highNoRealloc(20_000, CONVERTED));
    expect(r.applied).toBe(true);
    expect(r.thresholdEcho).toEqual({ gain: 62_500 });
  });
});

describe("[CS-39-29-10-NOTICE] 전환주식 — 집행기준 39-29-10·11 확인 필요 고지", () => {
  it("전환 시점 leg가 기준금액에 걸림 — 0원 그대로 + 고지(전환 시점 12,500원)", () => {
    const r = calcConvertibleStockGift({
      atConversion: highNoRealloc(12_000, CONVERTED),
      atIssuance: zeroLeg(ISSUED),
    });
    expect(r.deemedGiftValue).toBe(0);
    expect(r.convertibleGateNotice).toContain("집행기준 39-29-10·11");
    expect(r.convertibleGateNotice).toContain("전환 시점 12,500원");
    expect(r.convertibleGateNotice).not.toContain("발행 당시");
  });

  it("발행 당시 leg가 기준금액에 걸림 — 차감 0 그대로 + 고지(발행 당시 12,500원)", () => {
    const r = calcConvertibleStockGift({
      atConversion: highNoRealloc(20_000, CONVERTED),
      atIssuance: highNoRealloc(12_000, ISSUED),
    });
    expect(r.deemedGiftValue).toBe(62_500); // 62,500 − 0 — 세액 불변
    expect(r.convertibleGateNotice).toContain("발행 당시 12,500원");
    expect(r.convertibleGateNotice).not.toContain("전환 시점");
  });

  it("두 시점 모두 기준금액 충족 — 고지 없음", () => {
    const r = calcConvertibleStockGift({
      atConversion: highNoRealloc(20_000, CONVERTED),
      atIssuance: zeroLeg(ISSUED),
    });
    expect(r.deemedGiftValue).toBe(62_500);
    expect(r.convertibleGateNotice).toBeUndefined();
  });

  it("이익 자체가 0인 시점(가목) — 기준금액과 무관하므로 고지 없음", () => {
    const r = calcConvertibleStockGift({ atConversion: zeroLeg(CONVERTED), atIssuance: zeroLeg(ISSUED) });
    expect(r.deemedGiftValue).toBe(0);
    expect(r.convertibleGateNotice).toBeUndefined();
  });
});
