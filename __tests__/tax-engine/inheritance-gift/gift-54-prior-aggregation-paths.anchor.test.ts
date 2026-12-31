/**
 * 증여세 §54 재해손실공제 × 사전증여 증여자 사망 합산제외 · 재차증여 탈락(R-6) 경로 anchor (2026-12-19).
 *
 * 사용자 결정(2026-12-19):
 *   (a) 사망 안분 경로 ⑤_prior = min(⑤, (⑤ + 금번 §54 적용액) × 가산가액/(가산가액 + 금번 순가액)) —
 *       금번 재해손실은 금번 증여재산에만 귀속시켜 가산한 증여재산의 과세표준 안분에서 뺀다
 *       (`resolveEffectivePriorAggregation`, 근거=§58②·§55①4호·§54 문언, 해석례 없음). 탈락 경로는 그대로.
 *   (b) 사망 안분 경로 + 금번 §54 > 0 → 확인 필요 안내(`GIFT_DISASTER_LOSS_DECEASED_PRIOR_NOTICE`).
 *   (c) 직전 회차 자체 §54는 새 칸 없이 안내만 — 사망·탈락 경로가 작동할 때만(`GIFT_DISASTER_LOSS_PRIOR_ROUND_NOTICE`).
 *   (d) ⑤_prior는 §57 세대생략 할증 한도(2016.2.5. 전)의 분자에도 쓰인다 — 같이 움직인다.
 *
 * | # | 주장 |
 * |---|---|
 * | DL-18a | 사망 안분(main): 금번 모 1억 + 손실 5천만 → ⑤_prior 262,500,000(종전 225,000,000) · 한도 43,750,000 · 결정 6,250,000(종전 12,500,000) · 기준선 15,000,000 |
 * | DL-18b | 사망 안분 전액 멸실(손실 1억) → ⑤_prior 250,000,000(min 상한) · 한도 40,000,000 · 결정 0(종전 10,000,000) |
 * | DL-18c | 사망 안분 2-스트림 parity(창업자금 5억 추가) → ordinaryStreamTax·⑤_prior가 main과 같음 |
 * | DL-18c' | 특례 자산 손실 1억(적격) → 일반 스트림 몫만 안분 base: ⑤_prior 262,500,000 · 결정 15,000,000 · 안분 안내 없음 |
 * | DL-18c'' | 같은 손실 미적격(15세) → 일반 스트림 합류: 과세표준 750,000,000 · ⑤_prior 283,333,333 · 결정 117,000,000 |
 * | DL-19a | R-6 탈락 + 손실 3천만→ ⑤_prior 280,000,000(3억 − 2020 회차에 늘어난 공제 2천만) · 한도 47,250,000 · 결정 6,750,000 · 사망 안내 없음 |
 * | DL-19b | R-6 탈락 + 손실 7천만 → ⑤_prior 280,000,000(min) · 한도 46,000,000 = ⑦ · 결정 0 |
 * | DL-19c | R-6 2-스트림 parity → ordinaryStreamTax 6,750,000 / 0 |
 * | DL-19d | R-6 + 직전 회차 자체 §54(엔진 계산 ⑤ 1,150,000,000 · ⑦ 300,000,000) → ⑤_prior 180,000,000(= 직전 ⑤ − 탈락 ⑤) · 결정 29,142,858 + 직전 회차 안내 |
 * | DL-20  | 사망 안분 + 세대생략(2015 조부모, §57⑩ 한도) → 할증 한도도 ⑤_prior로 움직임: 손실 5천만 결정 8,125,000(종전 16,250,000) |
 * | DL-21  | 사망·탈락 경로가 없으면 두 안내 모두 없음 · 경로가 있으면 §54 0이어도 직전 회차 안내만 |
 */
import { describe, expect, it } from "vitest";
import { calcGiftTax } from "@/lib/tax-engine/gift-tax";
import {
  GIFT_DISASTER_LOSS_DECEASED_PRIOR_NOTICE,
  GIFT_DISASTER_LOSS_PRIOR_ROUND_NOTICE,
} from "@/lib/tax-engine/deductions/gift-disaster-loss-deduction";
import type { GiftDonorRelation, GiftTaxInput, PriorGift } from "@/lib/tax-engine/types/inheritance-gift.types";

/** 금번(또는 그 회차) 현금 증여 — 손실 > 0이면 현금에 §54 입력, 창업자금이 있으면 2-스트림 */
function input(
  giftDate: string,
  donor: GiftDonorRelation,
  cash: number,
  priors: PriorGift[],
  opts: { loss?: number; disasterDate?: string; startupFund?: number; fundLoss?: number; doneeAge?: number } = {},
): GiftTaxInput {
  const giftItems: GiftTaxInput["giftItems"] = [
    {
      id: "cash", category: "cash", name: "현금", marketValue: cash,
      ...(opts.startupFund ? { isSpecialTreatmentAsset: false } : {}),
      ...(opts.loss ? { giftDisasterLoss: { lossValue: opts.loss, disasterDate: opts.disasterDate ?? "" } } : {}),
    },
  ];
  if (opts.startupFund) {
    giftItems.push({
      id: "fund", category: "cash", name: "창업자금", marketValue: opts.startupFund, isSpecialTreatmentAsset: true,
      ...(opts.fundLoss ? { giftDisasterLoss: { lossValue: opts.fundLoss, disasterDate: opts.disasterDate ?? "" } } : {}),
    });
  }
  return {
    giftDate,
    donorRelation: "lineal_ascendant_adult",
    donor,
    giftItems,
    priorGiftsWithin10Years: priors,
    isGenerationSkip: donor === "grandparent",
    isMinorDonee: false,
    deductionInput: { donorRelation: "lineal_ascendant_adult" },
    creditInput: opts.startupFund
      ? { isFiledOnTime: false, specialTreatment: "startup", specialTreatmentDoneeAge: opts.doneeAge ?? 30, specialTreatmentDonorAge: 65 }
      : { isFiledOnTime: false },
  };
}

/** 그 회차를 메인 경로로 계산한 값을 사전증여 행으로 */
function priorOf(
  giftDate: string,
  donor: GiftDonorRelation,
  amount: number,
  priors: PriorGift[],
  opts: { loss?: number; disasterDate?: string } = {},
): PriorGift {
  const r = calcGiftTax(input(giftDate, donor, amount, priors, opts));
  return {
    giftDate, donor, isHeir: false, giftAmount: amount,
    giftTaxPaid: r.finalTax, computedTax: r.computedTax, giftTaxBase: r.taxBase,
    additionalGenerationSkipSurcharge: r.generationSkipSurcharge,
  };
}

const CUR = "2024-01-01";
const DISASTER = "2024-02-01"; // 신고기한 2024-04-30 안

describe("DL-18 증여자 사망 합산제외 안분 경로 × 금번 §54", () => {
  // 부 2020 2억(2022-06-01 사망) · 모 2021 3억(부 합산) → 금번 모 2024 현금 1억, 기한 후 신고
  const pf = priorOf("2020-01-01", "father", 200_000_000, []);
  const pm = priorOf("2021-01-01", "mother", 300_000_000, [pf]);
  const pfD: PriorGift = { ...pf, donorDeceasedDate: "2022-06-01" };
  const run = (loss: number, startupFund?: number) =>
    calcGiftTax(input(CUR, "mother", 100_000_000, [pfD, pm], { loss, disasterDate: DISASTER, startupFund }));

  it("기준선 §54 0 — 종전 값 불변(15,000,000 · ⑤_prior 262,500,000) · 안분 안내 없음", () => {
    const r = run(0);
    expect(r.taxBase).toBe(350_000_000);
    expect(r.priorGiftCreditDetail?.priorComputedTax).toBe(48_000_000);
    expect(r.priorGiftCreditDetail?.priorAddedTaxBase).toBe(262_500_000);
    expect(r.priorGiftCreditDetail?.creditLimit).toBe(45_000_000);
    expect(r.finalTax).toBe(15_000_000);
    expect(r.warnings).not.toContain(GIFT_DISASTER_LOSS_DECEASED_PRIOR_NOTICE);
    expect(r.warnings).toContain(GIFT_DISASTER_LOSS_PRIOR_ROUND_NOTICE);
  });

  it("DL-18a 손실 5천만 → ⑤_prior = min(3억, 3.5억 × 3/4) = 262,500,000 · 결정 6,250,000 (종전 225,000,000 · 12,500,000)", () => {
    const r = run(50_000_000);
    expect(r.disasterLossDeduction).toBe(50_000_000);
    expect(r.taxBase).toBe(300_000_000);
    expect(r.computedTax).toBe(50_000_000);
    expect(r.priorGiftCreditDetail?.priorComputedTax).toBe(48_000_000);
    expect(r.priorGiftCreditDetail?.priorAddedTaxBase).toBe(262_500_000);
    // 한도 = 50,000,000 × 262,500,000 / 300,000,000
    expect(r.priorGiftCreditDetail?.creditLimit).toBe(43_750_000);
    expect(r.finalTax).toBe(6_250_000);
    expect(r.warnings.filter((w) => w === GIFT_DISASTER_LOSS_DECEASED_PRIOR_NOTICE)).toHaveLength(1);
    expect(r.warnings.filter((w) => w === GIFT_DISASTER_LOSS_PRIOR_ROUND_NOTICE)).toHaveLength(1);
  });

  it("DL-18b 전액 멸실(손실 1억) → ⑤_prior = min(2.5억, 2.625억) = 250,000,000 · 결정 0 (종전 10,000,000)", () => {
    const r = run(100_000_000);
    expect(r.taxBase).toBe(250_000_000);
    expect(r.computedTax).toBe(40_000_000);
    expect(r.priorGiftCreditDetail?.priorAddedTaxBase).toBe(250_000_000);
    expect(r.priorGiftCreditDetail?.creditLimit).toBe(40_000_000);
    expect(r.finalTax).toBe(0);
  });

  it("DL-18c 2-스트림(창업자금 5억 추가) — 일반 스트림이 main과 같은 ⑤_prior·세액", () => {
    for (const [loss, tax] of [[0, 15_000_000], [50_000_000, 6_250_000], [100_000_000, 0]] as const) {
      const main = run(loss);
      const two = run(loss, 500_000_000);
      expect(two.ordinaryStreamTax, `loss ${loss}`).toBe(tax);
      expect(two.priorGiftCreditDetail?.priorAddedTaxBase, `loss ${loss}`).toBe(main.priorGiftCreditDetail?.priorAddedTaxBase);
      expect(two.priorGiftCreditDetail?.creditLimit, `loss ${loss}`).toBe(main.priorGiftCreditDetail?.creditLimit);
      expect(two.warnings.includes(GIFT_DISASTER_LOSS_DECEASED_PRIOR_NOTICE), `loss ${loss}`).toBe(loss > 0);
      expect(two.warnings, `loss ${loss}`).toContain(GIFT_DISASTER_LOSS_PRIOR_ROUND_NOTICE);
    }
  });

  // 2-스트림 호출처는 일반 스트림 몫(ordinaryLossApplied)만 넘겨야 한다 — 특례 자산 손실이 안분 base에 섞이면 ⑤_prior가 움직인다
  const runFundLoss = (doneeAge: number) =>
    calcGiftTax(input(CUR, "mother", 100_000_000, [pfD, pm], {
      disasterDate: DISASTER, startupFund: 500_000_000, fundLoss: 100_000_000, doneeAge,
    }));

  it("DL-18c' 특례 자산 손실 1억(적격) → 일반 스트림 §54 0: ⑤_prior 262,500,000 · 결정 15,000,000 · 안분 안내 없음", () => {
    const r = runFundLoss(30);
    expect(r.priorGiftCreditDetail?.priorAddedTaxBase).toBe(262_500_000);
    expect(r.ordinaryStreamTax).toBe(15_000_000);
    expect(r.warnings).not.toContain(GIFT_DISASTER_LOSS_DECEASED_PRIOR_NOTICE);
  });

  it("DL-18c'' 같은 손실 미적격(수증자 15세) → 일반 스트림으로 넘어감: 과세표준 750,000,000 · ⑤_prior 283,333,333 · 결정 117,000,000", () => {
    const r = runFundLoss(15);
    expect(r.taxBase).toBe(750_000_000);
    // min(3억, (과세표준 7.5억 + §54 1억) × 가산 3억 / (가산 3억 + 금번 순가액 6억)) = 283,333,333
    expect(r.priorGiftCreditDetail?.priorAddedTaxBase).toBe(283_333_333);
    expect(r.finalTax).toBe(117_000_000);
    expect(r.warnings).toContain(GIFT_DISASTER_LOSS_DECEASED_PRIOR_NOTICE);
  });
});

describe("DL-19 재차증여 탈락(R-6) 경로 × §54 (⑤_prior 산식은 사용자 결정 2026-12-31)", () => {
  // 부 2013 10억 · 부 2020 3억(2013분 합산 ⑤ 1,250,000,000 · ⑦ 340,000,000) → 금번 부 2024 현금 1억
  const p1 = priorOf("2013-01-01", "father", 1_000_000_000, []);
  const p2 = priorOf("2020-01-01", "father", 300_000_000, [p1]);
  const run = (loss: number, startupFund?: number, priors: PriorGift[] = [p1, p2]) =>
    calcGiftTax(input(CUR, "father", 100_000_000, priors, { loss, disasterDate: DISASTER, startupFund }));

  it("픽스처: 직전 회차 ⑤ 1,250,000,000 · ⑦ 340,000,000 · 기준선 12,000,000", () => {
    expect(p2.giftTaxBase).toBe(1_250_000_000);
    expect(p2.computedTax).toBe(340_000_000);
    const r = run(0);
    expect(r.priorGiftCreditDetail?.priorAddedTaxBase).toBe(280_000_000);
    expect(r.finalTax).toBe(12_000_000);
    expect(r.warnings).toContain(GIFT_DISASTER_LOSS_PRIOR_ROUND_NOTICE);
  });

  it("DL-19a 손실 3천만 → ⑤_prior 280,000,000 그대로 · 한도 47,250,000 · 결정 6,750,000 · 사망 안분 안내 없음", () => {
    const r = run(30_000_000);
    expect(r.priorGiftCreditDetail?.priorComputedTax).toBe(109_000_000);
    expect(r.priorGiftCreditDetail?.priorAddedTaxBase).toBe(280_000_000);
    expect(r.priorGiftCreditDetail?.aggregatedTaxBase).toBe(320_000_000);
    expect(r.priorGiftCreditDetail?.creditLimit).toBe(47_250_000);
    expect(r.finalTax).toBe(6_750_000);
    expect(r.warnings).not.toContain(GIFT_DISASTER_LOSS_DECEASED_PRIOR_NOTICE);
    expect(r.warnings).toContain(GIFT_DISASTER_LOSS_PRIOR_ROUND_NOTICE);
  });

  it("DL-19b 손실 7천만 → ⑤_prior = min(과세표준 280,000,000) · 한도 46,000,000 = ⑦ · 결정 0", () => {
    const r = run(70_000_000);
    expect(r.taxBase).toBe(280_000_000);
    expect(r.priorGiftCreditDetail?.priorAddedTaxBase).toBe(280_000_000);
    expect(r.priorGiftCreditDetail?.creditLimit).toBe(46_000_000);
    expect(r.computedTax).toBe(46_000_000);
    expect(r.finalTax).toBe(0);
  });

  it("DL-19c 2-스트림(창업자금 5억 추가) parity → ordinaryStreamTax 6,750,000 / 0", () => {
    for (const [loss, tax] of [[30_000_000, 6_750_000], [70_000_000, 0]] as const) {
      const main = run(loss);
      const two = run(loss, 500_000_000);
      expect(two.ordinaryStreamTax, `loss ${loss}`).toBe(tax);
      expect(two.priorGiftCreditDetail?.priorAddedTaxBase, `loss ${loss}`).toBe(main.priorGiftCreditDetail?.priorAddedTaxBase);
    }
  });

  it("DL-19d 직전 회차 자체 §54(손실 1억) — 새 칸 없이 ⑤_prior 180,000,000(= 직전 ⑤ − 탈락 ⑤) · 결정 29,142,858 + 직전 회차 확인 필요 안내", () => {
    const p2L = priorOf("2020-01-01", "father", 300_000_000, [p1], { loss: 100_000_000, disasterDate: "2020-02-01" });
    expect(p2L.giftTaxBase).toBe(1_150_000_000);
    expect(p2L.computedTax).toBe(300_000_000);
    const r = run(0, undefined, [p1, p2L]);
    expect(r.priorGiftCreditDetail?.priorComputedTax).toBe(69_000_000);
    expect(r.priorGiftCreditDetail?.priorAddedTaxBase).toBe(180_000_000);
    expect(r.finalTax).toBe(29_142_858);
    expect(r.warnings).toContain(GIFT_DISASTER_LOSS_PRIOR_ROUND_NOTICE);
    expect(r.warnings).not.toContain(GIFT_DISASTER_LOSS_DECEASED_PRIOR_NOTICE);
  });
});

describe("DL-20 사망 안분 + 세대생략(2016.2.5. 전 §57 할증 한도) × 금번 §54", () => {
  // 조부 2010 2억(2013-01-01 사망) · 조모 2012 3억(조부 합산, 할증 18,000,000) → 금번 조모 2015-06-01 현금 1억
  const gf = priorOf("2010-01-01", "grandparent", 200_000_000, []);
  const gm = priorOf("2012-01-01", "grandparent", 300_000_000, [gf]);
  const gfD: PriorGift = { ...gf, donorDeceasedDate: "2013-01-01" };
  const run = (loss: number) =>
    calcGiftTax(input("2015-06-01", "grandparent", 100_000_000, [gfD, gm], { loss, disasterDate: "2015-07-01" }));

  it("기준선 §54 0 — 할증 한도 13,500,000 · 결정 19,500,000 (불변)", () => {
    expect(gm.additionalGenerationSkipSurcharge).toBe(18_000_000);
    const r = run(0);
    expect(r.priorGiftCreditDetail?.priorAddedTaxBase).toBe(262_500_000);
    expect(r.generationSkipSurchargeDetail?.surchargeCreditLimit).toBe(13_500_000);
    expect(r.generationSkipSurcharge).toBe(4_500_000);
    expect(r.finalTax).toBe(19_500_000);
  });

  it("손실 5천만 → ⑤_prior 262,500,000이 할증 한도에도 들어감: 15,000,000 × 262.5/300 = 13,125,000 · 결정 8,125,000 (종전 16,250,000)", () => {
    const r = run(50_000_000);
    expect(r.taxBase).toBe(300_000_000);
    expect(r.priorGiftCreditDetail?.priorAddedTaxBase).toBe(262_500_000);
    expect(r.generationSkipSurchargeDetail?.surchargeBase).toBe(15_000_000);
    expect(r.generationSkipSurchargeDetail?.surchargeCreditLimit).toBe(13_125_000);
    expect(r.generationSkipSurcharge).toBe(1_875_000);
    expect(r.priorGiftCreditDetail?.creditLimit).toBe(43_750_000);
    expect(r.finalTax).toBe(8_125_000);
    expect(r.warnings).toContain(GIFT_DISASTER_LOSS_DECEASED_PRIOR_NOTICE);
  });

  it("전액 멸실(손실 1억) → 할증 한도 12,000,000 = 할증액 · 추가 할증 0 · 결정 0", () => {
    const r = run(100_000_000);
    expect(r.priorGiftCreditDetail?.priorAddedTaxBase).toBe(250_000_000);
    expect(r.generationSkipSurchargeDetail?.surchargeCreditLimit).toBe(12_000_000);
    expect(r.generationSkipSurcharge).toBe(0);
    expect(r.finalTax).toBe(0);
  });
});

describe("DL-21 안내 유무 — 사망·탈락 경로가 없으면 없음", () => {
  it("모 단독 2021 3억 → 금번 모 1억 + 손실 5천만: 두 안내 모두 없음(일반 경로 결정 10,000,000)", () => {
    const pmAlone = priorOf("2021-01-01", "mother", 300_000_000, []);
    const r = calcGiftTax(input(CUR, "mother", 100_000_000, [pmAlone], { loss: 50_000_000, disasterDate: DISASTER }));
    expect(r.finalTax).toBe(10_000_000);
    expect(r.warnings).not.toContain(GIFT_DISASTER_LOSS_DECEASED_PRIOR_NOTICE);
    expect(r.warnings).not.toContain(GIFT_DISASTER_LOSS_PRIOR_ROUND_NOTICE);
  });

  it("사전증여 없음 + 손실 → 두 안내 모두 없음", () => {
    const r = calcGiftTax(input(CUR, "mother", 100_000_000, [], { loss: 50_000_000, disasterDate: DISASTER }));
    expect(r.warnings).not.toContain(GIFT_DISASTER_LOSS_DECEASED_PRIOR_NOTICE);
    expect(r.warnings).not.toContain(GIFT_DISASTER_LOSS_PRIOR_ROUND_NOTICE);
  });
});
