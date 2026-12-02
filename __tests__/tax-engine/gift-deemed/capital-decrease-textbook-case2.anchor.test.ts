import { describe, it, expect } from "vitest";
import { calcCapitalDecreaseGift } from "@/lib/tax-engine/gift-deemed/capital-decrease";
import type { CapitalDecreaseShareholder } from "@/lib/tax-engine/gift-deemed/types";

/**
 * 교재 [감자에 따른 이익의 증여 계산사례 2] 「시가보다 감자대가를 많이 지급한 경우」
 * — 「상증법」§39의2①2호 · 「상증령」§29의2①2호·②.
 *
 * A법인 200,000주 · 1주당 평가 6,000 · 액면 10,000 · 병 60,000주·정 20,000주를 1주당 9,000에 소각.
 * 차액 3,000 ÷ 6,000 = 50% ≥ 30% → 기준금액 0. 감자 후 1주당 = (200,000×6,000 − 80,000×9,000) ÷ 120,000 = 4,000.
 *
 * 수증자 합계·증여자별 분할은 capital-decrease-multi-anchor.test.ts [M2-a~f]가 고정한다.
 * 여기는 교재 「3. 감자 전·후 내용 검증」 표의 전 칸과 단건 입력 경로다.
 */

function sh(name: string, preShares: number, redeemedShares: number): CapitalDecreaseShareholder {
  return {
    id: name,
    name,
    preShares,
    redeemedShares,
    redemptionPricePerShare: redeemedShares > 0 ? 9_000 : undefined,
    relationGroup: "family",
  };
}

describe("[CD-S39-2-C2-VERIFY] 교재 검증표 — 주주별 감자 전 가액·감자대가·감자 후 가액·증감", () => {
  const r = calcCapitalDecreaseGift({
    sharePrice: 6_000,
    faceValue: 10_000,
    preTotalShares: 200_000,
    shareholders: [sh("갑", 80_000, 0), sh("을", 40_000, 0), sh("병", 60_000, 60_000), sh("정", 20_000, 20_000)],
  });
  const rows = r.capitalDecreaseMulti!.verification;

  it.each([
    ["갑", 480_000_000, 0, 320_000_000, -160_000_000],
    ["을", 240_000_000, 0, 160_000_000, -80_000_000],
    ["병", 360_000_000, 540_000_000, 0, 180_000_000],
    ["정", 120_000_000, 180_000_000, 0, 60_000_000],
  ])("%s — %i · %i · %i · %i", (name, preValue, redemptionPaid, postValue, delta) => {
    expect(rows.find((v) => v.name === name)).toMatchObject({ preValue, redemptionPaid, postValue, delta });
  });

  it("합계 — 감자 전 1,200,000,000 − 감자대가 720,000,000 = 감자 후 480,000,000 · 증감 0", () => {
    const sum = (k: "preValue" | "redemptionPaid" | "postValue" | "delta") => rows.reduce((a, v) => a + v[k], 0);
    expect([sum("preValue"), sum("redemptionPaid"), sum("postValue"), sum("delta")]).toEqual([
      1_200_000_000, 720_000_000, 480_000_000, 0,
    ]);
  });
});

describe("[CD-S39-2-C2-SINGLE] 단건 입력 — (대가 − 평가액) × 해당 주주의 감자 주식수", () => {
  it.each([
    ["병", 60_000, 180_000_000],
    ["정", 20_000, 60_000_000], // 3억 미만이지만 차액 50%라 과세
  ])("%s — %i주 → %i", (_name, ownRedeemedShares, expected) => {
    const r = calcCapitalDecreaseGift({
      caseType: "high",
      sharePrice: 6_000,
      redemptionPrice: 9_000,
      faceValue: 10_000, // 대가 9,000 < 액면 → 비교 기준은 대가(§29의2①2호 괄호) · 평가 6,000 미달
      ownRedeemedShares,
    });
    expect(r.applied).toBe(true);
    expect(r.deemedGiftValue).toBe(expected);
  });
});
