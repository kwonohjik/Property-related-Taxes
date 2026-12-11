/**
 * §57 세대생략 할증 40% — 합산 판정(상증령 §46의3①) · 2016.1.1. 시행 게이트 · 2016 전분 30%(상증령 부칙(제26960호) §9)
 *
 * 교재 사례 B: 조부 → 미성년 손자, 1차 2014.5.5. 10억 · 2차 2017.5.5. 20억.
 *   2차 할증 = (1,032,000,000 × 10억/30억 × 30% − 70,200,000) + 1,032,000,000 × 20억/30억 × 40%
 *            = 33,000,000 + 275,200,000 = 308,200,000  (법령해석과-3102, 2017.12.18. 같은 산식)
 *   종전 엔진: 금번 20억만 보고 「20억 초과 아님」 → 30% → 239,400,000 (68,800,000 과소).
 *
 * 교재 사례 A: 재재산-610(2007.5.23. — 원문 미대조) 1998·2001·2005 3회 — 실제 날짜. 1·2차는 무회귀.
 *   3차(2005)는 1998분이 합산기간(1999.1.1. 전 5년)에서 탈락하는 drop-out — ⑤_prior·⑩·⑫·⑮·⑱ 기대값 교체(2026-12-11):
 *   421·366·교재와 다름 — 법규과-2208(2026.8.25.) 을설로 대체(사용자 결정 2026-12-11).
 */

import { describe, it, expect } from "vitest";
import { calcGiftTax } from "@/lib/tax-engine/gift-tax";
import type {
  GiftTaxInput,
  PriorGift,
} from "@/lib/tax-engine/types/inheritance-gift.types";

function gift(
  date: string,
  value: number,
  priors: PriorGift[],
  minor: boolean,
  filedOnTime = false,
): GiftTaxInput {
  const rel = minor ? "lineal_ascendant_minor" : "lineal_ascendant_adult";
  return {
    giftDate: date,
    donorRelation: rel,
    donor: "grandparent",
    giftItems: [{ id: "g", category: "cash", name: "현금", marketValue: value }],
    priorGiftsWithin10Years: priors,
    isGenerationSkip: true,
    isMinorDonee: minor,
    deductionInput: { donorRelation: rel },
    creditInput: { isFiledOnTime: filedOnTime },
  };
}

function prior(
  date: string,
  amount: number,
  computedTax: number,
  taxBase: number,
  surcharge: number,
  taxPaid = 0,
): PriorGift {
  return {
    giftDate: date,
    donor: "grandparent",
    isHeir: false,
    giftAmount: amount,
    giftTaxPaid: taxPaid,
    computedTax,
    giftTaxBase: taxBase,
    wasGenerationSkip: true,
    additionalGenerationSkipSurcharge: surcharge,
  };
}

describe("교재 사례 B — 2014 10억 + 2017 20억, 미성년 손자 (부칙 §9 분리)", () => {
  const r1 = calcGiftTax(gift("2014-05-05", 1_000_000_000, [], true));

  it("1차(2014): ⑦ 234,000,000 · 할증 30% 70,200,000", () => {
    expect(r1.taxBase).toBe(980_000_000);
    expect(r1.computedTax).toBe(234_000_000);
    expect(r1.generationSkipSurchargeDetail?.surchargeRate).toBe(0.3);
    expect(r1.additionalGenerationSkipSurcharge).toBe(70_200_000);
  });

  const r2 = calcGiftTax(
    gift("2017-05-05", 2_000_000_000, [
      prior("2014-05-05", 1_000_000_000, 234_000_000, 980_000_000, 70_200_000),
    ], true),
  );
  const d = r2.generationSkipSurchargeDetail;

  it("2차(2017): ⑦ 1,032,000,000 — 합산 30억 > 20억이라 40% 대상", () => {
    expect(r2.computedTax).toBe(1_032_000_000);
    expect(d?.surchargeRate).toBe(0.4);
  });

  it("⑧ = 2014분 1,032,000,000×10/30×30% 103,200,000 + 2017분 ×20/30×40% 275,200,000", () => {
    expect(d?.pre2016Split).toEqual({
      pre2016Amount: 1_000_000_000,
      laterAmount: 2_000_000_000,
      totalAmount: 3_000_000_000,
      pre2016Surcharge: 103_200_000,
      laterSurcharge: 275_200_000,
    });
    expect(d?.surchargeBase).toBe(378_400_000);
  });

  it("⑪ 기할증 70,200,000 차감 → ⑫ 308,200,000 (교재 할증세액)", () => {
    expect(d?.priorSurchargeCredit).toBe(70_200_000);
    expect(d?.additionalSurcharge).toBe(308_200_000);
    expect(r2.additionalGenerationSkipSurcharge).toBe(308_200_000);
  });
});

describe("40% 시행일 게이트 — 2016.1.1. 전 증여는 20억 초과여도 30%", () => {
  it("2014 단독 25억 미성년 → 30%", () => {
    const r = calcGiftTax(gift("2014-05-05", 2_500_000_000, [], true));
    expect(r.generationSkipSurchargeDetail?.surchargeRate).toBe(0.3);
    expect(r.generationSkipSurchargeDetail?.pre2016Split).toBeUndefined();
  });

  it("2016-01-01 단독 25억 미성년 → 40%", () => {
    const r = calcGiftTax(gift("2016-01-01", 2_500_000_000, [], true));
    expect(r.generationSkipSurchargeDetail?.surchargeRate).toBe(0.4);
  });
});

describe("§46의3① 합산 판정 시행일 — 2016.2.5.", () => {
  const p = prior("2015-06-01", 1_000_000_000, 234_000_000, 980_000_000, 70_200_000);

  it("2016-02-04 증여 15억 + 2015분 10억: §46의3① 시행 전 → 금번 15억만 판정 → 30%", () => {
    const r = calcGiftTax(gift("2016-02-04", 1_500_000_000, [p], true));
    expect(r.generationSkipSurchargeDetail?.surchargeRate).toBe(0.3);
  });

  it("2016-02-05 증여 15억 + 2015분 10억: 합산 25억 → 40% · 2015분은 30%로 분리", () => {
    const r = calcGiftTax(gift("2016-02-05", 1_500_000_000, [p], true));
    expect(r.generationSkipSurchargeDetail?.surchargeRate).toBe(0.4);
    expect(r.generationSkipSurchargeDetail?.pre2016Split?.pre2016Amount).toBe(1_000_000_000);
  });
});

describe("2016 이후 증여끼리 합산 20억 초과 — 분리 없이 전체 40%", () => {
  // 1차 2017 10억(30%) → 2차 2019 15억: 합산 25억 > 20억
  const r1 = calcGiftTax(gift("2017-05-05", 1_000_000_000, [], true));
  const r2 = calcGiftTax(
    gift("2019-05-05", 1_500_000_000, [
      prior(
        "2017-05-05",
        1_000_000_000,
        r1.computedTax,
        r1.taxBase,
        r1.additionalGenerationSkipSurcharge,
      ),
    ], true),
  );
  const d = r2.generationSkipSurchargeDetail;

  it("⑧ = ⑦ × 40% (부칙 §9 분리 없음)", () => {
    expect(d?.surchargeRate).toBe(0.4);
    expect(d?.pre2016Split).toBeUndefined();
    expect(d?.surchargeBase).toBe(Math.floor((r2.computedTax * 4) / 10));
  });

  it("성년이면 합산 25억이어도 30%", () => {
    const adult = calcGiftTax(
      gift("2019-05-05", 1_500_000_000, [
        prior("2017-05-05", 1_000_000_000, 234_000_000, 980_000_000, 70_200_000),
      ], false),
    );
    expect(adult.generationSkipSurchargeDetail?.surchargeRate).toBe(0.3);
  });
});

describe("교재 사례 A — 재재산-610 1998·2001·2005 (성년, 무회귀)", () => {
  const p1 = prior("1998-01-01", 1_000_000_000, 231_000_000, 970_000_000, 69_300_000, 270_270_000);
  const p2 = prior("2001-01-01", 300_000_000, 348_000_000, 1_270_000_000, 35_100_000, 136_890_000);

  it("2차(2001): ⑩ 79,738,582 · ⑫ 35,100,000 · ⑮ 265,795,275 · ⑱ 136,890,000", () => {
    const r = calcGiftTax(gift("2001-01-01", 300_000_000, [p1], false, true));
    expect(r.generationSkipSurchargeDetail?.surchargeCreditLimit).toBe(79_738_582);
    expect(r.generationSkipSurchargeDetail?.additionalSurcharge).toBe(35_100_000);
    expect(r.priorGiftCreditDetail?.creditLimit).toBe(265_795_275);
    expect(r.finalTax).toBe(136_890_000);
  });

  // 교재(재재산-610 계산사례) 값 ⑩ 14,400,000 · ⑫ 4,800,000 · ⑮ 48,000,000 · ⑱ 18,720,000은 ⑤_prior 안분(277,500,000).
  // 2차 공제 = (10억 + 3억) − 12.7억 = 3천만원을 탈락한 1998분이 먼저 다 받아(상증령 §46①1호) 2001분 3억에 적용된 공제 0 →
  // ⑤_prior = min(⑤ 370,000,000, 300,000,000) = 300,000,000. §57 ⑩도 같은 분자라 함께 바뀐다.
  it("3차(2005): ⑤_prior 300,000,000 · ⑩ 15,567,567 · ⑫ 3,632,433 · ⑮ 51,891,891 · ⑱ 14,166,488 (교재와 다름)", () => {
    const r = calcGiftTax(gift("2005-01-01", 100_000_000, [p1, p2], false, true));
    expect(r.priorGiftCreditDetail?.priorAddedTaxBase).toBe(300_000_000);
    expect(r.generationSkipSurchargeDetail?.surchargeCreditLimit).toBe(15_567_567);
    expect(r.generationSkipSurchargeDetail?.additionalSurcharge).toBe(3_632_433);
    expect(r.priorGiftCreditDetail?.creditLimit).toBe(51_891_891);
    expect(r.finalTax).toBe(14_166_488);
  });
});
