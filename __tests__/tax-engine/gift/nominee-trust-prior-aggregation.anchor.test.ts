/**
 * 2004~2018 명의신탁 증여의제 §47② 합산 (일반 스트림) 과
 * §47② 합산기간 — 1999.1.1. 전 증여분은 종전 5년 (상증법 법률 제5582호 부칙 ④: §47②·§53① 합산기간).
 * 설계: docs/02-design/features/gift-nominee-trust-prior-aggregation.engine.design.md (NA)
 */
import { describe, expect, it } from "vitest";

import { aggregatePriorGiftsForGift } from "@/lib/tax-engine/gift-prior-aggregation";
import { calcGiftTax } from "@/lib/tax-engine/gift-tax";
import { calcSimultaneousGifts } from "@/lib/tax-engine/gift-simultaneous";
import { nomineeAggregationGate } from "@/lib/tax-engine/gift-nominee-trust-era";
import { belowThresholdPriorNeedsUsedDeduction } from "@/lib/calc/gift-required-inputs";
import { deceasedDonorPriorNeedsUsedDeduction } from "@/lib/calc/gift-required-inputs";
import { otherGroupSamePoolPriorNeedsUsedDeduction } from "@/lib/calc/gift-required-inputs";
import { GIFT } from "@/lib/tax-engine/legal-codes";
import { validateStep } from "@/components/calc/gift-tax-form-validate";
import { INITIAL_FORM } from "@/components/calc/gift-tax-form-shared";
import type { FormState } from "@/components/calc/gift-tax-form-shared";
import { buildGiftTaxInput } from "@/lib/calc/gift-api";
import { giftTaxInputSchema } from "@/lib/validators/property-valuation-input";
import type { EstateItem } from "@/lib/tax-engine/types/inheritance-gift.types";
import type { GiftDonorRelation } from "@/lib/tax-engine/types/inheritance-gift.types";
import type { GiftTaxInput } from "@/lib/tax-engine/types/inheritance-gift.types";
import type { PriorGift } from "@/lib/tax-engine/types/inheritance-gift.types";

const prior = (giftDate: string, over: Partial<PriorGift> = {}): PriorGift => ({
  giftDate,
  isHeir: false,
  giftAmount: 100_000_000,
  giftTaxPaid: 0,
  donor: "father",
  sameDonorAsCurrent: true,
  giftTaxBase: 50_000_000,
  computedTax: 5_000_000,
  ...over,
});

describe("[NA-11] §47② 합산기간 — 부칙 ④ 경계", () => {
  it.each([
    ["2003-12-31", "1998-12-31", 1],
    ["2004-01-01", "1998-12-31", 0],
    ["2003-12-31", "1998-12-30", 0],
    ["2008-12-31", "1998-12-31", 0],
    ["2008-12-31", "1999-01-01", 1],
    ["2009-01-01", "1999-01-01", 1],
    ["2009-01-02", "1999-01-01", 0],
    ["1998-06-01", "1993-06-01", 1],
    ["1998-06-01", "1993-05-31", 0],
  ])("금번 %s · 사전 %s → 합산 %i건", (current, priorDate, count) => {
    const r = aggregatePriorGiftsForGift([prior(priorDate)], current, "father");
    expect(r.matchedPriorGifts).toHaveLength(count);
  });

  it("10년 안인데 부칙으로 빠진 회차는 echo·경고, 10년 밖은 echo 없음", () => {
    const r = aggregatePriorGiftsForGift([prior("1998-12-31"), prior("1993-01-01")], "2004-01-01", "father");
    expect(r.fiveYearExpired.map((p) => p.giftDate)).toEqual(["1998-12-31"]);
    expect(r.warnings.filter((w) => w.includes(GIFT.AGGREGATION_PERIOD_BEFORE_1999))).toHaveLength(1);
  });

  it("R-6 — 직전회차(2003)의 5년 창에는 있고 금번(2004) 창에는 없는 1998 회차를 뺀다", () => {
    const r = aggregatePriorGiftsForGift(
      [prior("1998-12-31", { computedTax: 1_000_000 }), prior("2003-12-31", { computedTax: 5_000_000 })],
      "2004-12-31",
      "father",
    );
    expect(r.matchedPriorGifts.map((p) => p.giftDate)).toEqual(["2003-12-31"]);
    expect(r.priorRoundHadDropout).toBe(true);
    expect(r.marginalPriorComputedTax).toBe(4_000_000);
  });

  it("R-6 — 직전회차의 5년 창에도 없던 1998 회차는 빼지 않는다", () => {
    const r = aggregatePriorGiftsForGift([prior("1998-06-01"), prior("2004-06-01")], "2008-01-01", "father");
    expect(r.priorRoundHadDropout).toBe(false);
  });

  it.each([
    ["1998-06-01", false],
    ["1999-06-01", true],
  ])("사망 안분 — 직전회차(2004-06-01) 합산창 안의 회차만: 사망자 %s → %s", (priorDate, expected) => {
    const r = aggregatePriorGiftsForGift(
      [prior(priorDate, { donor: "father", donorDeceasedDate: "2005-01-01" }), prior("2004-06-01", { donor: "mother" })],
      "2006-01-01",
      "mother",
    );
    expect(r.priorRoundHadDeceasedExclusion).toBe(expected);
  });
});

describe("§53 후단 ⑧ 술어 — 부칙 ④는 §53① 합산기간에도 적용", () => {
  it.each([
    ["1998-12-31", 0],
    ["1999-01-01", 9_000_000],
  ])("1천만원 미달 동일인 회차 %s → %i", (date, amount) => {
    const r = belowThresholdPriorNeedsUsedDeduction([prior(date, { giftAmount: 9_000_000 })], "2008-12-31", "father", "");
    expect(r).toBe(amount);
  });

  it.each([
    ["1998-12-31", 0],
    ["1999-01-01", 100_000_000],
  ])("다른 동일인·같은 §53 호 회차 %s → %i", (date, amount) => {
    const r = otherGroupSamePoolPriorNeedsUsedDeduction([prior(date, { donor: "grandparent" })], "2008-12-31", "father", "");
    expect(r).toBe(amount);
  });

  it.each([
    ["1998-12-31", 0],
    ["1999-01-01", 100_000_000],
  ])("사망 증여자 회차 %s → %i", (date, amount) => {
    const r = deceasedDonorPriorNeedsUsedDeduction(
      [prior(date, { donorDeceasedDate: "2005-01-01" })],
      "2008-12-31",
      "mother",
      "",
    );
    expect(r).toBe(amount);
  });
});

const nominee = (marketValue: number, over: Partial<EstateItem> = {}): EstateItem => ({
  id: "nt",
  category: "other",
  name: "명의신탁 주식",
  marketValue,
  isAggregationExcludedGift: true,
  aggregationExcludedClass: "nominee_trust",
  ...over,
});
const cash = (marketValue: number): EstateItem => ({ id: "c", category: "cash", name: "현금", marketValue });

/** 비친족 · 무신고 기본 */
const input = (giftDate: string, items: EstateItem[], priors: PriorGift[] = [], over: Partial<GiftTaxInput> = {}): GiftTaxInput => ({
  giftDate,
  donorRelation: "none",
  donor: "other",
  giftItems: items,
  priorGiftsWithin10Years: priors,
  isGenerationSkip: false,
  isMinorDonee: false,
  deductionInput: { donorRelation: "none" },
  creditInput: { isFiledOnTime: false },
  ...over,
});

const gate = (
  giftDate: string,
  priors: PriorGift[],
  over: Partial<Parameters<typeof nomineeAggregationGate>[0]> = {},
) =>
  nomineeAggregationGate({
    giftItems: [nominee(275_625_000)],
    priorGifts: priors,
    giftDate,
    donor: "other" as GiftDonorRelation,
    specialTreatment: undefined,
    grossUp: false,
    ...over,
  });

const other = (giftDate: string, giftAmount: number, giftTaxBase: number, computedTax: number): PriorGift =>
  prior(giftDate, { donor: "other", giftAmount, giftTaxBase, computedTax });

/**
 * 서울고법 2016누33027(대법원 2016두50792 상고기각) — 2004.12.31. 의제분 2,035,688,512원.
 * 1998·2003 회차 산출세액은 판결 증여재산가액에서 현행 율표로 역산한 값이고, 2003 회차가 1998분을 합산했다는
 * 가정이다(계획 V-2). 2심이 유지한 처분 본세는 930,163,602원 — 계산과 9원 차이(원인 미확인, V-1).
 */
const JUDGMENT_PRIORS: PriorGift[] = [
  other("1998-12-31", 3_060_828_000, 3_060_828_000, 1_070_414_000),
  other("2000-12-31", 210_340_000, 3_271_168_000, 1_175_584_000),
  other("2001-12-31", 5_654_220_000, 8_925_388_000, 4_002_694_000),
  other("2003-12-31", 2_779_608_000, 11_704_996_000, 5_392_498_000),
];

describe("[NA-1] 판결 사례 — 2004~2018 명의신탁 §47② 합산", () => {
  it("과표 10,679,856,512 · 산출 4,879,928,256 · §58 공제 3,949,764,645 · 결정 930,163,611", () => {
    const r = calcGiftTax(input("2004-12-31", [nominee(2_035_688_512)], JUDGMENT_PRIORS));
    expect(r.taxBase).toBe(10_679_856_512);
    expect(r.computedTax).toBe(4_879_928_256);
    expect(r.priorGiftCreditDetail?.priorPaidCredit).toBe(3_949_764_645);
    expect(r.finalTax).toBe(930_163_611);
    expect(r.aggregationExcludedDetail).toBeUndefined();
    expect(gate("2004-12-31", JUDGMENT_PRIORS, { giftItems: [nominee(2_035_688_512)] })).toBeUndefined();
  });
});

describe("[NA-8] C4 — 합산기간이 지난 회차 안에 감춰진 공제", () => {
  it("순증 과세표준 5천만 < 합산 1억 → 차단 (직전 ⑤ 1.3억 > 합산 1억이라 단순 비교로는 통과)", () => {
    const r = gate("2014-06-01", [
      other("2003-06-01", 80_000_000, 80_000_000, 8_000_000),
      other("2012-06-01", 100_000_000, 130_000_000, 16_000_000),
    ]);
    expect(r?.code).toBe("C4");
    expect(r?.message).toContain("50,000,000원");
    expect(r?.message).toContain("100,000,000원");
  });
});

describe("[NA-18] 동시증여 — 일반 스트림 명의신탁은 §46① 안분 풀에 들어가지 않는다", () => {
  // 2015.12.1. 증여 — 기타친족 공제는 500만원(§53, 2016.1.1. 전): (1억 − 500만) × 10% = 950만
  it("형제 명의신탁 3억 50,000,000 · 기타친족 현금 1억 9,500,000", () => {
    const base = (donor: GiftDonorRelation, items: EstateItem[]) =>
      input("2015-12-01", items, [], { donor, donorRelation: "other_relative", deductionInput: { donorRelation: "other_relative" } });
    const [a, b] = calcSimultaneousGifts([base("sibling", [nominee(300_000_000)]), base("other_relative", [cash(100_000_000)])]);
    expect(a.finalTax).toBe(50_000_000);
    expect(b.finalTax).toBe(9_500_000);
  });
});

/** ④⑧⑫ 공용 폼 — 비친족 · 무신고 · 명의신탁 1건 */
const form = (giftDate: string, priorGifts: PriorGift[], over: Partial<FormState> = {}): FormState => ({
  ...INITIAL_FORM,
  giftDate,
  donor: "other",
  giftItems: [nominee(2_035_688_512)],
  priorGifts,
  filingStatus: "none",
  ...over,
});
const wire = (f: FormState) => giftTaxInputSchema.safeParse(JSON.parse(JSON.stringify(buildGiftTaxInput(f))));
const paths = (f: FormState) => {
  const r = wire(f);
  return r.success ? [] : r.error.issues.map((i) => i.path.join("."));
};

describe("[NA-1] ⑧ → ④ → ⑫ → 엔진", () => {
  it("판결 입력이 ⑧·⑫를 통과해 같은 세액", () => {
    const f = form("2004-12-31", JUDGMENT_PRIORS);
    expect([2, 3].map((s) => validateStep(s, f))).toEqual([null, null]);
    const parsed = wire(f);
    expect(parsed.error?.issues).toBeUndefined();
    expect(calcGiftTax(parsed.data as unknown as GiftTaxInput).finalTax).toBe(930_163_611);
  });

  it("echo — 합산 3건 · 직전회차 ⑦ · 탈락 회차 ⑦ · 부칙 ④ 제외 회차, breakdown 합산 행", () => {
    const r = calcGiftTax(input("2004-12-31", [nominee(2_035_688_512)], JUDGMENT_PRIORS));
    expect(r.nomineeAggregationDetail).toEqual({
      aggregatedCount: 3,
      aggregatedAmount: 8_644_168_000,
      appraisalFee: 0,
      latestComputedTax: 5_392_498_000,
      droppedComputedTax: 1_070_414_000,
      fiveYearExpired: [{ giftDate: "1998-12-31", giftAmount: 3_060_828_000 }],
    });
    expect(r.breakdown.map((s) => s.label)).toEqual(
      expect.arrayContaining(["§55①1호 증여재산공제 없음", "§47② 합산 (대법원 2018두47974)"]),
    );
    expect(r.aggregatedGiftValue).toBe(10_679_856_512);
  });
});

describe("C1 — 사전증여 없는 일반 스트림", () => {
  it("[NA-2] 2015.12.1. 275,625,000 → 45,125,000", () => {
    const r = calcGiftTax(input("2015-12-01", [nominee(275_625_000)]));
    expect(r.finalTax).toBe(45_125_000);
    expect(r.nomineeAggregationDetail).toMatchObject({ aggregatedCount: 0, aggregatedAmount: 0 });
    expect(r.breakdown.map((s) => s.label)).not.toContain("§47② 합산 (대법원 2018두47974)");
  });

  it("[NA-3] 2,035,688,512 — 비친족 무신고 · 조부 신고 · 감정평가수수료 300만", () => {
    expect(calcGiftTax(input("2015-12-01", [nominee(2_035_688_512)])).finalTax).toBe(654_275_404);
    const grand = input("2015-12-01", [nominee(2_035_688_512)], [], {
      donor: "grandparent",
      isGenerationSkip: true,
      creditInput: { isFiledOnTime: true },
    });
    expect(calcGiftTax(grand).finalTax).toBe(765_502_223);
    const appraised = nominee(2_035_688_512, { valuationMethod: "appraisal", appraisedValue: 2_035_688_512 });
    const fee = calcGiftTax(input("2015-12-01", [appraised], [], { appraisalFee: { realEstateAppraisalFee: 3_000_000 } }));
    expect(fee.finalTax).toBe(653_075_404);
    expect(fee.nomineeAggregationDetail?.appraisalFee).toBe(3_000_000);
  });

  it("[NA-4] 부 → 성년 · 기사용 공제 공란이어도 증여재산공제 0", () => {
    const r = calcGiftTax(
      input("2015-12-01", [nominee(275_625_000)], [], {
        donor: "father",
        donorRelation: "lineal_ascendant_adult",
        deductionInput: { donorRelation: "lineal_ascendant_adult" },
      }),
    );
    expect(r.totalDeduction).toBe(0);
    expect(r.finalTax).toBe(45_125_000);
  });

  it("[NA-19] 외국납부 1천만(국외분 전액)·신고 → 579,847,864 (합산배제 스트림에서는 공제가 사라졌다)", () => {
    const r = calcGiftTax(
      input("2015-12-01", [nominee(2_035_688_512)], [], {
        creditInput: { isFiledOnTime: true, foreignTaxPaid: 10_000_000, foreignGiftTaxBase: 2_035_688_512 },
      }),
    );
    expect(r.finalTax).toBe(579_847_864);
  });

  it("[NA-20] 인수 채무·비과세·혼인공제 입력은 반영하지 않고 경고", () => {
    const r = calcGiftTax(
      input("2015-12-01", [nominee(2_035_688_512, { assumedDebtForGift: 100_000_000 })], [], {
        deductionInput: { donorRelation: "none", marriageExemption: 10_000_000 },
      }),
    );
    expect(r.finalTax).toBe(654_275_404);
    expect(r.debtAssumed).toBe(0);
    expect(r.warnings.filter((w) => w.startsWith("명의신탁 증여의제"))).toHaveLength(2);
  });
});

describe("C2·C3 — 공제 없던 회차와 합산", () => {
  const expectNa5 = (r: ReturnType<typeof calcGiftTax>) => {
    expect([r.taxBase, r.computedTax, r.finalTax]).toEqual([375_625_000, 65_125_000, 55_125_000]);
  };

  it("[NA-5] 사전 명의신탁 2012 1억(과표 1억·산출 1천만) + 2015 275,625,000", () => {
    const priors = [other("2012-05-01", 100_000_000, 100_000_000, 10_000_000)];
    expectNa5(calcGiftTax(input("2015-12-01", [nominee(275_625_000)], priors)));
    expect(gate("2015-12-01", priors)).toBeUndefined();
  });

  it.each(["other", "father"] as const)("[NA-6] 공제 0인 사전증여(%s) — 같은 산식, 차단 없음", (donor) => {
    const priors = [prior("2012-05-01", { donor, giftTaxBase: 100_000_000, computedTax: 10_000_000 })];
    // 부는 성년 직계존속 공제 대상 관계 — 명의신탁 일반 스트림이 공제를 0으로 두지 않으면 값이 달라진다
    const relation = donor === "father" ? ("lineal_ascendant_adult" as const) : ("none" as const);
    expectNa5(
      calcGiftTax(input("2015-12-01", [nominee(275_625_000)], priors, { donor, donorRelation: relation, deductionInput: { donorRelation: relation } })),
    );
    expect(gate("2015-12-01", priors, { donor })).toBeUndefined();
  });

  it("[NA-22] C5 — 일반증여에 사전 명의신탁 합산(현행 불변)", () => {
    const r = calcGiftTax(
      input("2015-12-01", [cash(100_000_000)], [prior("2012-05-01", { giftAmount: 300_000_000, giftTaxBase: 300_000_000, computedTax: 50_000_000 })], {
        donor: "father",
        donorRelation: "lineal_ascendant_adult",
        deductionInput: { donorRelation: "lineal_ascendant_adult" },
      }),
    );
    expect([r.taxBase, r.finalTax]).toEqual([350_000_000, 10_000_000]);
    expect(r.nomineeAggregationDetail).toBeUndefined();
  });
});

describe("차단 — ⑧·⑫", () => {
  /** 1998 회차 미입력 */
  const without1998 = (giftTaxBase: number, computedTax: number) => [
    JUDGMENT_PRIORS[1],
    JUDGMENT_PRIORS[2],
    other("2003-12-31", 2_779_608_000, giftTaxBase, computedTax),
  ];

  it("[NA-7] C4 — 부 → 성년 1억(과표 5천만)", () => {
    expect(gate("2015-12-01", [prior("2012-05-01", { giftTaxBase: 50_000_000 })], { donor: "father" })?.code).toBe("C4");
  });

  it("[NA-9] 누락 회차 — 직전 ⑤가 합산 가액 합보다 크면 차단", () => {
    const r = gate("2004-12-31", without1998(11_704_996_000, 5_392_498_000));
    expect(r?.code).toBe("C12");
    expect(r?.message).toContain("11,704,996,000원");
    expect(r?.message).toContain("8,644,168,000원");
  });

  it("[NA-10] 긍정 짝: 1998 미입력 + 자기정합 ⑤ → 통과 1,017,844,256", () => {
    const priors = without1998(8_644_168_000, 3_862_084_000);
    expect(gate("2004-12-31", priors)).toBeUndefined();
    expect(calcGiftTax(input("2004-12-31", [nominee(2_035_688_512)], priors)).finalTax).toBe(1_017_844_256);
  });

  it.each([
    ["[NA-12] 사전증여 있음", [other("2012-05-01", 100_000_000, 100_000_000, 10_000_000)], cash(300_000_000)],
    ["[NA-13] 사전증여 없음", [], cash(300_000_000)],
    ["다른 합산배제 분류와 혼합", [], { ...cash(300_000_000), isAggregationExcludedGift: true, aggregationExcludedClass: "general" as const }],
  ])("C7 혼합 %s", (_n, priors, second) => {
    const items = [nominee(300_000_000), second as EstateItem];
    expect(gate("2015-12-01", priors as PriorGift[], { giftItems: items })?.code).toBe("C7");
    // 주식 칸에 든 재산도 같은 신고다 — ⑧은 부동산 + 주식을 함께 본다
    const f = form("2015-12-01", priors as PriorGift[], { giftItems: [items[0]], stockItems: [items[1]] });
    expect(validateStep(2, f)).toContain("다른 증여재산과 한 신고로");
  });

  it("[NA-14] C8 과세특례 — 4단계·⑫에서 차단(3단계에서는 4단계 입력을 판정하지 않는다)", () => {
    expect(gate("2015-12-01", [], { specialTreatment: "startup" })?.code).toBe("C8");
    const f = form("2015-12-01", [], { specialTreatment: "startup" });
    expect(validateStep(2, f)).toBeNull();
    expect(validateStep(3, f)).toContain("과세특례를 해제하세요");
    expect(paths(f)).toContain("creditInput.specialTreatment");
  });

  it.each([
    [false, true],
    [true, false],
  ])("[NA-15] 대납 — 연대납세의무 %s → 차단 %s", (donorHasJointLiability, blocked) => {
    const f = form("2015-12-01", [], { donorPaysGiftTax: true, donorHasJointLiability });
    expect(validateStep(3, f)?.includes("대납 가산 계산은 지원하지 않습니다") ?? false).toBe(blocked);
    expect(paths(f).includes("donorPaysGiftTax")).toBe(blocked);
  });

  it("[NA-16] 사망 증여자 — 합산 회차 1건 안분은 계산: 292,500,000", () => {
    const priors = [
      prior("2010-05-01", { giftAmount: 500_000_000, giftTaxBase: 500_000_000, computedTax: 90_000_000, donorDeceasedDate: "2013-01-01" }),
      prior("2012-05-01", { donor: "mother", giftAmount: 300_000_000, giftTaxBase: 800_000_000, computedTax: 180_000_000 }),
    ];
    expect(gate("2015-12-01", priors, { donor: "mother" })).toBeUndefined();
    expect(calcGiftTax(input("2015-12-01", [nominee(1_000_000_000)], priors, { donor: "mother" })).finalTax).toBe(292_500_000);
  });

  it("[NA-17] 사망 증여자 + 합산 회차 2건 → 차단", () => {
    const priors = [
      prior("2010-05-01", { donorDeceasedDate: "2015-01-01" }),
      prior("2012-05-01", { donor: "mother" }),
      prior("2014-05-01", { donor: "mother" }),
    ];
    expect(gate("2015-12-01", priors, { donor: "mother" })?.code).toBe("DECEASED");
  });

  it("[NA-17] 사망 증여자 + 합산기간 경과 회차 → 차단", () => {
    const priors = [
      prior("2003-06-01", { donor: "mother" }),
      prior("2003-07-01", { donorDeceasedDate: "2013-01-01" }),
      prior("2012-05-01", { donor: "mother" }),
    ];
    expect(gate("2014-06-01", priors, { donor: "mother" })?.code).toBe("DECEASED");
  });

  it("동시증여 추가 건에도 같은 차단 — ⑧", () => {
    const sub = form("2015-12-01", [prior("2012-05-01", { donor: "sibling", giftTaxBase: 50_000_000 })], {
      donor: "sibling",
      giftItems: [nominee(300_000_000)],
    });
    const main = form("2015-12-01", [], { donor: "father", giftItems: [cash(100_000_000)], simultaneousGiftForms: [sub] });
    expect(validateStep(3, main)).toMatch(/^동시증여 건 1: .*보다 작습니다/);
  });
});

describe("[NA-21] §53 후단 ⑧ — 일반 스트림 명의신탁은 「10년 내 기사용 공제」를 요구하지 않는다", () => {
  const priors = [
    prior("2012-05-01", { donor: "grandparent" }),
    prior("2012-06-01", { donor: "father", giftAmount: 9_000_000, giftTaxBase: 0, computedTax: 0 }),
    prior("2012-07-01", { donor: "mother", donorDeceasedDate: "2013-01-01" }),
  ];

  it.each([0, 1, 2])("사전증여 %i번 하나만 있어도 통과 · 일반증여 짝은 차단", (index) => {
    const nomineeForm = form("2015-12-01", [priors[index]], { donor: "father" });
    expect(validateStep(3, nomineeForm)).toBeNull();
    expect(validateStep(3, { ...nomineeForm, giftItems: [cash(100_000_000)] })).toContain("§53 후단");
  });
});
