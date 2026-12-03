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
import {
  hasPreAmendmentNomineePriorConflict,
  PRE_AMENDMENT_NOMINEE_PRIOR_MESSAGE,
} from "@/lib/tax-engine/gift-nominee-trust-era";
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

describe("§45의2 개정 전 의제분 — 마법사 §47② 합산 대상 차단", () => {
  const prior = (over: Partial<PriorGift> = {}): PriorGift => ({
    giftDate: "2012-05-01",
    isHeir: false,
    giftAmount: 100_000_000,
    giftTaxPaid: 0,
    donor: "other",
    giftTaxBase: 100_000_000,
    computedTax: 10_000_000,
    ...over,
  });
  const items = () => {
    const { form, result } = run("2015-12-01");
    return buildGiftWizardPrefill(form, result).giftItems!;
  };

  it("[NTE-5] 같은 증여자 10년 내 사전증여 → 대상", () => {
    expect(hasPreAmendmentNomineePriorConflict(items(), [prior()], "2015-12-01", "other")).toBe(true);
  });

  it.each([
    ["다른 증여자", [prior({ donor: "spouse" })], "2015-12-01"],
    ["10년 경과", [prior({ giftDate: "2005-11-30" })], "2015-12-01"],
    ["합계 1천만원 미만", [prior({ giftAmount: 9_999_999 })], "2015-12-01"],
    ["2019.1.1. 이후 의제분", [prior()], "2019-01-01"],
    ["사전증여 없음", [], "2015-12-01"],
  ])("[NTE-6] 긍정 짝: %s → 비대상", (_n, priors, date) => {
    expect(hasPreAmendmentNomineePriorConflict(items(), priors as PriorGift[], date as string, "other")).toBe(false);
  });

  it("[NTE-7] ⑧ validateStep이 같은 문구로 차단", () => {
    const form = { ...INITIAL_FORM, giftDate: "2015-12-01", donor: "other" as const, giftItems: items(), priorGifts: [prior()] };
    const messages = [0, 1, 2, 3].map((s) => validateStep(s, form));
    expect(messages).toContain(PRE_AMENDMENT_NOMINEE_PRIOR_MESSAGE);
  });

  it("[NTE-8] ⑫ refine도 같은 문구로 차단", () => {
    const messages: string[] = [];
    refineGiftRequiredInputs(
      { donor: "other", giftDate: "2015-12-01", giftItems: items(), priorGiftsWithin10Years: [prior()], creditInput: {} },
      { addIssue: (i: { message?: string }) => messages.push(i.message ?? "") } as unknown as Parameters<typeof refineGiftRequiredInputs>[1],
    );
    expect(messages).toContain(PRE_AMENDMENT_NOMINEE_PRIOR_MESSAGE);
  });

  it.each([
    ["2015-12-01", true, "명의신탁 결정세액"],
    ["2025-03-15", false, "합산배제 결정세액"],
  ])("[NTE-9] %s 본세 — 세액 산식은 같고 명칭만 갈린다", (giftDate, before, label) => {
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
    expect(r.aggregationExcludedDetail?.preAmendmentNominee).toBe(before);
    expect(r.aggregationExcludedDetail?.breakdown.map((s) => s.label)).toContain(label);
  });
});
