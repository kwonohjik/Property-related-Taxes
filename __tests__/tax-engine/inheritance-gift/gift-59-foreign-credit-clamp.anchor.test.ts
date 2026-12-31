/**
 * 증여세 §59 외국납부세액공제 — §54와의 관계 고정 · 잔액 클램핑 · 라벨 · 일반분 한정 안내 anchor (2026-12-19).
 *
 * 근거: 상증법 §59 「증여세산출세액에서 공제」 → 상증령 §48(§21① 준용).
 *   한도 = 증여세산출세액(할증 제외) × (해당 외국의 법령에 따른 과세표준 ÷ 증여세 과세표준).
 *   분모는 §53·§54·감정평가수수료를 뺀 증여세 과세표준(엔진 taxBase), 분자는 외국 법령상 과세표준(입력값 그대로).
 * 실제 공제는 별지 제10호 공제 순서(㊷ 기납부 → ㊸ 외국납부)상 남은 산출세액(할증 제외) − §58 공제를 넘지 않는다
 *   (상속 §29와 같은 기준 — 사용자 결정 2026-12-28 Q-2. 종전에는 할증에서도 뺐다).
 * 사용자 결정(2026-12-19): 특례분(2-스트림)·합산배제분이 따로 계산되면 공제는 지금처럼 일반분에서만 하고 확인 필요 안내.
 *
 * 공통 사실: 증여 2025-03-10 · 부 → 성년 자녀(공제 5천만) · 기한 내 신고(§69 3%).
 *
 * | # | 주장 |
 * |---|---|
 * | FX-54-1 | 건물 3억 · §54 3천만 · 외국세액 1천만 · 분자 2.2억 → 한도 분모 220,000,000 · 공제 10,000,000 · 결정 23,280,000 |
 * | FX-54-2 | 현금 1억(국외) + 건물 2억(§54 3천만) · 외국세액 3천만 · 분자 1억 → 공제 15,454,545 · 결정 17,989,092 · 손실을 국외 재산에 둬도 같다 |
 * | FX-CLAMP | 한도 계산액이 남은 산출세액을 넘으면 그 세액까지만 — ㊸ = 34,000,000(종전 46,363,636) · 결정 0 불변 · §54 없어도 · 세대생략 · §58 뒤 |
 * | FX-LABEL | 증여 계산의 한도 행은 증여세 용어 — 「상속」이 없다 |
 * | FX-2S·FX-AE | 특례분·합산배제분이 있으면 일반분 한정 안내 1회 · 특례만·합산배제만이면 공제 0 + 안내 · 외국세액 없거나 별도 계산 없으면 안내 없음 |
 */
import { describe, expect, it } from "vitest";
import { calcGiftTax } from "@/lib/tax-engine/gift-tax";
import { calcGiftTaxCredits } from "@/lib/tax-engine/inheritance-gift-tax-credit";
import { GIFT_FOREIGN_CREDIT_ORDINARY_ONLY_NOTICE } from "@/lib/tax-engine/credits/foreign-tax-credit";
import type { GiftTaxInput, GiftTaxResult } from "@/lib/tax-engine/types/inheritance-gift.types";

const GIFT_DATE = "2025-03-10";
const OK_DATE = "2025-04-20";

const gift = (
  items: unknown[],
  opts: { creditInput?: Record<string, unknown>; donor?: string; isGenerationSkip?: boolean } = {},
): GiftTaxResult =>
  calcGiftTax({
    giftDate: GIFT_DATE, donorRelation: "lineal_descendant", donor: opts.donor ?? "father",
    giftItems: items, priorGiftsWithin10Years: [], isGenerationSkip: opts.isGenerationSkip ?? false, isMinorDonee: false,
    deductionInput: { donorRelation: "lineal_descendant" }, creditInput: { isFiledOnTime: true, ...opts.creditInput },
  } as unknown as GiftTaxInput);

const foreign = (paid: number, base: number) => ({ creditInput: { foreignTaxPaid: paid, foreignGiftTaxBase: base } });
const loss = (lossValue: number) => ({ giftDisasterLoss: { lossValue, disasterDate: OK_DATE } });
const bld = (value: number, extra: Record<string, unknown> = {}) =>
  ({ id: "b", category: "real_estate_building", name: "건물", marketValue: value, ...extra });
const cash = (value: number, id = "c") => ({ id, category: "cash", name: "현금", marketValue: value });
const row = (r: GiftTaxResult, n: string) => r.besshi10Rows?.find((x) => x.number === n);
const limitStep = (r: GiftTaxResult) => r.breakdown.find((b) => b.label.startsWith("공제 한도"));
const count = (ws: string[], w: string) => ws.filter((x) => x === w).length;

describe("FX-54 §54와 §59 한도 비율", () => {
  it("FX-54-1 분모는 §54를 뺀 과세표준 220,000,000 · 공제 10,000,000 · 결정 23,280,000", () => {
    const r = gift([bld(300_000_000, loss(30_000_000))], foreign(10_000_000, 220_000_000));
    expect(r.taxBase).toBe(220_000_000);
    expect(r.computedTax).toBe(34_000_000);
    expect(limitStep(r)?.note).toBe("34,000,000 × (220,000,000 ÷ 220,000,000)");
    expect(r.creditDetail.foreignTaxCredit).toBe(10_000_000);
    expect(r.finalTax).toBe(23_280_000); // (34,000,000 − 10,000,000) − 3% 720,000
  });

  it("FX-54-2 분자는 입력값 그대로(§54 재차감 없음) — 손실이 국내 재산이든 국외 재산이든 같다", () => {
    const domesticLoss = gift([cash(100_000_000), bld(200_000_000, loss(30_000_000))], foreign(30_000_000, 100_000_000));
    expect(limitStep(domesticLoss)?.note).toBe("34,000,000 × (100,000,000 ÷ 220,000,000)");
    expect(domesticLoss.creditDetail.foreignTaxCredit).toBe(15_454_545);
    expect(domesticLoss.finalTax).toBe(17_989_092); // (34,000,000 − 15,454,545) − 3% 556,363
    const foreignLoss = gift([cash(200_000_000), bld(100_000_000, loss(30_000_000))], foreign(30_000_000, 100_000_000));
    expect(foreignLoss.creditDetail.foreignTaxCredit).toBe(15_454_545);
    expect(foreignLoss.finalTax).toBe(17_989_092);
  });
});

describe("FX-CLAMP 외국납부세액공제는 남은 산출세액을 넘지 않는다", () => {
  it("건물 3억 · §54 3천만 · 외국세액 5천만 · 분자 3억 → 한도 계산액 46,363,636 > 산출세액 34,000,000 → ㊸ 34,000,000 · 결정 0", () => {
    const r = gift([bld(300_000_000, loss(30_000_000))], foreign(50_000_000, 300_000_000));
    expect(limitStep(r)?.amount).toBe(46_363_636);
    expect(r.creditDetail.foreignTaxCredit).toBe(34_000_000);
    expect(row(r, "㊸")?.amount).toBe(34_000_000);
    expect(row(r, "㊸")!.amount).toBeLessThanOrEqual(row(r, "㊳")!.amount);
    expect(r.totalTaxCredit).toBe(34_000_000);
    expect(row(r, "㊶")?.amount).toBe(34_000_000);
    expect(r.finalTax).toBe(0);
    // §58 공제가 없으면 「기납부세액공제 뒤」를 붙이지 않는다
    const clampStep = r.breakdown.find((b) => b.label === "외국납부세액공제 — 산출세액까지만 공제");
    expect(clampStep?.amount).toBe(34_000_000);
    expect(clampStep?.note).toBe("한도 계산액 46,363,636, 남은 산출세액 34,000,000");
    expect(r.breakdown.some((b) => b.label.includes("기납부세액공제 뒤"))).toBe(false);
  });

  it("§54 없이도(§53이 국내 분모만 줄여 비율 1.2) 외국세액 5천만 → 48,000,000이 아니라 40,000,000", () => {
    const r = gift([bld(300_000_000)], foreign(50_000_000, 300_000_000));
    expect(r.computedTax).toBe(40_000_000);
    expect(limitStep(r)?.amount).toBe(48_000_000);
    expect(r.creditDetail.foreignTaxCredit).toBe(40_000_000);
    expect(r.finalTax).toBe(0);
  });

  it("세대생략: 할증을 뺀 산출세액 34,000,000까지만 — 할증 10,200,000은 남는다(종전 공제 44,200,000 · 결정 0)", () => {
    const r = gift([bld(300_000_000, loss(30_000_000))], { ...foreign(50_000_000, 300_000_000), donor: "grandparent", isGenerationSkip: true });
    expect(r.computedTax).toBe(34_000_000);
    expect(r.generationSkipSurcharge).toBe(10_200_000);
    expect(limitStep(r)?.amount).toBe(46_363_636);
    expect(r.creditDetail.foreignTaxCredit).toBe(34_000_000);
    expect(row(r, "㊸")!.amount).toBe(34_000_000);
    expect(r.finalTax).toBe(9_894_000); // 10,200,000 − 3% 306,000
    expect(r.breakdown.some((b) => b.label === "외국납부세액공제 — 산출세액(세대생략 할증 제외)까지만 공제")).toBe(true);
  });

  it("§58 기납부세액공제 뒤 남은 세액 기준: 산출세액 34,000,000 − §58 10,000,000 = 24,000,000까지만", () => {
    const c = calcGiftTaxCredits({
      creditInput: { isFiledOnTime: true, foreignTaxPaid: 50_000_000, foreignGiftTaxBase: 300_000_000 },
      computedTax: 34_000_000,
      generationSkipSurcharge: 0,
      giftDate: GIFT_DATE,
      priorGiftComputedTax: 10_000_000,
      priorGiftAddedTaxBase: 100_000_000,
      aggregatedTaxBase: 220_000_000,
    });
    expect(c.giftTaxCredit).toBe(10_000_000);
    expect(c.foreignTaxCredit).toBe(24_000_000);
    expect(c.filingCredit).toBe(0);
    expect(c.totalCredit).toBe(34_000_000);
    const clampStep = c.breakdown.find((b) => b.label === "외국납부세액공제 — 기납부세액공제 뒤 남은 산출세액까지만 공제");
    expect(clampStep?.amount).toBe(24_000_000);
  });

  it("한도 안이면 그대로(클램핑 행 없음)", () => {
    const r = gift([bld(300_000_000, loss(30_000_000))], foreign(10_000_000, 220_000_000));
    expect(r.breakdown.some((b) => b.label.endsWith("산출세액까지만 공제"))).toBe(false);
  });
});

describe("FX-LABEL 증여 한도 행은 증여세 용어", () => {
  it("한도 행 라벨에 증여세산출세액·국외 증여재산 과세표준 — 「상속」 없음", () => {
    const r = gift([bld(300_000_000)], foreign(10_000_000, 100_000_000));
    const label = limitStep(r)!.label;
    expect(label).toBe(
      "공제 한도 — 증여세산출세액(세대생략 할증 제외)에 증여세 과세표준 중 국외 증여재산 과세표준이 차지하는 비율을 곱한 금액",
    );
    expect(label).not.toContain("상속");
  });
});

describe("FX-2S·FX-AE 특례분·합산배제분이 있으면 일반분 한정 안내", () => {
  const STARTUP = { isFiledOnTime: true, specialTreatment: "startup", specialTreatmentDoneeAge: 30, specialTreatmentDonorAge: 65 };
  const FUND = (value: number) =>
    ({ id: "fund", category: "other", name: "창업자금 현물", marketValue: value, isSpecialTreatmentAsset: true });
  const ORD = () => ({ ...bld(300_000_000), id: "ord", isSpecialTreatmentAsset: false });
  const NOM = { id: "t", category: "other", name: "명의신탁", marketValue: 300_000_000, isAggregationExcludedGift: true, aggregationExcludedClass: "nominee_trust" };

  it("FX-2S-1 일반 건물 + 창업자금 15억 · 외국세액 2천만 → 일반분에서 2천만 공제(119,400,000) + 안내 1회", () => {
    const r = gift([ORD(), FUND(1_500_000_000)], { creditInput: { ...STARTUP, foreignTaxPaid: 20_000_000, foreignGiftTaxBase: 1_000_000_000 } });
    expect(r.specialTreatmentEligible).toBe(true);
    expect(r.creditDetail.foreignTaxCredit).toBe(20_000_000);
    expect(r.finalTax).toBe(119_400_000);
    expect(count(r.warnings, GIFT_FOREIGN_CREDIT_ORDINARY_ONLY_NOTICE)).toBe(1);
  });

  it("FX-2S-2 창업자금만 · 외국세액 2천만 → 일반분 세액이 없어 공제 0(100,000,000) + 안내", () => {
    const r = gift([FUND(1_500_000_000)], { creditInput: { ...STARTUP, foreignTaxPaid: 20_000_000, foreignGiftTaxBase: 1_000_000_000 } });
    expect(r.creditDetail.foreignTaxCredit).toBe(0);
    expect(r.finalTax).toBe(100_000_000);
    expect(count(r.warnings, GIFT_FOREIGN_CREDIT_ORDINARY_ONLY_NOTICE)).toBe(1);
  });

  it("FX-2S-3 외국세액 없으면 안내 없음 · 특례 미적격(수증자 10세)이면 전부 일반분이라 안내 없음", () => {
    expect(gift([ORD(), FUND(1_500_000_000)], { creditInput: STARTUP }).warnings).not.toContain(GIFT_FOREIGN_CREDIT_ORDINARY_ONLY_NOTICE);
    const young = gift([ORD(), FUND(1_500_000_000)], {
      creditInput: { ...STARTUP, specialTreatmentDoneeAge: 10, foreignTaxPaid: 20_000_000, foreignGiftTaxBase: 1_000_000_000 },
    });
    expect(young.specialTreatmentEligible).toBe(false);
    expect(young.warnings).not.toContain(GIFT_FOREIGN_CREDIT_ORDINARY_ONLY_NOTICE);
  });

  it("FX-AE-1 일반 건물 + 명의신탁 · 외국세액 → 안내 1회 · 합산배제 스트림은 공제하지 않는다", () => {
    const r = gift([bld(300_000_000), NOM], foreign(10_000_000, 100_000_000));
    expect(count(r.warnings, GIFT_FOREIGN_CREDIT_ORDINARY_ONLY_NOTICE)).toBe(1);
    expect(r.creditDetail.foreignTaxCredit).toBe(10_000_000);
    expect(gift([bld(300_000_000), NOM]).warnings).not.toContain(GIFT_FOREIGN_CREDIT_ORDINARY_ONLY_NOTICE);
  });

  it("FX-AE-1b 명의신탁만 · 외국세액 → 일반분 세액이 없어 공제 0 · 결정 48,500,000(외국세액 없을 때와 같다) · 안내 1회", () => {
    const r = gift([NOM], foreign(10_000_000, 100_000_000));
    expect(r.creditDetail.foreignTaxCredit).toBe(0);
    expect(row(r, "㊸")?.amount ?? 0).toBe(0);
    expect(r.finalTax).toBe(48_500_000);
    expect(gift([NOM]).finalTax).toBe(48_500_000);
    expect(count(r.warnings, GIFT_FOREIGN_CREDIT_ORDINARY_ONLY_NOTICE)).toBe(1);
  });

  it("FX-AE-2 특례 + 합산배제 + 외국세액 → 안내는 한 번만", () => {
    const r = gift([ORD(), FUND(1_500_000_000), NOM], { creditInput: { ...STARTUP, foreignTaxPaid: 20_000_000, foreignGiftTaxBase: 1_000_000_000 } });
    expect(count(r.warnings, GIFT_FOREIGN_CREDIT_ORDINARY_ONLY_NOTICE)).toBe(1);
  });

  it("FX-AE-3 별도 계산 없는 일반 증여 + 외국세액 → 안내 없음", () => {
    expect(gift([bld(300_000_000)], foreign(10_000_000, 100_000_000)).warnings).not.toContain(GIFT_FOREIGN_CREDIT_ORDINARY_ONLY_NOTICE);
  });
});
