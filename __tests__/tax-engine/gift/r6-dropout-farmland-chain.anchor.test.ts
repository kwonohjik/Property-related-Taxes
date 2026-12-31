/**
 * R-6 합산기간 탈락(drop-out) ⑭ 뺄셈의 전제 — 탈락 회차의 ⑦이 직전 회차 ⑦ 안에 그대로 들어 있어야 한다
 *
 * ⑭ = 직전 회차 ⑦ − 탈락 회차 ⑦ (대법원 97누13146 「가산된 각 증여시의 합산과세 산출세액에서 각 그 직전 증여시의 합산과세
 * 산출세액 상당액을 공제」 · 재산세과-421 · 기준 = 직전 회차에 실제로 합산과세됐는가, 법규과-1429).
 *   (a) 직전 회차가 일반 증여 회차면 조특법 §71 전액 감면 농지 회차(과세부분 ㉯ 0)는 §71⑥(2023~ ⑦) 합산 배제로 직전 회차 ⑦에
 *       없다 → 탈락 회차가 아니다. 직전 회차가 §71 농지 회차면 앞 농지가액 전액이 합산됐다(법규재산-2314) → 종전대로 뺀다.
 *   (b) 탈락 회차(같은 날 행 포함)에 감면 농지(㉯ < 가액)가 있으면 직전 회차 ⑦에는 ㉯만 들어 있어 그 회차 ⑦(농지 전액)을 뺄
 *       근거가 없다 → ⑧·⑫ 차단. 행 순서와 무관하다.
 *   (c) 탈락 회차가 합산한 더 이른 회차가 직전 회차 합산기간 밖이면(겹쳐 쌓이지 않음 — 법규과-2208 5차 사실관계) 뺄셈이 과대다
 *       → ⑭ = Σ(합산 회차 ⑦ − 그 회차 납부세액공제)(재산세과-602 — 사용자 결정 2026-12-22 「응 구현해」). 「그 회차 납부세액공제」가
 *       비었거나 같은 날 행끼리 다르거나 ⑦보다 크면 ⑧·⑫ 차단(round_credit). 더 이른 행이 없어도 탈락 회차 ⑤ > 그 회차 합산기간
 *       입력 가액 합이면 같은 경우로 본다.
 *       Pre-Do(수정 전 9fe792696): (c) 사실관계 ⑭ 0 · 차단 없음.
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
  it("보통 R-6(2013 현금 탈락 · 2016 회차가 합산) — 뺄셈 그대로: ⑭ = 2천만 − 700만 = 1,300만 · 한도 1,280만 · 결정세액 2,720만", () => {
    const priors = [row("2013-03-01", 70_000_000, 7_000_000), row("2016-03-01", 150_000_000, 20_000_000)];
    const r = calcGiftTax(input(priors));
    expect(r.priorGiftCreditDetail?.priorComputedTax).toBe(13_000_000);
    expect(r.finalTax).toBe(27_200_000); // 한도 4천만 × (1억 − 2016 회차에 늘어난 공제 2천만)/2.5억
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

  // 2005 ⑤ 7천만 · 2013 ⑤ 1.7억(2005 합산) · 2016 ⑤ 1.5억(2013 합산 — 2005는 2016의 10년 밖) · 금번 2024(2013 탈락)
  const nested = (extra2016: Partial<PriorGift> = {}): PriorGift[] => [
    row("2005-03-01", 70_000_000, 7_000_000),
    row("2013-03-01", 170_000_000, 24_000_000),
    row("2016-03-01", 150_000_000, 20_000_000, extra2016),
  ];

  it("(c) 겹쳐 쌓이지 않는 합산 + 「그 회차 납부세액공제」 공란 → round_credit · ⑧·⑫ 문구(합산 회차 증여일) · ⑭는 종전 뺄셈 값 그대로", () => {
    const agg = aggregatePriorGiftsForGift(nested(), GIFT_DATE, "father");
    expect(agg.nestedChainRoundDates).toEqual(["2016-03-01"]);
    expect(agg.dropoutNeedsDirectInput).toBe("round_credit");
    expect(agg.nestedChainRoundNetTaxes).toBeUndefined();
    expect(agg.marginalPriorComputedTax).toBe(0);
    const issue = giftDropoutPriorDeductionIssue(GIFT_DATE, "father", nested());
    expect(issue).toContain("앞 회차(2013-03-01)");
    expect(issue).toContain("합산 회차(2016-03-01)");
    expect(issue).toContain("그 회차 납부세액공제");
  });

  it("(c′) 2016 납부세액공제 13,333,333(2016 당시 §58② 한도 = 2천만 × 1억/1.5억) → ⑭ = 2천만 − 13,333,333 = 6,666,667 · 차단 없음", () => {
    const priors = nested({ roundPriorTaxCredit: 13_333_333 });
    const agg = aggregatePriorGiftsForGift(priors, GIFT_DATE, "father");
    expect(agg.dropoutNeedsDirectInput).toBeUndefined();
    expect(agg.nestedChainRoundNetTaxes).toEqual([{ giftDate: "2016-03-01", computedTax: 20_000_000, priorTaxCredit: 13_333_333 }]);
    expect(agg.marginalPriorComputedTax).toBe(6_666_667);
    expect(giftDropoutPriorDeductionIssue(GIFT_DATE, "father", priors)).toBeUndefined();
    const r = calcGiftTax(input(priors));
    expect(r.priorGiftCreditDetail?.priorComputedTax).toBe(6_666_667);
    expect(r.priorGiftCreditDetail?.roundNetTaxes).toEqual(agg.nestedChainRoundNetTaxes);
  });

  it("(c″) 더 이른 2005 행이 없고 2013 ⑤ 1.7억 > 그 회차 합산 행 가액 1억 → earlier_rows(그 행 입력 요구 — 직전 회차 합산기간 안·밖을 가릴 수 없다)", () => {
    const priors = nested().filter((g) => g.giftDate !== "2005-03-01");
    const agg = aggregatePriorGiftsForGift(priors, GIFT_DATE, "father");
    expect(agg.dropoutNeedsDirectInput).toBe("earlier_rows");
    expect(agg.nestedChainRoundDates).toBeUndefined();
    expect(giftDropoutPriorDeductionIssue(GIFT_DATE, "father", priors)).toContain("그 ⑤에 포함된 더 이른 증여");
    // 경계: 2013 ⑤가 입력 가액(1억)과 같으면 빠진 행이 없다 — 종전 뺄셈
    const boundary = priors.map((g) => (g.giftDate === "2013-03-01" ? { ...g, giftTaxBase: EOK } : g));
    const b = aggregatePriorGiftsForGift(boundary, GIFT_DATE, "father");
    expect(b.dropoutNeedsDirectInput).toBeUndefined();
    expect(b.marginalPriorComputedTax).toBe(0);
  });

  it("(c″′) 빠진 행이 직전 회차 합산기간 안이었던 경우(리뷰 반영) — 입력하면 겹친 합산이 아니라 종전 뺄셈 · 입력 전에는 earlier_rows", () => {
    // 2008 4천만(2016 합산기간 안) · 2013 1억 ⑤ 1.1억 ⑦ 1,200만 · 2016 1천만 ⑤ 1억 ⑦ 1천만 — 2016 ⑦에도 2008분이 있다
    const rows = [
      row("2013-03-01", 110_000_000, 12_000_000),
      row("2016-03-01", 100_000_000, 10_000_000, { giftAmount: 10_000_000, roundPriorTaxCredit: 9_000_000 }),
    ];
    expect(aggregatePriorGiftsForGift(rows, GIFT_DATE, "father").dropoutNeedsDirectInput).toBe("earlier_rows");
    const withE = [row("2008-03-01", 0, 0, { giftAmount: 40_000_000 }), ...rows];
    const agg = aggregatePriorGiftsForGift(withE, GIFT_DATE, "father");
    expect(agg.nestedChainRoundDates).toBeUndefined();
    expect(agg.dropoutNeedsDirectInput).toBeUndefined();
    expect(agg.marginalPriorComputedTax).toBe(0);
  });

  it("(c⁵) 탈락 회차 전에 사망한 부의 더 이른 행 · 일반 회차가 합산하지 않은 ㉯ 0 농지 행은 겹친 합산 근거가 아니다(리뷰 반영) → 종전 뺄셈 1,300만", () => {
    const mom = (d: string, tb: number, tax: number): PriorGift => row(d, tb, tax, { donor: "mother" });
    const deceasedDad = [row("2005-03-01", 70_000_000, 7_000_000, { donorDeceasedDate: "2010-01-01" }), mom("2013-03-01", 70_000_000, 7_000_000), mom("2016-03-01", 150_000_000, 20_000_000)];
    const a = aggregatePriorGiftsForGift(deceasedDad, GIFT_DATE, "mother");
    expect(a.nestedChainRoundDates).toBeUndefined();
    expect(a.dropoutNeedsDirectInput).toBeUndefined();
    expect(a.marginalPriorComputedTax).toBe(13_000_000);

    const farm = [
      row("2005-03-01", 0, 0, { farmlandReductionApplied: true, farmlandTaxablePortion: 0, farmlandReductionAmount: 5_000_000 }),
      row("2013-03-01", 70_000_000, 7_000_000),
      row("2016-03-01", 150_000_000, 20_000_000),
    ];
    const f = aggregatePriorGiftsForGift(farm, GIFT_DATE, "father");
    expect(f.nestedChainRoundDates).toBeUndefined();
    expect(f.dropoutNeedsDirectInput).toBeUndefined();
    expect(f.marginalPriorComputedTax).toBe(13_000_000);
  });

  it("(c⁶) 부과제척기간 만료 중간 회차는 602 합계·입력 요구에서 뺀다(§58① 단서 — 리뷰 반영) · 합산 회차가 전부 만료면 차단 없이 ⑭ 0", () => {
    const priors = [
      row("2005-03-01", 70_000_000, 7_000_000),
      row("2013-03-01", 170_000_000, 24_000_000),
      row("2015-03-01", 150_000_000, 20_000_000, { giftTaxTimeBarred: true }),
      row("2018-03-01", 250_000_000, 30_000_000, { roundPriorTaxCredit: 15_000_000 }),
    ];
    const agg = aggregatePriorGiftsForGift(priors, GIFT_DATE, "father");
    expect(agg.nestedChainRoundDates).toEqual(["2018-03-01"]);
    expect(agg.nestedChainRoundNetTaxes).toEqual([{ giftDate: "2018-03-01", computedTax: 30_000_000, priorTaxCredit: 15_000_000 }]);
    expect(agg.marginalPriorComputedTax).toBe(15_000_000);

    const allBarred = nested({ giftTaxTimeBarred: true });
    const b = aggregatePriorGiftsForGift(allBarred, GIFT_DATE, "father");
    expect(b.dropoutNeedsDirectInput).toBeUndefined();
    expect(giftDropoutPriorDeductionIssue(GIFT_DATE, "father", allBarred)).toBeUndefined();
    expect(calcGiftTax(input(allBarred)).priorGiftCreditDetail).toBeNull();
  });

  it.each([
    ["⑦보다 큼", [row("2016-03-01", 150_000_000, 20_000_000, { roundPriorTaxCredit: 20_000_001 })]],
    [
      "같은 날 행끼리 다름",
      [
        row("2016-03-01", 150_000_000, 20_000_000, { roundPriorTaxCredit: 13_333_333 }),
        row("2016-03-01", 150_000_000, 20_000_000, { roundPriorTaxCredit: 13_000_000 }),
      ],
    ],
    [
      "같은 날 한 행만 입력",
      [row("2016-03-01", 150_000_000, 20_000_000, { roundPriorTaxCredit: 13_333_333 }), row("2016-03-01", 150_000_000, 20_000_000)],
    ],
  ])("(c‴) 납부세액공제 %s → round_credit", (_label, rows2016) => {
    const priors = [row("2005-03-01", 70_000_000, 7_000_000), row("2013-03-01", 170_000_000, 24_000_000), ...rows2016];
    expect(aggregatePriorGiftsForGift(priors, GIFT_DATE, "father").dropoutNeedsDirectInput).toBe("round_credit");
  });

  it("(c⁗) 사망 합산제외 분기가 우선 — 겹친 합산 판정·칸 노출 없음", () => {
    // 2016 회차와 함께 합산된 2015 모(2020 사망) 행 → 서일46014-11750 곱셈 안분
    const priors = [...nested(), row("2015-03-01", 50_000_000, 5_000_000, { donor: "mother", donorDeceasedDate: "2020-01-01" })];
    const agg = aggregatePriorGiftsForGift(priors, GIFT_DATE, "father");
    expect(agg.priorRoundHadDeceasedExclusion).toBe(true);
    expect(agg.nestedChainRoundDates).toBeUndefined();
    expect(agg.dropoutNeedsDirectInput).toBeUndefined();
  });
});
