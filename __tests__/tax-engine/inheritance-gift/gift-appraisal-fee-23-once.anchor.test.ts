/**
 * 증여 감정평가수수료 2·3호 — 일반 + 합산배제 스트림 이중 공제 회귀 (2026-12-18)
 *
 * 결함: 수수료 입력은 폼 전역 1건인데 두 스트림이 각각 calcAppraisalFeeDeduction을 불렀다. 1호는 M-2 가드
 * (감정가 자산이 있는 스트림만)로 한 번만 빠졌지만 2·3호는 요건이 없어 두 스트림에서 모두 빠졌다
 * (2호 800만 → 일반 −800만 + 합산배제 −800만).
 * 규칙: 일반 스트림에 증여재산이 있으면 일반, 없으면 합산배제 스트림이 2·3호를 공제(appraisalFee23GoesToMainStream).
 *   일반이 맡았어도 일반 과세가액(공제 후)이 흡수하지 못한 2·3호는 합산배제 스트림으로 넘긴다(mainStreamAppraisalFee) —
 *   넘기지 않으면 공제가 한 번도 효과를 내지 않는다(독립 검토 실측: 일반 3천만 + 명의신탁 3억, 2호 800만 → +1,552,000).
 *
 * 기대값(손계산, 증여일 2025-01-01 · 직계존속 → 성년 · 기한 내 신고 §69 3%):
 *   일반 8억: (8억 − 공제 5천만 − 2호 800만) = 7.42억 × 30% − 6천만 = 162,600,000 − 3% 4,878,000 = 157,722,000
 *   일반 8억 · 3호 500만: 7.45억 × 30% − 6천만 = 163,500,000 − 4,905,000 = 158,595,000
 *   명의신탁(합산배제) 3억, 공제 없음: 3억 × 20% − 1천만 = 50,000,000 − 1,500,000 = 48,500,000
 *   명의신탁 3억 · 2호 800만: 2.92억 × 20% − 1천만 = 48,400,000 − 1,452,000 = 46,948,000
 *   명의신탁 3억(감정가) · 1호 300만: 2.97억 × 20% − 1천만 = 49,400,000 − 1,482,000 = 47,918,000
 *   일반 5,400만 + 명의신탁 3억 · 2호 800만: 일반 공제 후 400만 — 과세최저한 50만 때문에 3,500,001원만 흡수해도
 *     과세표준 499,999 → 0. 나머지 4,499,999원을 명의신탁에서: 295,500,001 × 20% = 59,100,000(절사) − 1천만
 *     = 49,100,000 − 3% 1,473,000 = 47,627,000
 */
import { describe, expect, it } from "vitest";
import { calcGiftTax } from "@/lib/tax-engine/gift-tax";
import { INITIAL_FORM } from "@/components/calc/gift-tax-form-shared";
import type { FormState } from "@/components/calc/gift-tax-form-shared";
import { buildGiftTaxInput } from "@/lib/calc/gift-api";
import { calcAggregationExcludedStream } from "@/lib/tax-engine/gift-aggregation-excluded-stream";
import { splitAggregationExcludedTaxes } from "@/lib/tax-engine/gift-penalty-streams";
import { DEFAULT_INHERITANCE_GIFT_BRACKETS } from "@/lib/tax-engine/inheritance-gift-common";
import type { GiftTaxInput, GiftTaxResult, EstateItem, AppraisalFeeInput } from "@/lib/tax-engine/types/inheritance-gift.types";

const input = (items: unknown[], fee?: AppraisalFeeInput): GiftTaxInput =>
  ({
    giftDate: "2025-01-01", donorRelation: "lineal_descendant", donor: "father",
    giftItems: items, priorGiftsWithin10Years: [], isGenerationSkip: false, isMinorDonee: false,
    deductionInput: { donorRelation: "lineal_descendant" }, creditInput: { isFiledOnTime: true },
    ...(fee ? { appraisalFee: fee } : {}),
  }) as unknown as GiftTaxInput;
const ORD = { id: "n", category: "other", name: "일반", marketValue: 800_000_000 };
const NOM = { id: "t", category: "other", name: "명의신탁", marketValue: 300_000_000, isAggregationExcludedGift: true, aggregationExcludedClass: "nominee_trust" };
const NOM_APPR = { ...NOM, valuationMethod: "appraisal", appraisalValue: 300_000_000 };

const exclFees = (r: GiftTaxResult) =>
  (r.aggregationExcludedDetail?.breakdown ?? []).filter((b) => b.label.includes("감정평가")).map((b) => b.amount);

describe("일반 + 합산배제 — 2·3호는 일반 스트림에서 한 번만", () => {
  it("2호 800만: 결정세액 157,722,000 + 48,500,000 = 206,222,000 · 합산배제 쪽 수수료 행 없음", () => {
    const r = calcGiftTax(input([ORD, NOM], { unlistedStockAppraisalFees: [8_000_000] }));
    expect(r.appraisalFeeDeduction).toBe(8_000_000);
    expect(exclFees(r)).toEqual([]);
    expect(r.aggregationExcludedDetail?.finalTax).toBe(48_500_000);
    expect(r.finalTax).toBe(206_222_000);
  });

  it("3호 500만: 158,595,000 + 48,500,000 = 207,095,000", () => {
    const r = calcGiftTax(input([ORD, NOM], { tangibleAppraisalFee: 5_000_000 }));
    expect(exclFees(r)).toEqual([]);
    expect(r.finalTax).toBe(207_095_000);
  });

  it("짝: 일반 단독 2호 800만 = 157,722,000 (회귀 없음)", () => {
    expect(calcGiftTax(input([ORD], { unlistedStockAppraisalFees: [8_000_000] })).finalTax).toBe(157_722_000);
  });
});

const CASH = (v: number) => ({ id: "n", category: "other", name: "일반", marketValue: v });

describe("일반 과세가액이 흡수하지 못한 2·3호는 합산배제로 넘긴다", () => {
  it("일반 3천만(공제 이하) + 명의신탁 3억 · 2호 800만 → 전부 넘김: 46,948,000 · 일반 공제 0", () => {
    const r = calcGiftTax(input([CASH(30_000_000), NOM], { unlistedStockAppraisalFees: [8_000_000] }));
    expect(r.appraisalFeeDeduction ?? 0).toBe(0);
    expect(exclFees(r)).toEqual([-8_000_000]);
    expect(r.finalTax).toBe(46_948_000);
  });

  it("일반 5,400만 + 명의신탁 3억 · 2호 800만 → 일반 3,500,001 흡수(과세표준 499,999 → 0) · 넘김 4,499,999: 47,627,000", () => {
    const r = calcGiftTax(input([CASH(54_000_000), NOM], { unlistedStockAppraisalFees: [8_000_000] }));
    expect(r.appraisalFeeDeduction).toBe(3_500_001);
    expect(exclFees(r)).toEqual([-4_499_999]);
    expect(r.aggregationExcludedDetail?.finalTax).toBe(47_627_000);
    expect(r.finalTax).toBe(47_627_000);
  });

  it("과세최저한(50만) — 일반 5,030만(공제 후 30만, 어차피 과세표준 0) + 명의신탁 3억 · 2호 800만 → 전부 넘김 46,948,000", () => {
    const r = calcGiftTax(input([CASH(50_300_000), NOM], { unlistedStockAppraisalFees: [8_000_000] }));
    expect(r.appraisalFeeDeduction ?? 0).toBe(0);
    expect(exclFees(r)).toEqual([-8_000_000]);
    expect(r.finalTax).toBe(46_948_000);
  });

  it("과세최저한 경계 — 일반 5,100만(공제 후 100만): 일반은 500,001원만 흡수(과세표준 499,999 → 0), 7,499,999원 넘김", () => {
    const r = calcGiftTax(input([CASH(51_000_000), NOM], { unlistedStockAppraisalFees: [8_000_000] }));
    expect(r.appraisalFeeDeduction).toBe(500_001);
    expect(exclFees(r)).toEqual([-7_499_999]);
  });

  it("1호는 넘기지 않고 흡수 여력에서 먼저 뺀다 — 일반 5,400만(감정가) · 1호 300만 + 2호 800만 + 명의신탁 3억", () => {
    // 공제 후 400만 − 1호 300만 = 100만 → 2호는 100만 − 50만 + 1 = 500,001원 흡수 → 일반 합계 3,500,001 · 넘김 7,499,999
    const APPR = { ...CASH(54_000_000), valuationMethod: "appraisal", appraisalValue: 54_000_000 };
    const r = calcGiftTax(input([APPR, NOM], { realEstateAppraisalFee: 3_000_000, unlistedStockAppraisalFees: [8_000_000] }));
    expect(r.appraisalFeeDeduction).toBe(3_500_001);
    expect(exclFees(r)).toEqual([-7_499_999]);
  });

  it("짝: 합산배제가 없으면 넘기지 않는다 — 일반 3천만 단독 · 2호 800만 → 공제 표시 800만 · 넘김 행 없음", () => {
    const r = calcGiftTax(input([CASH(30_000_000)], { unlistedStockAppraisalFees: [8_000_000] }));
    expect(r.appraisalFeeDeduction).toBe(8_000_000);
    expect(r.appraisalFeeDetail?.breakdown.some((b) => b.label.includes("합산배제"))).toBe(false);
    expect(r.finalTax).toBe(0);
  });

  it("3호도 같다 — 일반 3천만 + 명의신탁 3억 · 3호 500만 → 넘김 500만", () => {
    const r = calcGiftTax(input([CASH(30_000_000), NOM], { tangibleAppraisalFee: 5_000_000 }));
    expect(exclFees(r)).toEqual([-5_000_000]);
    expect(r.appraisalFeeDeduction ?? 0).toBe(0);
  });
});

describe("합산배제만 — 2·3호는 합산배제 스트림이 공제", () => {
  it("명의신탁 3억 · 2호 800만 = 46,948,000 · 일반 스트림 수수료 0", () => {
    const r = calcGiftTax(input([NOM], { unlistedStockAppraisalFees: [8_000_000] }));
    expect(exclFees(r)).toEqual([-8_000_000]);
    expect(r.appraisalFeeDeduction ?? 0).toBe(0);
    expect(r.finalTax).toBe(46_948_000);
  });
});

describe("일반 스트림에 이번 증여재산이 없으면 사전증여 합산액이 있어도 합산배제가 맡는다", () => {
  it("명의신탁 3억 + 같은 증여자 사전증여 2억(일반 스트림 합산) · 2호 800만 → 46,948,000 · 일반 공제 0", () => {
    const inp = {
      ...input([NOM], { unlistedStockAppraisalFees: [8_000_000] }),
      priorGiftsWithin10Years: [{
        giftDate: "2022-01-01", donor: "father", isHeir: true,
        giftAmount: 200_000_000, giftTaxBase: 150_000_000, giftTaxPaid: 20_000_000, computedTax: 20_000_000,
      }],
    } as unknown as GiftTaxInput;
    const r = calcGiftTax(inp);
    expect(r.appraisalFeeDeduction ?? 0).toBe(0);
    expect(exclFees(r)).toEqual([-8_000_000]);
    expect(r.finalTax).toBe(46_948_000);
  });
});

describe("가산세·분납용 명의신탁 몫 분리도 같은 배분 (splitAggregationExcludedTaxes)", () => {
  it("합산배제만(명의신탁 3억 + 일반 합산배제 1억) · 2호 800만 → 명의신탁 몫 = 명의신탁 단독 2호 공제 46,948,000", () => {
    const OTHER = { id: "g", category: "other", name: "합산배제", marketValue: 100_000_000, isAggregationExcludedGift: true, aggregationExcludedClass: "general" };
    const inp = input([NOM, OTHER], { unlistedStockAppraisalFees: [8_000_000] });
    const items = inp.giftItems;
    const stream = calcAggregationExcludedStream(items, inp, DEFAULT_INHERITANCE_GIFT_BRACKETS, false, "all");
    const split = splitAggregationExcludedTaxes(items, stream, inp, DEFAULT_INHERITANCE_GIFT_BRACKETS, false, "all");
    expect(split.nominee_trust).toBe(46_948_000);
    expect((split.nominee_trust ?? 0) + (split.aggregation_excluded ?? 0)).toBe(stream.finalTax);
  });
});

describe("1호(M-2)는 그대로 — 감정가 자산이 있는 스트림", () => {
  it("합산배제 쪽만 감정가 · 1호 300만 → 합산배제 47,918,000 · 일반 공제 0", () => {
    const r = calcGiftTax(input([ORD, NOM_APPR], { realEstateAppraisalFee: 3_000_000 }));
    expect(exclFees(r)).toEqual([-3_000_000]);
    expect(r.appraisalFeeDeduction ?? 0).toBe(0);
    expect(r.aggregationExcludedDetail?.finalTax).toBe(47_918_000);
  });
});

describe("조특법 특례 2-스트림 경로(gift-tax-two-stream.ts)도 같은 규칙", () => {
  const form = (fee?: AppraisalFeeInput): GiftTaxInput => {
    const f = {
      ...INITIAL_FORM, giftDate: "2025-01-15", donor: "father", specialTreatment: "startup",
      startupInvestmentCompleted: true, specialTreatmentDoneeAge: "30", specialTreatmentDonorAge: "65",
      giftItems: [
        { id: "s", category: "cash", name: "창업자금", marketValue: 1_000_000_000 },
        { id: "o", category: "cash", name: "일반", marketValue: 600_000_000, specialTreatmentExcluded: true },
        NOM,
      ] as unknown as EstateItem[],
    } as FormState;
    return { ...(buildGiftTaxInput(f) as GiftTaxInput), ...(fee ? { appraisalFee: fee } : {}) };
  };

  it("2호 800만: 일반 스트림만 공제 · 합산배제 48,500,000 그대로", () => {
    const without = calcGiftTax(form());
    const r = calcGiftTax(form({ unlistedStockAppraisalFees: [8_000_000] }));
    expect(r.appraisalFeeDeduction).toBe(8_000_000);
    expect(exclFees(r)).toEqual([]);
    expect(r.aggregationExcludedDetail?.finalTax).toBe(48_500_000);
    expect(without.aggregationExcludedDetail?.finalTax).toBe(48_500_000);
  });
});
