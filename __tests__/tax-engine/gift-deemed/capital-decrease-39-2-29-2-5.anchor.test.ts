import { describe, it, expect } from "vitest";
import { calcCapitalDecreaseGift } from "@/lib/tax-engine/gift-deemed/capital-decrease";
import type { CapitalDecreaseInput } from "@/lib/tax-engine/gift-deemed/types";

/**
 * 집행기준 39의2-29의2-5 「감자에 따른 증여이익의 계산사례」 원단위 anchor.
 * 「상증법」§39의2①1호 · 「상증령」§29의2①1호 — 저가소각(무상감자).
 *
 * A사 2,000주(액면 5,000원) · 감자주식 1주당 평가액 15,000원 · 乙 500주를 무상(대가 0)으로 감자.
 * 감자 전: 甲(父) 1,200주 60% · 乙(子) 500주 25% · 丙(子) 300주 15%. 감자 후: 甲 80% · 丙 20% (1,500주).
 * 乙의 특수관계인 대주주 = 甲·丙 모두 해당. 30%Rule: (15,000−0)/15,000 = 100% ≥ 30% → 충족.
 * 교재 답: 甲 (15,000−0)×500주×80%×500/500 = 6,000,000 · 丙 ×20% = 1,500,000.
 */

const input: CapitalDecreaseInput = {
  sharePrice: 15_000,
  faceValue: 5_000,
  preTotalShares: 2_000,
  shareholders: [
    { id: "s1", name: "甲", preShares: 1_200, redeemedShares: 0, relationGroup: "family" },
    { id: "s2", name: "乙", preShares: 500, redeemedShares: 500, redemptionPricePerShare: 0, relationGroup: "family" },
    { id: "s3", name: "丙", preShares: 300, redeemedShares: 0, relationGroup: "family" },
  ],
};

describe("[CD-S39-2-29-2-5] 집행기준 39의2-29의2-5 — 다주주(cap-table)", () => {
  const r = calcCapitalDecreaseGift(input);
  const donee = (name: string) => r.capitalDecreaseMulti?.donees.find((d) => d.name === name);

  it("甲 6,000,000 · 丙 1,500,000 (모두 乙에게서) · 총 7,500,000", () => {
    expect(donee("甲")?.total).toBe(6_000_000);
    expect(donee("丙")?.total).toBe(1_500_000);
    expect(donee("甲")?.fromDonors.find((d) => d.donorName === "乙")?.amount).toBe(6_000_000);
    expect(donee("丙")?.fromDonors.find((d) => d.donorName === "乙")?.amount).toBe(1_500_000);
    expect(r.deemedGiftValue).toBe(7_500_000);
  });

  it("30%Rule — 차액비율 100% ≥ 30% → 기준금액 0", () => {
    expect(donee("甲")?.thresholdApplied).toBe(0);
    expect(donee("丙")?.thresholdApplied).toBe(0);
  });

  it("검증표 — 감자 후 1주당 20,000 · 甲 +6,000,000 · 乙 −7,500,000 · 丙 +1,500,000 · 합계 0", () => {
    const v = r.capitalDecreaseMulti!.verification;
    expect(r.capitalDecreaseMulti?.postPerShareDisplay).toBe(20_000);
    expect(v.find((x) => x.name === "甲")?.delta).toBe(6_000_000);
    expect(v.find((x) => x.name === "乙")?.delta).toBe(-7_500_000);
    expect(v.find((x) => x.name === "丙")?.delta).toBe(1_500_000);
    expect(v.reduce((a, x) => a + x.delta, 0)).toBe(0);
  });
});

describe("[CD-S39-2-29-2-5] 단건 입력 — (평가액 − 대가) × 감자주식수 × 감자 후 지분율 × 특수관계자 감자주식수/총감자주식수", () => {
  const single = (postNumer: number): ReturnType<typeof calcCapitalDecreaseGift> =>
    calcCapitalDecreaseGift({
      caseType: "low",
      sharePrice: 15_000,
      redemptionPrice: 0,
      totalRedeemedShares: 500,
      relatedRedeemedShares: 500, // 乙 500주 전부가 대주주의 특수관계인 감자분
      majorPostRatio: { numer: postNumer, denom: 1_500 }, // 감자 후 총 1,500주
    });

  it("甲 — 감자 후 1,200/1,500(80%) → 6,000,000", () => {
    const r = single(1_200);
    expect(r.applied).toBe(true);
    expect(r.deemedGiftValue).toBe(6_000_000);
  });
  it("丙 — 감자 후 300/1,500(20%) → 1,500,000", () => {
    const r = single(300);
    expect(r.applied).toBe(true);
    expect(r.deemedGiftValue).toBe(1_500_000);
  });
});
