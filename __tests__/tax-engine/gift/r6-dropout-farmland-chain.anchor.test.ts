/**
 * R-6 합산기간 탈락(drop-out) ⑭ 뺄셈의 전제 — 탈락 회차의 ⑦이 직전 회차 ⑦ 안에 그대로 들어 있어야 한다
 *
 * ⑭ = 직전 회차 ⑦ − 탈락 회차 ⑦ (대법원 97누13146 「가산된 각 증여시의 합산과세 산출세액에서 각 그 직전 증여시의 합산과세
 * 산출세액 상당액을 공제」 · 재산세과-421 · 기준 = 직전 회차에 실제로 합산과세됐는가, 법규과-1429).
 *   (a) 직전 회차가 일반 증여 회차면 조특법 §71 전액 감면 농지 회차(과세부분 ㉯ 0)는 §71⑥(2023~ ⑦) 합산 배제로 직전 회차 ⑦에
 *       없다 → 탈락 회차가 아니다. 직전 회차가 §71 농지 회차면 앞 농지가액 전액이 합산됐다(법규재산-2314) → 종전대로 뺀다.
 *   (b) 탈락 회차(같은 날 행 포함)에 감면 농지(㉯ < 가액)가 있으면 직전 회차 ⑦에는 ㉯만 들어 있어 그 회차 ⑦(농지 전액)을 뺄
 *       근거가 없다 → ⑧·⑫ 차단. 행 순서와 무관하다.
 *   (c) 확인 필요(사용자 결정 대기): 탈락 회차가 합산한 더 이른 회차가 직전 회차 합산기간 밖이면(겹쳐 쌓이지 않음 — 법규과-2208
 *       5차 사실관계) 뺄셈이 과대다. 97누13146 문언과 재산세과-602(각 회차 ⑦ − 그 회차 ⑭의 합)가 다른 값을 낸다 — 현행 고정만 한다.
 */
import { describe, it, expect } from "vitest";
import { calcGiftTax } from "@/lib/tax-engine/gift-tax";
import { aggregatePriorGiftsForGift } from "@/lib/tax-engine/gift-prior-aggregation";
import { giftDropoutPriorDeductionIssue } from "@/lib/calc/gift-required-inputs";
import type { GiftTaxInput, PriorGift } from "@/lib/tax-engine/types/inheritance-gift.types";

const EOK = 100_000_000;
const GIFT_DATE = "2024-06-01";

const row = (giftDate: string, giftTaxBase: number, computedTax: number, extra: Partial<PriorGift> = {}): PriorGift => ({
  giftDate,
  donor: "father",
  isHeir: false,
  giftAmount: EOK,
  giftTaxPaid: 0,
  giftTaxBase,
  computedTax,
  wasGenerationSkip: false,
  ...extra,
});

const input = (priors: PriorGift[]): GiftTaxInput => ({
  giftDate: GIFT_DATE,
  donorRelation: "lineal_ascendant_adult",
  donor: "father",
  giftItems: [{ id: "c", category: "cash", name: "현금", marketValue: 2 * EOK }],
  priorGiftsWithin10Years: priors,
  isGenerationSkip: false,
  isMinorDonee: false,
  deductionInput: { donorRelation: "lineal_ascendant_adult" },
  creditInput: { isFiledOnTime: false },
});

const farmland2013 = (taxablePortion: number) =>
  row("2013-03-01", 70_000_000, 7_000_000, {
    farmlandReductionApplied: true,
    farmlandReductionAmount: 7_000_000,
    farmlandTaxablePortion: taxablePortion,
  });

describe("R-6 ⑭ 뺄셈의 전제", () => {
  it("보통 R-6(2013 현금 탈락 · 2016 회차가 합산) — 뺄셈 그대로: ⑭ = 2천만 − 700만 = 1,300만 · 결정세액 2,700만 (무회귀)", () => {
    const priors = [row("2013-03-01", 70_000_000, 7_000_000), row("2016-03-01", 150_000_000, 20_000_000)];
    const r = calcGiftTax(input(priors));
    expect(r.priorGiftCreditDetail?.priorComputedTax).toBe(13_000_000);
    expect(r.finalTax).toBe(27_000_000);
    expect(aggregatePriorGiftsForGift(priors, GIFT_DATE, "father").dropoutNeedsDirectInput).toBeUndefined();
    expect(giftDropoutPriorDeductionIssue(GIFT_DATE, "father", priors)).toBeUndefined();
  });

  it("(a) 탈락 회차가 §71 전액 감면 농지(㉯ 0) — 2016 회차에 합산되지 않았다 → 뺄셈 없음: ⑭ = 2016 ⑦ 800만 · 결정세액 3,200만", () => {
    // 2016 현금 1억 단독 합산(농지 ㉯ 0) ⑤ 8천만 ⑦ 800만
    const priors = [farmland2013(0), row("2016-03-01", 80_000_000, 8_000_000)];
    const agg = aggregatePriorGiftsForGift(priors, GIFT_DATE, "father");
    expect(agg.priorRoundHadDropout).toBe(false);
    const r = calcGiftTax(input(priors));
    expect(r.computedTax).toBe(40_000_000);
    expect(r.priorGiftCreditDetail?.priorComputedTax).toBe(8_000_000);
    expect(r.priorGiftCreditDetail?.priorPaidCredit).toBe(8_000_000); // 한도 4천만 × 8천만/2.5억 = 1,280만
    expect(r.finalTax).toBe(32_000_000); // 종전: 8백만 − 7백만 = 1백만만 공제 → 3,900만
    expect(giftDropoutPriorDeductionIssue(GIFT_DATE, "father", priors)).toBeUndefined();
  });

  it("(b) 탈락 회차가 일부 감면 농지(㉯ 3천만) — 직전 회차 ⑦에 ㉯만 들어 있어 뺄 몫을 정할 수 없다 → ⑧·⑫ 차단", () => {
    const priors = [farmland2013(30_000_000), row("2016-03-01", 80_000_000, 9_000_000, { giftAmount: 80_000_000 })];
    expect(aggregatePriorGiftsForGift(priors, GIFT_DATE, "father").dropoutNeedsDirectInput).toBe("farmland_partial");
    expect(giftDropoutPriorDeductionIssue(GIFT_DATE, "father", priors)).toMatch(/앞 회차\(2013-03-01\)에 조특법 §71 감면 농지/);
  });

  it("(a′) 직전 회차가 §71 농지 회차(앞 전액 감면 농지를 전액 합산) — 전액 감면 농지도 탈락 회차로 뺀다(종전 그대로)", () => {
    const priors = [
      farmland2013(0),
      row("2016-03-01", 200_000_000, 30_000_000, {
        giftAmount: 150_000_000,
        farmlandReductionApplied: true,
        farmlandReductionAmount: 23_000_000,
        farmlandTaxablePortion: 30_000_000,
      }),
    ];
    const agg = aggregatePriorGiftsForGift(priors, GIFT_DATE, "father");
    expect(agg.priorRoundHadDropout).toBe(true);
    expect(agg.droppedSubPrior?.giftDate).toBe("2013-03-01");
    expect(agg.dropoutNeedsDirectInput).toBeUndefined();
  });

  it.each([
    ["현금 행 먼저", [row("2013-03-01", 150_000_000, 20_000_000), { ...farmland2013(0), giftTaxBase: 150_000_000, computedTax: 20_000_000 }]],
    ["농지 행 먼저", [{ ...farmland2013(0), giftTaxBase: 150_000_000, computedTax: 20_000_000 }, row("2013-03-01", 150_000_000, 20_000_000)]],
  ])("(b′) 탈락 회차 같은 날 현금 + 전액 감면 농지(%s) — 그 회차 ⑦은 농지 전액 기준 → 순서와 무관하게 차단", (_label, rows2013) => {
    const priors = [...rows2013, row("2016-03-01", 150_000_000, 20_000_000)];
    expect(aggregatePriorGiftsForGift(priors, GIFT_DATE, "father").dropoutNeedsDirectInput).toBe("farmland_partial");
  });

  it("(c) 현행 고정 — 겹쳐 쌓이지 않는 합산(2013 ⑦ 2,400만에 2016 합산기간 밖 2005분)은 종전 뺄셈: ⑭ = max(0, 2천만 − 2,400만) = 0", () => {
    const priors = [
      row("2005-03-01", 70_000_000, 7_000_000),
      row("2013-03-01", 170_000_000, 24_000_000), // 2005 합산
      row("2016-03-01", 150_000_000, 20_000_000), // 2013 합산(2005는 2016의 10년 밖)
    ];
    const agg = aggregatePriorGiftsForGift(priors, GIFT_DATE, "father");
    expect(agg.marginalPriorComputedTax).toBe(0);
    expect(agg.dropoutNeedsDirectInput).toBeUndefined();
    expect(giftDropoutPriorDeductionIssue(GIFT_DATE, "father", priors)).toBeUndefined();
  });
});
