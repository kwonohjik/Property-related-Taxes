/**
 * anchor: §45의5② 증여세 한도 — 「표시 전용」에서 **세액 경로**로
 *
 * ── 무엇이 잘못돼 있었나 ────────────────────────────────────────────────
 * ① `calcSpecificCorpLimit`이 산출한 ㉮㉠㉡㉯·finalTax·selfPayTax의 소비처가
 *    `SpecificCorpMultiResultView` **한 곳뿐**이었다. 「이 금액으로 증여세 계산하기 →」는
 *    한도 «전» 증여재산가액만 넘겨, 같은 사안에 두 개의 세액이 나왔다.
 *    (교재 사례2 실측: 화면 자진납부 183,330,000 ↔ 마법사 자진납부 387,612,000)
 * ② 기본 모드인 single(`calcSpecificCorpGift`)은 한도를 **계산조차** 하지 않았다.
 *    그런데 한도 전용 입력(증여재산공제)은 ④⑫⑭를 모두 통과해 엔진까지 도달한 뒤 버려졌다
 *    — 값을 넣어도 결과 JSON이 바이트 단위로 같은 «유령 필드»였다.
 *
 * ── 법령 ────────────────────────────────────────────────────────────────
 * 법 §45의5② 「제1항에 따른 증여세액이 지배주주등이 직접 증여받은 경우의 증여세 상당액에서
 * 특정법인이 부담한 법인세 상당액을 차감한 금액을 초과하는 경우 **그 초과액은 없는 것으로 본다**.」
 * — 감면이 아니라 세액 자체의 상한이고, 조문에 입력 모드(single/roster) 축이 없다.
 * 영 §34의5⑨이 ㉠㉡을 「해당 지배주주등의 주식보유비율을 곱한」 값으로 정의한다.
 *
 * ── 왜 무조건 자르지 않는가 ────────────────────────────────────────────
 * 상한 대상은 「**제1항에 따른** 증여세액」이다. 다른 증여재산이 섞이면 산출세액은
 * §45의5① 이익 밖까지 포함하는데 §45의5에는 그 안분 규정이 없다 ⇒ 적용하지 않고 경고를 남긴다.
 * 앞 증여를 합산한 신고는 ㉮·㉠ 양쪽에 앞 증여를 더해 교재 산식 그대로 한도를 적용한다
 * (사용자 결정 2026-12-26 · 조심 2023광0599).
 */
import { describe, it, expect } from "vitest";
import { buildGiftWizardPrefill } from "@/lib/calc/gift-deemed-api";
import {
  calcSpecificCorpGift,
  calcSpecificCorpGiftMulti,
} from "@/lib/tax-engine/gift-deemed/specific-corp";
import { calcGiftTax } from "@/lib/tax-engine/gift-tax";
import { filterPriorGiftCandidates } from "@/lib/calc/prior-gift-lookup";
import { filterInheritancePriorGiftCandidates } from "@/lib/calc/prior-gift-lookup";
import { candidateToPriorGift } from "@/lib/calc/prior-gift-lookup";
import { estateItemSchema } from "@/lib/validators/estate-item-schema";
import { INITIAL_DEEMED, type DeemedFormState } from "@/components/calc/deemed-gift/shared";
import type { SpecificCorpInput } from "@/lib/tax-engine/gift-deemed/types";
import type { EstateItem, GiftTaxInput } from "@/lib/tax-engine/types/inheritance-gift.types";

/** 교재 사례2 — 거래이익 30억 · 소득 40억 · 산출세액 7.8억 · 갑 60% · 공제 5천만 */
const COMMON = {
  type: "specific_corp",
  counterparty: "ruling_shareholder",
  transactionType: "gratuitous",
  transactionBenefit: 3_000_000_000,
  annualIncome: 4_000_000_000,
  corporateTaxComputed: 780_000_000,
  giftDeduction: 50_000_000,
} as unknown as SpecificCorpInput;

const ROSTER = {
  ...COMMON,
  shareholders: [
    { id: "gap", name: "갑", relation: "lineal_descendant", shares: 60_000, totalShares: 100_000, isDonor: false, isRelated: true },
    { id: "byeong", name: "병", relation: "other", shares: 40_000, totalShares: 100_000, isDonor: false, isRelated: false },
  ],
} as unknown as SpecificCorpInput;

const SINGLE = { ...COMMON, ownershipRatio: { numer: 6_000, denom: 10_000 } } as unknown as SpecificCorpInput;

const FORM = { ...INITIAL_DEEMED, type: "specific_corp", giftDate: "2026-03-02" } as DeemedFormState;

/** 마법사 기본값과 같은 구성 — 직계존속(성년) 증여, 기한 내 신고 */
function wizard(items: EstateItem[], priorGifts: unknown[] = []): GiftTaxInput {
  return {
    giftDate: "2026-03-02",
    donorRelation: "lineal_ascendant_adult",
    donor: "parent",
    giftItems: items,
    priorGiftsWithin10Years: priorGifts,
    isGenerationSkip: false,
    isMinorDonee: false,
    deductionInput: { donorRelation: "lineal_ascendant_adult" },
    creditInput: { isFiledOnTime: true },
  } as unknown as GiftTaxInput;
}

describe("§45의5② 한도 — single/roster parity (조문에 입력 모드 축이 없다)", () => {
  it("[L-0] 같은 사실관계면 두 모드의 한도가 완전히 같다", () => {
    const single = calcSpecificCorpGift(SINGLE).specificCorpLimit;
    const roster = calcSpecificCorpGiftMulti(ROSTER).specificCorpMulti?.donees[0]?.limitCalc;
    expect(single).toBeDefined();
    expect(single).toEqual(roster);
    expect(single?.finalTax).toBe(189_000_000);
    expect(single?.selfPayTax).toBe(183_330_000);
  });

  it("[L-1] single의 증여재산공제가 더 이상 유령 필드가 아니다 — 값이 결과를 바꾼다", () => {
    const none = calcSpecificCorpGift({ ...SINGLE, giftDeduction: 0 });
    const some = calcSpecificCorpGift(SINGLE);
    // 증여의제이익 자체는 공제와 무관(공제는 한도 ㉮㉠ 단계다)
    expect(none.deemedGiftValue).toBe(some.deemedGiftValue);
    // 한도는 갈린다 — 종전에는 결과 JSON이 바이트 단위로 같았다
    expect(none.specificCorpLimit?.computedTax).toBe(419_600_000);
    expect(some.specificCorpLimit?.computedTax).toBe(399_600_000);
    expect(none.specificCorpLimit?.giftDeductionApplied).toBe(0);
  });

  it("[L-2] 과세 미성립이면 한도를 만들지 않는다 (1억 미만·특정법인 아님)", () => {
    const tiny = calcSpecificCorpGift({
      ...SINGLE,
      transactionBenefit: 100_000_000,
      annualIncome: 0,
      corporateTax: 0,
    } as unknown as SpecificCorpInput);
    expect(tiny.applied).toBe(false);
    expect(tiny.specificCorpLimit).toBeUndefined();
  });
});

describe("§55② 과세최저한 — 천원절사는 §55 어디에도 없다", () => {
  const flat = (benefit: number, deduction: number) =>
    calcSpecificCorpGift({
      ...COMMON,
      transactionBenefit: benefit,
      annualIncome: 0,
      corporateTax: 0,
      giftDeduction: deduction,
      ownershipRatio: { numer: 1, denom: 1 },
    } as unknown as SpecificCorpInput).specificCorpLimit;

  it("[L-3] 과세표준 499,999원 → 증여세 0 (종전 49,900원 과다)", () => {
    expect(flat(600_499_999, 600_000_000)?.computedTax).toBe(0);
    expect(flat(600_499_999, 600_000_000)?.selfPayTax).toBe(0);
  });

  it("[L-4] 과세표준 500,000,999원 → 90,000,299 (종전 천원절사로 299원 과소)", () => {
    expect(flat(500_000_999, 0)?.computedTax).toBe(90_000_299);
  });

  it("[L-5] 과세표준 500,000원 정확히는 과세된다 — 「미만」이 기준이다 (경계 ±1)", () => {
    // ⚠️ 증여의제이익 자체는 영 §34의5⑤ 1억원 문턱을 넘어야 한다 — 50만원 부근 과세표준은
    //    「1억 이상 이익 − 그만큼의 증여재산공제」로만 도달한다(L-3과 같은 경로).
    expect(flat(600_500_000, 600_000_000)?.computedTax).toBe(50_000);
    expect(flat(600_499_999, 600_000_000)?.computedTax).toBe(0);
  });
});

describe("한도가 증여세 마법사까지 도달한다 (④이관 → ⑫Zod → 본엔진)", () => {
  const capItem = () => buildGiftWizardPrefill(FORM, calcSpecificCorpGiftMulti(ROSTER)).giftItems![0] as EstateItem;

  it("[L-6] prefill이 한도액과 산출 근거(staleness 가드)를 함께 싣는다", () => {
    expect(capItem().deemedGiftTaxCap).toEqual({
      limitAmount: 189_000_000,
      basis: { deemedGiftValue: 1_449_000_000, giftDeduction: 50_000_000 },
      directGift: { value: 1_800_000_000, corpTaxShare: 351_000_000 },
    });
    // single 모드도 같은 한도를 싣는다(모드 parity)
    expect((buildGiftWizardPrefill(FORM, calcSpecificCorpGift(SINGLE)).giftItems![0] as EstateItem)
      .deemedGiftTaxCap?.limitAmount).toBe(189_000_000);
  });

  it("[L-7] ⑫Zod가 stripping하지 않는다 — 빠지면 마법사가 한도를 모른 채 계산한다", () => {
    const parsed = estateItemSchema.safeParse(JSON.parse(JSON.stringify(capItem())));
    expect(parsed.success).toBe(true);
    expect((parsed as { data: EstateItem }).data.deemedGiftTaxCap).toEqual(capItem().deemedGiftTaxCap);
  });

  it("[L-8] 두 화면의 세액이 일치한다 — 산출 189,000,000 · 자진납부 183,330,000", () => {
    const withCap = calcGiftTax(wizard([capItem()]));
    expect(withCap.computedTax).toBe(189_000_000);
    expect(withCap.finalTax).toBe(183_330_000);
    // 증여의제 결과뷰가 표시하는 값과 같아야 한다
    const shown = calcSpecificCorpGiftMulti(ROSTER).specificCorpMulti?.donees[0]?.limitCalc;
    expect([shown?.finalTax, shown?.selfPayTax]).toEqual([withCap.computedTax, withCap.finalTax]);
  });

  it("[L-9] 한도가 없으면 종전값 — 이 필드 하나가 204,282,000원을 가른다", () => {
    const noCap = calcGiftTax(wizard([{ ...capItem(), deemedGiftTaxCap: undefined }]));
    expect(noCap.computedTax).toBe(399_600_000);
    expect(noCap.finalTax).toBe(387_612_000);
    expect(noCap.finalTax - 183_330_000).toBe(204_282_000);
  });

  it("[L-10] 한도 차감이 breakdown에 드러난다 (조용히 줄지 않는다)", () => {
    const r = calcGiftTax(wizard([capItem()]));
    const row = r.breakdown.find((b) => b.label.includes("§45의5② 특정법인 증여세 한도"));
    expect(row?.amount).toBe(-210_600_000);
    expect(r.appliedLaws).toContain("상증법 §45의5②");
  });
});

describe("한도를 적용하지 않는 경우 — 조용히 버리지 않고 경고를 남긴다", () => {
  const capItem = () => buildGiftWizardPrefill(FORM, calcSpecificCorpGiftMulti(ROSTER)).giftItems![0] as EstateItem;
  const other: EstateItem = { id: "x", category: "other", name: "기타", marketValue: 100_000_000 } as EstateItem;
  const warned = (r: { warnings: string[] }) => r.warnings.some((w) => w.includes("§45의5②(특정법인) 한도"));

  it("[L-11] 다른 증여재산이 함께 있으면 적용하지 않는다 (안분 규정 부존재)", () => {
    const r = calcGiftTax(wizard([capItem(), other]));
    expect(r.computedTax).toBe(439_600_000);
    expect(warned(r)).toBe(true);
  });

  it("[L-11b] 과세가액이 그대로여도 다른 증여재산이 있으면 적용하지 않는다 (부담부증여로 상쇄된 경우)", () => {
    // 아파트 2억 + 인수채무 2억 → §47① 과세가액 기여 0. 가액 가드만으로는 걸러지지 않는다.
    // 그래도 산출세액은 §45의5① 이익 «밖»의 재산을 포함하므로 상한을 걸 근거가 없다.
    const burdened = {
      id: "apt",
      category: "real_estate_apartment",
      name: "아파트",
      marketValue: 200_000_000,
      assumedDebtForGift: 200_000_000,
    } as unknown as EstateItem;
    const r = calcGiftTax(wizard([capItem(), burdened]));
    expect(r.aggregatedGiftValue).toBe(1_449_000_000); // 가액은 그대로다
    expect(r.computedTax).toBe(399_600_000); // 자르지 않았다
    expect(warned(r)).toBe(true);
  });

  const prior = (over: Record<string, unknown> = {}) => ({
    giftDate: "2020-01-01", donor: "father", isHeir: true, giftAmount: 100_000_000, giftTaxBase: 50_000_000, computedTax: 5_000_000, giftTaxPaid: 0, ...over,
  });
  const father = (priors: unknown[]) => calcGiftTax({ ...wizard([capItem()], priors), donor: "father" } as GiftTaxInput);

  it("[L-12] 사전증여를 합산하는데 한도를 다시 계산할 금액이 없으면(옛 이관분) 적용하지 않는다", () => {
    const item = { ...capItem(), deemedGiftTaxCap: { ...capItem().deemedGiftTaxCap!, directGift: undefined } };
    const r = calcGiftTax({ ...wizard([item], [prior()]), donor: "father" } as GiftTaxInput);
    expect(r.aggregatedGiftValue).toBe(1_549_000_000);
    expect(warned(r)).toBe(true);
    expect(r.computedTax).toBe(439_600_000);
  });

  // 종전에는 합산 여부와 무관하게 입력한 행이 있기만 하면 한도를 빼 결정세액이 387,612,000원이 됐다
  it.each([
    ["다른 증여자", { donor: "spouse" }],
    ["10년 경과", { giftDate: "2015-01-01" }],
    ["합계 1천만원 미만", { giftAmount: 9_000_000, giftTaxBase: 0, computedTax: 0 }],
    ["증여일 전에 사망한 증여자", { donorDeceasedDate: "2024-01-01" }],
    ["창업자금 특례", { specialTreatmentType: "startup", priorSpecialTaxPaid: 0 }],
  ])("[L-12b] 합산하지 않는 앞 증여(%s)만 있으면 산출세액 전부가 §45의5① 이익분이라 한도를 적용한다", (_, over) => {
    const r = father([prior(over)]);
    expect(r.aggregatedGiftValue).toBe(1_449_000_000);
    expect([r.computedTax, r.finalTax]).toEqual([189_000_000, 183_330_000]);
    expect(warned(r)).toBe(false);
  });

  it("[L-12c] 합산하는 행과 합산하지 않는 행이 섞이면 합산한 행만 한도에 더한다", () => {
    const mixed = father([prior({ donor: "spouse" }), prior()]);
    expect([mixed.computedTax, mixed.finalTax]).toEqual([229_000_000, 217_280_000]);
    expect(warned(mixed)).toBe(false);
  });

  it("[L-13] 마법사에서 공제가 달라지면 적용하지 않는다 — ㉠가 공제에 의존한다", () => {
    // 배우자(6억 공제)로 바꾸면 이관 당시의 5천만 전제가 깨진다
    const r = calcGiftTax({
      ...wizard([capItem()]),
      donorRelation: "spouse",
      deductionInput: { donorRelation: "spouse" },
    } as unknown as GiftTaxInput);
    expect(warned(r)).toBe(true);
  });

  it("[L-14] 가액이 달라지면 적용하지 않는다", () => {
    const r = calcGiftTax(wizard([{ ...capItem(), marketValue: 1_000_000_000 }]));
    expect(warned(r)).toBe(true);
  });

  it("[L-15] 한도가 산출세액보다 크면 자르지 않는다 — 상한이지 하한이 아니다", () => {
    const item = { ...capItem(), deemedGiftTaxCap: { limitAmount: 900_000_000, basis: { deemedGiftValue: 1_449_000_000, giftDeduction: 50_000_000 } } };
    const r = calcGiftTax(wizard([item as EstateItem]));
    expect(r.computedTax).toBe(399_600_000);
    expect(warned(r)).toBe(false);
  });
});

describe("한도가 걸린 세대생략 증여 — 한도를 먼저 적용하고 그 산출세액에 할증을 더한다 (사용자 결정 2026-12-26 · 별지 제10호의6 ㊱ → ㊳)", () => {
  const prefill = (over: Record<string, unknown> = {}) => {
    const it = buildGiftWizardPrefill(FORM, calcSpecificCorpGiftMulti(ROSTER)).giftItems![0] as EstateItem;
    return { ...it, deemedGiftTaxCap: { ...it.deemedGiftTaxCap!, ...over } } as EstateItem;
  };
  const grandparent = (corpTaxShare: number, extra: EstateItem[] = [], over: Partial<GiftTaxInput> = {}) =>
    calcGiftTax({
      ...wizard([prefill({ directGift: { value: 1_800_000_000, corpTaxShare } }), ...extra]),
      donor: "grandparent",
      isGenerationSkip: true,
      ...over,
    } as GiftTaxInput);
  const rowsOf = (r: ReturnType<typeof calcGiftTax>) => {
    const b10 = (n: string) => r.besshi10Rows!.find((x) => x.number === n)!;
    const form = (n: string) => r.filingFormRows!.find((x) => x.number === n)!;
    return { b10, form };
  };

  it("[L-16] 교재 사례2 — ㊱ 189,000,000 + ㊲ 56,700,000 = ㊳ 245,700,000 · ㊳ − ㊶ = ㊿", () => {
    const r = grandparent(351_000_000);
    const { b10, form } = rowsOf(r);
    expect([b10("㊱").amount, b10("㊲").amount, b10("㊳").amount]).toEqual([189_000_000, 56_700_000, 245_700_000]);
    expect([b10("㊱").amount, b10("㊲").amount]).toEqual([r.computedTax, r.generationSkipSurcharge]);
    expect(b10("㊳").amount - b10("㊶").amount).toBe(b10("㊿").amount);
    expect(b10("㊱").note).toBe("상증법 §45의5② 한도 초과액을 뺀 금액");
    expect([form("⑦").amount, form("⑧").amount, form("⑫").amount, form("⑬").amount]).toEqual([189_000_000, 56_700_000, 56_700_000, 245_700_000]);
    expect(form("⑬").amount - form("⑯").amount - form("⑰").amount).toBe(form("⑱").amount);
    expect(r.finalTax).toBe(238_329_000);
  });

  it("[L-16b] 증여의제 화면의 한도 표와 마법사의 세액이 같다", () => {
    const roster = { ...ROSTER, shareholders: (ROSTER as unknown as { shareholders: { id: string }[] }).shareholders.map((s) => (s.id === "gap" ? { ...s, isGenerationSkip: true } : s)) } as unknown as SpecificCorpInput;
    const shown = calcSpecificCorpGiftMulti(roster).specificCorpMulti!.donees[0]!.limitCalc!;
    const r = grandparent(351_000_000);
    expect([shown.finalTax, shown.generationSkipSurcharge, shown.selfPayTax]).toEqual([r.computedTax, r.generationSkipSurcharge, r.finalTax]);
  });

  it("[L-17] 한도가 걸리지 않으면 종전 그대로다", () => {
    const { b10, form } = rowsOf(grandparent(0));
    expect([b10("㊱").amount, b10("㊲").amount, b10("㊳").amount]).toEqual([399_600_000, 119_880_000, 519_480_000]);
    expect(b10("㊱").note).toBeUndefined();
    expect([form("⑧").formula, form("⑫").amount, form("⑬").amount]).toEqual(["⑦ × 100% × 30%", 119_880_000, 519_480_000]);
  });

  it("[L-17b] 할증이 섞였을 수 있는 옛 한도액만 있으면 적용하지 않고, 할증 배제(§57① 단서)면 적용한다", () => {
    const legacy = (over: Partial<GiftTaxInput> = {}) =>
      calcGiftTax({ ...wizard([prefill({ directGift: undefined })]), donor: "grandparent", isGenerationSkip: true, ...over } as GiftTaxInput);
    expect(legacy().computedTax).toBe(399_600_000);
    expect(legacy().warnings.some((w) => w.includes("세대생략 증여는 이 금액이 있어야"))).toBe(true);
    expect(legacy({ isSubstituteGift: true }).computedTax).toBe(189_000_000);
  });

  it("[L-17c] 미성년 손자녀는 공제 2천만원으로 한도를 다시 계산한다 — 이관 당시 공제와 달라도 적용한다", () => {
    const r = grandparent(351_000_000, [], { isMinorDonee: true, deductionInput: { donorRelation: "lineal_ascendant_minor" } } as unknown as Partial<GiftTaxInput>);
    // ㉠ (18억 − 2천만) × 40% − 1.6억 = 552,000,000 − 351,000,000
    expect([r.computedTax, r.generationSkipSurcharge]).toEqual([201_000_000, 60_300_000]);
  });

  it("[L-18] 합산배제증여재산이 함께 있어도 ㊲에는 일반분 할증만 싣는다", () => {
    const excluded = { id: "ex", category: "cash", name: "합산배제 이익", marketValue: 500_000_000, isAggregationExcludedGift: true, aggregationExcludedClass: "deemed_profit" } as EstateItem;
    const r = grandparent(351_000_000, [excluded]);
    const { b10 } = rowsOf(r);
    expect(r.aggregationExcludedDetail!.generationSkipSurcharge).toBeGreaterThan(0);
    expect(b10("㊲").amount).toBe(119_880_000); // 재산이 둘이라 한도는 걸리지 않는다(L-11)
    expect(b10("㊳").amount - b10("㊶").amount).toBe(b10("㊿").amount);
  });
});

describe("다른 재산이 조특법 특례인 신고 — 특정법인 이익이 있는 일반분에 한도를 적용한다 (사용자 결정 2026-12-26)", () => {
  const corp = (over: Partial<EstateItem> = {}) =>
    ({ ...buildGiftWizardPrefill(FORM, calcSpecificCorpGiftMulti(ROSTER)).giftItems![0], isSpecialTreatmentAsset: false, ...over }) as EstateItem;
  const fund = (v: number) => ({ id: "fund", category: "cash", name: "창업자금", marketValue: v, isSpecialTreatmentAsset: true }) as EstateItem;
  const special = (items: EstateItem[], over: Partial<GiftTaxInput> = {}, donorAge = 65) =>
    calcGiftTax({
      ...wizard(items), donor: "father", ...over,
      creditInput: { isFiledOnTime: true, specialTreatment: "startup", specialTreatmentDoneeAge: 30, specialTreatmentDonorAge: donorAge },
    } as GiftTaxInput);
  const warnings = (r: { warnings: string[] }) => r.warnings.filter((w) => w.includes("§45의5②(특정법인) 한도"));

  it("[L-19] 현금 10억 창업자금 + 특정법인 이익 — 233,330,000 (수정 전 437,612,000)", () => {
    const r = special([fund(1_000_000_000), corp()]);
    expect([r.finalTax, r.specialStreamTax, r.ordinaryStreamTax]).toEqual([233_330_000, 50_000_000, 183_330_000]);
    expect(r.computedTax).toBe(189_000_000);
    expect(r.appliedLaws).toContain("상증법 §45의5②");
    expect(warnings(r)).toHaveLength(0);
    // 일반분은 특정법인 이익만 따로 신고한 세액과 같고, 별지 제10호도 맞는다
    expect(r.ordinaryStreamTax).toBe(calcGiftTax(wizard([corp()])).finalTax);
    const b10 = (n: string) => r.besshi10Rows!.find((x) => x.number === n)!.amount;
    expect([b10("㊱"), b10("㊳"), b10("㊳") - b10("㊶")]).toEqual([189_000_000, 189_000_000, b10("㊿")]);
  });

  it("[L-20] 일반분에 다른 재산이 있으면 적용하지 않고 까닭을 알린다", () => {
    const other = { id: "o", category: "cash", name: "현금", marketValue: 100_000_000, isSpecialTreatmentAsset: false } as EstateItem;
    const r = special([fund(1_000_000_000), corp(), other]);
    expect(r.computedTax).toBe(439_600_000);
    expect(warnings(r)).toHaveLength(1);
  });

  it("[L-21] 특례 한도를 넘은 금액이 일반분으로 넘어오면 적용하지 않는다", () => {
    const r = special([fund(6_000_000_000), corp()]);
    expect(r.computedTax).toBeGreaterThan(399_600_000);
    expect(warnings(r)).toHaveLength(1);
  });

  it("[L-22] 특례 요건을 못 갖추면 창업자금도 일반 증여라 적용하지 않는다", () => {
    const r = special([fund(1_000_000_000), corp()], {}, 50);
    expect(r.specialTreatmentEligible).toBe(false);
    expect(warnings(r)).toHaveLength(1);
  });

  it("[L-23] 일반분에 합산하는 앞 증여가 있으면 앞 증여를 더한 한도를, 합산하지 않는 행만 있으면 그대로의 한도를 적용한다", () => {
    const prior = (donor: string) => [{ giftDate: "2020-01-01", donor, isHeir: true, giftAmount: 100_000_000, giftTaxBase: 50_000_000, computedTax: 5_000_000, giftTaxPaid: 0 }];
    const merged = special([fund(1_000_000_000), corp()], { priorGiftsWithin10Years: prior("father") } as Partial<GiftTaxInput>);
    expect(warnings(merged)).toHaveLength(0);
    expect([merged.computedTax, merged.ordinaryStreamTax, merged.finalTax]).toEqual([229_000_000, 217_280_000, 267_280_000]);
    const separate = special([fund(1_000_000_000), corp()], { priorGiftsWithin10Years: prior("spouse") } as Partial<GiftTaxInput>);
    expect(separate.finalTax).toBe(233_330_000);
  });
});

describe("앞 증여를 합산한 신고의 한도 — 교재 산식의 ㉮·㉠에 같은 앞 증여를 더한다 (사용자 결정 2026-12-26 · 조심 2023광0599)", () => {
  const item = (over: Partial<NonNullable<EstateItem["deemedGiftTaxCap"]>> = {}) => {
    const it = buildGiftWizardPrefill(FORM, calcSpecificCorpGiftMulti(ROSTER)).giftItems![0] as EstateItem;
    return { ...it, deemedGiftTaxCap: { ...it.deemedGiftTaxCap!, ...over } } as EstateItem;
  };
  const prior = (over: Record<string, unknown> = {}) => ({
    giftDate: "2020-01-01", donor: "father", isHeir: true, giftAmount: 100_000_000, giftTaxBase: 50_000_000, computedTax: 5_000_000, giftTaxPaid: 0, ...over,
  });
  const file = (priors: unknown[], over: Partial<GiftTaxInput> = {}, it = item()) =>
    calcGiftTax({ ...wizard([it], priors), donor: "father", ...over } as GiftTaxInput);
  const capRow = (r: ReturnType<typeof calcGiftTax>) => r.breakdown.find((b) => b.label.includes("§45의5② 특정법인 증여세 한도"));

  it("[L-24] 교재 사례2 + 앞 증여 1억 — 산출세액 229,000,000 → 기납부 5,000,000 → 신고세액공제 → 217,280,000", () => {
    // ㉮ (14.49억 + 1억 − 5천만) × 40% − 1.6억 = 439,600,000
    // ㉠ (18억 + 1억 − 5천만) × 40% − 1.6억 = 580,000,000 · ㉡ 351,000,000 → 한도 229,000,000
    const r = file([prior()]);
    expect([r.computedTax, r.creditDetail.giftTaxCredit, r.creditDetail.filingCredit, r.finalTax]).toEqual([229_000_000, 5_000_000, 6_720_000, 217_280_000]);
    expect(capRow(r)).toMatchObject({
      amount: -210_600_000,
      note: "앞 증여를 합산한 직접증여 가정 증여세 580,000,000 − 법인세 상당액 351,000,000 = 229,000,000",
    });
    expect(r.appliedLaws).toContain("상증법 §45의5②");
    expect(r.warnings.filter((w) => w.includes("45의5"))).toHaveLength(0);
    const b10 = (n: string) => r.besshi10Rows!.find((x) => x.number === n)!.amount;
    expect([b10("㊱"), b10("㊳"), b10("㊳") - b10("㊶")]).toEqual([229_000_000, 229_000_000, b10("㊿")]);
    const form = (n: string) => r.filingFormRows!.find((x) => x.number === n)!.amount;
    expect(form("⑦") - form("⑩") - form("⑪")).toBe(form("⑫"));
  });

  it("[L-25] 앞 증여가 0원에 가까워지면 앞 증여 없는 신고의 세액과 이어진다", () => {
    const r = file([prior({ giftAmount: 10_000_000, giftTaxBase: 0, computedTax: 0 })]);
    // 1천만원을 더하면 ㉮·㉠가 함께 4,000,000 늘어난다
    expect(r.computedTax).toBe(189_000_000 + 4_000_000);
  });

  it("[L-26] 공제는 이 신고의 공제로 양쪽을 다시 계산한다 — 이관 당시 공제와 달라도 적용한다", () => {
    const r = file([prior({ donor: "spouse", giftTaxBase: 0, computedTax: 0 })], {
      donor: "spouse", donorRelation: "spouse", deductionInput: { donorRelation: "spouse" },
    } as unknown as Partial<GiftTaxInput>);
    // ㉮ (15.49억 − 6억) × 30% − 6천만 = 224,700,000 · ㉠ (19억 − 6억) × 40% − 1.6억 = 360,000,000 − 351,000,000
    expect(r.computedTax).toBe(9_000_000);
  });

  it("[L-27] 증여의제이익 기준 거래(2022.2.14.까지)는 ㉠가 합산 산출세액과 같아 법인세 상당액만큼만 준다", () => {
    const r = file([prior()], {}, item({ directGift: { value: 1_449_000_000, corpTaxShare: 351_000_000 } }));
    expect(r.computedTax).toBe(439_600_000 - 351_000_000);
  });

  it("[L-28] 한도가 음수면 0원이고, 합산 산출세액보다 크면 자르지 않는다", () => {
    expect(file([prior()], {}, item({ directGift: { value: 1_800_000_000, corpTaxShare: 900_000_000 } })).finalTax).toBe(0);
    const loose = file([prior()], {}, item({ directGift: { value: 1_800_000_000, corpTaxShare: 0 } }));
    expect([loose.computedTax, capRow(loose)]).toEqual([439_600_000, undefined]);
  });

  it("[L-29] 이관한 가액과 다르거나 다른 증여재산이 있으면 앞 증여를 합산해도 적용하지 않는다", () => {
    const changed = file([prior()], {}, { ...item(), marketValue: 1_000_000_000 });
    expect(capRow(changed)).toBeUndefined();
    const two = calcGiftTax({ ...wizard([item(), { id: "o", category: "cash", name: "현금", marketValue: 1_000_000 } as EstateItem], [prior()]), donor: "father" } as GiftTaxInput);
    expect(capRow(two)).toBeUndefined();
    expect(two.warnings.some((w) => w.includes("다른 증여재산이 함께 있어"))).toBe(true);
  });

  it("[L-30] 조부모 증여는 앞 증여를 더한 한도를 먼저 적용하고, 그 산출세액의 할증에서 앞 할증을 뺀다", () => {
    const r = file([prior({ donor: "grandparent", additionalGenerationSkipSurcharge: 1_500_000 })], { donor: "grandparent", isGenerationSkip: true } as Partial<GiftTaxInput>);
    // 229,000,000 × 30% = 68,700,000 − 1,500,000
    expect([r.computedTax, r.generationSkipSurcharge]).toEqual([229_000_000, 67_200_000]);
    const b10 = (n: string) => r.besshi10Rows!.find((x) => x.number === n)!.amount;
    expect(b10("㊳") - b10("㊶")).toBe(b10("㊿"));
  });

  it("[L-31] §58② 공제한도의 산출세액이 한도 전·후 어느 쪽인지에 따라 공제액이 갈리면 확인 필요를 알린다", () => {
    const notice = (r: ReturnType<typeof calcGiftTax>) => r.warnings.filter((w) => w.includes("한도 적용 전 산출세액으로 계산하면"));
    // 앞 증여 과세표준 10억·산출 240,000,000: 한도 후 산출세액 × 10억 ÷ 과세표준이 더 작다
    const big = file([prior({ giftAmount: 1_050_000_000, giftTaxBase: 1_000_000_000, computedTax: 240_000_000 })], {}, item({ directGift: { value: 1_800_000_000, corpTaxShare: 500_000_000 } }));
    // ㉠ (18억 + 10.5억 − 5천만) × 40% − 1.6억 = 960,000,000 → 한도 460,000,000 × 10억 ÷ 24.49억 = 187,831,768
    expect([big.computedTax, big.creditDetail.giftTaxCredit]).toEqual([460_000_000, 187_831_768]);
    expect(notice(big)).toHaveLength(1);
    expect(big.creditDetail.giftTaxCredit).toBe(big.priorGiftCreditDetail!.creditLimit);
    expect(notice(file([prior()]))).toHaveLength(0);
  });

  it("[L-35] 과소신고 — 신고한 과세표준이 결정과 같으면 신고세액공제도 같다(앞 증여 할증을 두 번 빼지 않는다)", () => {
    const it0 = { ...item({ basis: { deemedGiftValue: 2_500_000_000, giftDeduction: 20_000_000 }, directGift: { value: 3_000_000_000, corpTaxShare: 400_000_000 } }), marketValue: 2_500_000_000 } as EstateItem;
    const base = {
      donor: "grandparent", isGenerationSkip: true, isMinorDonee: true, donorRelation: "lineal_ascendant_minor", deductionInput: { donorRelation: "lineal_ascendant_minor" },
    } as unknown as Partial<GiftTaxInput>;
    const p = [prior({ giftDate: "2023-05-01", donor: "grandparent", giftAmount: 500_000_000, giftTaxBase: 480_000_000, computedTax: 86_000_000, additionalGenerationSkipSurcharge: 25_800_000 })];
    const full = file(p, base, it0);
    const reported = (reportedTaxBase: number) =>
      file(p, { ...base, filingPenalty: { filingStatus: "on_time", isUnderReported: true, originalFiledTax: 0 }, creditInput: { isFiledOnTime: true, reportedTaxBase } } as unknown as Partial<GiftTaxInput>, it0);
    expect(capRow(full)).toBeDefined();
    const same = reported(full.taxBase);
    expect(same.creditDetail.filingCreditReported).toBeDefined();
    expect([same.creditDetail.filingCredit, same.finalTax]).toEqual([full.creditDetail.filingCredit, full.finalTax]);
    expect(reported(full.taxBase / 2).creditDetail.filingCredit).toBeLessThan(full.creditDetail.filingCredit);
  });

  it("[L-36] 인수 채무가 있어도 실제 과세가액을 넣은 한도는 실제 산출세액과 같아 걸리지 않는다", () => {
    const it0 = { ...item({ basis: { deemedGiftValue: 1_600_000_000, giftDeduction: 20_000_000 }, directGift: { value: 1_600_000_000, corpTaxShare: 0 } }), marketValue: 2_300_000_000, assumedDebtForGift: 700_000_000 } as EstateItem;
    const r = file([prior({ donor: "grandparent" })], {
      donor: "grandparent", isGenerationSkip: true, isMinorDonee: true, donorRelation: "lineal_ascendant_minor", deductionInput: { donorRelation: "lineal_ascendant_minor" },
    } as unknown as Partial<GiftTaxInput>, it0);
    expect(r.generationSkipSurchargeDetail!.surchargeRate).toBe(0.4);
    expect(capRow(r)).toBeUndefined();
  });
});

describe("한도가 걸린 신고를 이력에서 앞 증여로 불러오면 한도 적용 전 산출세액을 옮긴다 (자본거래관리과-441)", () => {
  const corp = () => buildGiftWizardPrefill(FORM, calcSpecificCorpGiftMulti(ROSTER)).giftItems![0] as EstateItem;
  const recordOf = (input: GiftTaxInput, result = calcGiftTax(input)) =>
    [{
      id: "h1", userId: "local-user" as never, taxType: "gift", title: "이력", clientId: null, taxLawVersion: input.giftDate, linkedCalculationId: null,
      inputData: JSON.parse(JSON.stringify({ ...input, priorGifts: input.priorGiftsWithin10Years })),
      resultData: JSON.parse(JSON.stringify({ success: true, result })),
      createdAt: "2026-03-02T00:00:00.000Z", updatedAt: "2026-03-02T00:00:00.000Z",
    }] as never;
  const candidateOf = (input: GiftTaxInput) => {
    const { candidates, warnings } = filterPriorGiftCandidates(recordOf(input), "2026-10-01", null, [], input.donor);
    expect(warnings).toEqual([]);
    return candidates[0]!;
  };
  const inheritanceCandidateOf = (input: GiftTaxInput, deathDate = "2026-12-01") => {
    const { candidates, warnings } = filterInheritancePriorGiftCandidates(recordOf(input), deathDate, []);
    expect(warnings).toEqual([]);
    return candidates[0]!;
  };
  const father = (priors: unknown[] = [], items = [corp()]) => ({ ...wizard(items, priors), donor: "father" }) as GiftTaxInput;
  const sub = { giftDate: "2020-01-01", donor: "father", isHeir: true, giftAmount: 100_000_000, giftTaxBase: 50_000_000, computedTax: 5_000_000, giftTaxPaid: 0 };

  it("[L-32] 한도 후 189,000,000이 아니라 399,600,000을 옮기고, 다음 증여의 §58 공제가 그 금액이 된다", () => {
    const c = candidateOf(father());
    expect([c.computedTax, c.roundComputedTax, c.beforeSpecificCorpLimit]).toEqual([399_600_000, 399_600_000, true]);
    const next = calcGiftTax({ ...father([candidateToPriorGift(c)], [{ id: "n", category: "cash", name: "현금", marketValue: 100_000_000 } as EstateItem]), giftDate: "2026-10-01" });
    expect(next.creditDetail.giftTaxCredit).toBe(399_600_000);
  });

  it("[L-33] 앞 증여를 합산한 신고·조부모 증여도 한도 전 산출세액(할증 제외)으로 되돌린다", () => {
    expect(candidateOf(father([sub])).computedTax).toBe(439_600_000);
    const gp = candidateOf({ ...father(), donor: "grandparent", isGenerationSkip: true } as GiftTaxInput);
    expect(gp.computedTax).toBe(399_600_000);
  });

  it("[L-34] 한도가 걸리지 않은 이력은 그대로다", () => {
    const c = candidateOf(father([], [{ ...corp(), deemedGiftTaxCap: undefined }]));
    expect([c.computedTax, c.beforeSpecificCorpLimit]).toEqual([399_600_000, undefined]);
  });

  it("[L-37] 상속 모드 — 증여세액공제(§28)에 쓰는 기납부 증여세도 한도 적용 전 산출세액이다 (사용자 결정 2026-12-26)", () => {
    const c = inheritanceCandidateOf(father());
    expect([c.roundComputedTax, c.beforeSpecificCorpLimit]).toEqual([399_600_000, true]);
    expect(candidateToPriorGift(c, { forInheritance: true })).toMatchObject({ giftAmount: 1_449_000_000, giftTaxPaid: 399_600_000, giftTaxBase: 1_399_000_000 });
    // 앞 증여를 합산한 회차: 439,600,000 − 그 회차 §58 공제 5,000,000
    expect(inheritanceCandidateOf(father([sub])).roundComputedTax).toBe(434_600_000);
  });

  it("[L-37b] 앞 증여를 합산한 회차 — 빼는 앞 회차 공제도 한도 적용 전 기준이다", () => {
    const withShare = (corpTaxShare: number) => {
      const it0 = corp();
      return { ...it0, deemedGiftTaxCap: { ...it0.deemedGiftTaxCap!, directGift: { value: 1_800_000_000, corpTaxShare } } } as EstateItem;
    };
    // 한도 0원 — 이력의 §58 공제는 0원이지만 한도 전에는 5,000,000을 뺀다
    const zero = father([sub], [withShare(900_000_000)]);
    expect(calcGiftTax(zero).creditDetail.giftTaxCredit).toBe(0);
    expect(inheritanceCandidateOf(zero).roundComputedTax).toBe(434_600_000);
    // 이력의 §58 공제 187,831,768(한도 후 기준) → 한도 전 기준 240,000,000
    const big = father([{ ...sub, giftAmount: 1_050_000_000, giftTaxBase: 1_000_000_000, computedTax: 240_000_000 }], [withShare(500_000_000)]);
    expect(calcGiftTax(big).creditDetail.giftTaxCredit).toBe(187_831_768);
    expect(inheritanceCandidateOf(big).roundComputedTax).toBe(819_600_000 - 240_000_000);
    expect(candidateOf(big)).toMatchObject({ computedTax: 819_600_000, roundPriorTaxCredit: 240_000_000 });
  });

  it("[L-37c] 이미 불러온 회차면 다시 불러오라고 알리고, 한도가 없는 이력은 종전 문구 그대로다", () => {
    const added = (input: GiftTaxInput) => filterInheritancePriorGiftCandidates(recordOf(input), "2026-12-01", ["h1"]).warnings[0]!.message;
    expect(added(father())).toContain("행을 삭제하고 다시 불러오세요");
    expect(added(father([], [{ ...corp(), deemedGiftTaxCap: undefined }]))).toBe("이미 사전증여 목록에 추가된 회차");
  });

  it("[L-38] 상속 모드 — 상속개시 전 5년 안의 특정법인 이력이면 나머지 이익을 직접 입력하라고 알린다", () => {
    expect(inheritanceCandidateOf(father()).specificCorpRemainderNotice).toBe(true);
    expect(inheritanceCandidateOf(father(), "2031-03-02").specificCorpRemainderNotice).toBe(true); // 5년째 날
    expect(inheritanceCandidateOf(father(), "2031-03-03").specificCorpRemainderNotice).toBeUndefined();
    const cash = { id: "c", category: "cash", name: "현금", marketValue: 100_000_000 } as EstateItem;
    const plain = inheritanceCandidateOf(father([], [cash]));
    expect([plain.specificCorpRemainderNotice, plain.beforeSpecificCorpLimit]).toEqual([undefined, undefined]);
    expect(candidateOf(father()).specificCorpRemainderNotice).toBeUndefined(); // 증여 모드
  });
});
