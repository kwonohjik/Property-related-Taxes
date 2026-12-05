/**
 * §45의2 명의신탁 — 2019.1.1. 의제분 경계(2018.12.31. 개정 부칙 §3·§6).
 * 교재 사례(평가기준일 2015.10.31. · 15,000 × 18,375 = 275,625,000)를 폼 → ④ → ⑫ → 엔진으로 통과시킨다.
 */
import { describe, expect, it } from "vitest";

import { INITIAL_DEEMED } from "@/components/calc/deemed-gift/shared";
import { buildDeemedGiftInput } from "@/lib/calc/gift-deemed-api";
import { calcGiftTax } from "@/lib/tax-engine/gift-tax";
import { buildGiftWizardPrefill } from "@/lib/calc/gift-deemed-prefill";
import { calcDeemedGift } from "@/lib/tax-engine/gift-deemed";
import { deemedGiftInputSchema } from "@/lib/validators/gift-deemed-input";
import { PRE_2004_NOMINEE_TAX_MESSAGE } from "@/lib/tax-engine/gift-nominee-trust-era";
import { nomineeAggregationGate } from "@/lib/tax-engine/gift-nominee-trust-era";
import { validateStep } from "@/components/calc/gift-tax-form-validate";
import { INITIAL_FORM } from "@/components/calc/gift-tax-form-shared";
import { refineGiftRequiredInputs } from "@/lib/validators/inheritance-gift-required-refines";
import type { PriorGift } from "@/lib/tax-engine/types/inheritance-gift.types";

function run(giftDate: string) {
  const form = {
    ...INITIAL_DEEMED,
    type: "nominee_trust" as const,
    giftDate,
    ntValuationMode: "per_share" as const,
    ntPerSharePrice: "15000",
    ntNewShares: "18375",
  };
  const wire = JSON.parse(JSON.stringify(buildDeemedGiftInput(form)));
  const parsed = deemedGiftInputSchema.parse(wire);
  const result = calcDeemedGift(parsed as Parameters<typeof calcDeemedGift>[0]);
  return { form, result, text: result.nomineeCapitalIncrease!.liabilityText };
}

describe("§45의2 명의신탁 — 행위시법", () => {
  it.each(["2015-12-01", "2018-12-31"])("[NTE-1] %s 의제분 — 명의자 납세·합산 대상", (d) => {
    const { result, text } = run(d);
    expect(result.deemedGiftValue).toBe(275_625_000);
    expect(text).toContain("납세의무자=명의자(수증자), 실제소유자 연대납부");
    expect(text).toContain("합산배제증여재산이 아니며");
    expect(text).not.toContain("§4의2②");
    expect(result.breakdown[0].note).toContain(text);
  });

  it.each(["2019-01-01", "2020-01-01"])("[NTE-2] %s — 현행 + 부칙 §6 확인 안내", (d) => {
    const { text } = run(d);
    expect(text).toContain("납세의무자=실제소유자(상증법 §4의2②)");
    expect(text).toContain("부칙 §6");
  });

  it("[NTE-3] 2025-03-15 — 현행, 부칙 안내 없음", () => {
    const { text } = run("2025-03-15");
    expect(text).toContain("합산배제증여재산(상증법 §47①)");
    expect(text).not.toContain("부칙");
  });

  it("[NTE-4] 총액 모드도 같은 안내", () => {
    const r = calcDeemedGift({ type: "nominee_trust", propertyValue: 500_000_000, hasTaxAvoidancePurpose: true, giftDate: new Date("2015-12-01") });
    expect(r.breakdown[1].note).toContain("납세의무자=명의자(수증자)");
  });
});

describe("§45의2 개정 전 의제분 — 마법사 §47② 합산", () => {
  const prior = (over: Partial<PriorGift> = {}): PriorGift => ({
    giftDate: "2012-05-01",
    isHeir: false,
    giftAmount: 100_000_000,
    giftTaxPaid: 0,
    donor: "other",
    sameDonorAsCurrent: true,
    giftTaxBase: 100_000_000,
    computedTax: 10_000_000,
    ...over,
  });
  /** 증여재산공제를 받은 회차 — 과세표준 < 가액 */
  const deducted = () => prior({ giftTaxBase: 50_000_000, computedTax: 5_000_000 });
  const items = () => {
    const { form, result } = run("2015-12-01");
    return buildGiftWizardPrefill(form, result).giftItems!;
  };
  const gate = (priors: PriorGift[], date = "2015-12-01") =>
    nomineeAggregationGate({ giftItems: items(), priorGifts: priors, giftDate: date, donor: "other", specialTreatment: undefined, grossUp: false });

  it("[NTE-5] 비친족 · 공제 없던 사전증여 → 계산(차단 아님)", () => {
    expect(gate([prior()])).toBeUndefined();
  });

  it.each([
    ["다른 증여자", [prior({ donor: "spouse" as const, giftTaxBase: 0 })], "2015-12-01"],
    ["10년 경과", [prior({ giftDate: "2005-11-30", giftTaxBase: 0 })], "2015-12-01"],
    ["합계 1천만원 미만", [prior({ giftAmount: 9_999_999, giftTaxBase: 0 })], "2015-12-01"],
    ["2019.1.1. 이후 의제분", [prior({ giftTaxBase: 0 })], "2019-01-01"],
    ["사전증여 없음", [], "2015-12-01"],
  ])("[NTE-6] 긍정 짝: %s → 과세표준 대조 대상 아님", (_n, priors, date) => {
    expect(gate(priors as PriorGift[], date as string)).toBeUndefined();
  });

  it("[NTE-7] ⑧ validateStep이 공제받은 회차(C4)를 같은 문구로 차단", () => {
    const form = { ...INITIAL_FORM, giftDate: "2015-12-01", donor: "other" as const, giftItems: items(), priorGifts: [deducted()] };
    const message = gate([deducted()])!.message;
    expect(gate([deducted()])!.code).toBe("C4");
    expect(validateStep(2, form)).toBe(message);
    expect(validateStep(3, form)).toBe(message);
  });

  it("[NTE-8] ⑫ refine도 같은 문구·path로 차단", () => {
    const issues: { message?: string; path?: (string | number)[] }[] = [];
    refineGiftRequiredInputs(
      { donor: "other", giftDate: "2015-12-01", giftItems: items(), priorGiftsWithin10Years: [deducted()], creditInput: {}, deductionInput: { donorRelation: "none" } },
      { addIssue: (i: { message?: string; path?: (string | number)[] }) => issues.push(i) } as unknown as Parameters<typeof refineGiftRequiredInputs>[1],
    );
    expect(issues).toEqual([expect.objectContaining({ path: ["priorGiftsWithin10Years"], message: gate([deducted()])!.message })]);
  });

  it.each([
    ["2015-12-01", true, "증여세 결정세액"],
    ["2025-03-15", false, "합산배제 결정세액"],
  ])("[NTE-9] %s 본세 — 개정 전은 일반 스트림, 이후는 합산배제 스트림", (giftDate, before, label) => {
    const r = calcGiftTax({
      giftDate,
      donorRelation: "other_relative",
      donor: "other",
      giftItems: items(),
      priorGiftsWithin10Years: [],
      isGenerationSkip: false,
      isMinorDonee: false,
      deductionInput: { donorRelation: "other_relative" },
      creditInput: { isFiledOnTime: false },
    });
    // 275,625,000 × 20% − 1천만 = 45,125,000 (§55①1호 — 공제 없음)
    expect(r.finalTax).toBe(45_125_000);
    expect(r.aggregationExcludedDetail === undefined).toBe(before);
    expect(r.nomineeAggregationDetail !== undefined).toBe(before);
    expect((r.aggregationExcludedDetail?.breakdown ?? r.breakdown).map((s) => s.label)).toContain(label);
  });
});

describe("§45의2 2004.1.1. 전 의제분 — 증여재산가액만, 세액 계산 차단", () => {
  const eraGate = (giftItems: Parameters<typeof nomineeAggregationGate>[0]["giftItems"], giftDate: string) =>
    nomineeAggregationGate({ giftItems, priorGifts: [], giftDate, donor: "other", specialTreatment: undefined, grossUp: false });
  const prefill = (date: string) => {
    const { form, result } = run(date);
    return buildGiftWizardPrefill(form, result).giftItems!;
  };

  it("[NT04-1] 2003-12-31 — 가액은 같고 안내가 공제 적용·미지원을 말한다", () => {
    const { result, text } = run("2003-12-31");
    expect(result.deemedGiftValue).toBe(275_625_000);
    expect(text).toContain("1997~2003년: 증여재산공제·재해손실공제를 뺀 금액, 구 상증법 §55①");
    expect(text).toContain("세액 계산 미지원");
    expect(text).not.toContain("증여재산공제 없음");
    expect(text).not.toContain("§47②");
  });

  it("[NT04-2] 경계 2004-01-01 — 공제 없음(§55①1호), 개정 전 합산 안내", () => {
    const { text } = run("2004-01-01");
    expect(text).toContain("증여재산공제 없음(§55①1호)");
    expect(text).toContain("합산배제증여재산이 아니며");
    expect(eraGate(prefill("2004-01-01"), "2004-01-01")).toBeUndefined();
  });

  it("[NT04-3] ⑧·⑫ — 사전증여가 없어도 차단", () => {
    const items = prefill("2003-12-31");
    const form = { ...INITIAL_FORM, giftDate: "2003-12-31", donor: "other" as const, giftItems: items };
    expect([0, 1, 2, 3].map((s) => validateStep(s, form))).toContain(PRE_2004_NOMINEE_TAX_MESSAGE);
    const messages: string[] = [];
    refineGiftRequiredInputs(
      { donor: "other", giftDate: "2003-12-31", giftItems: items, priorGiftsWithin10Years: [], creditInput: {}, deductionInput: { donorRelation: "none" } },
      { addIssue: (i: { message?: string }) => messages.push(i.message ?? "") } as unknown as Parameters<typeof refineGiftRequiredInputs>[1],
    );
    expect(messages).toContain(PRE_2004_NOMINEE_TAX_MESSAGE);
  });

  it("[NT04-4] 긍정 짝: 2004 전이라도 명의신탁 항목이 아니면 비대상", () => {
    expect(eraGate([{ isAggregationExcludedGift: true, aggregationExcludedClass: "general" }], "2003-12-31")).toBeUndefined();
  });
});
