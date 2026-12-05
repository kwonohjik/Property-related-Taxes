/**
 * 상증법 §47② — 관계가 같아도 «다른 사람»의 증여는 합산하지 않는다 (교재 §53 기타②)
 * 계획: docs/00-pm/gift-same-donor-aggregation.plan.md §2·§4
 *
 * §47②의 «동일인»을 넓히는 괄호는 «직계존속의 배우자» 하나다. 친조부와 외조부, 형과 누나, 삼촌과 고모는
 * 동일인이 아니다. 이혼한 부부(부·모)와 전 배우자는 범위 밖이다(§58 안분 근거 확인 전 — 계획 §3.2).
 */
import { describe, expect, it } from "vitest";

import { validateStep } from "@/components/calc/gift-tax-form-validate";
import { INITIAL_FORM } from "@/components/calc/gift-tax-form-shared";
import type { FormState } from "@/components/calc/gift-tax-form-shared";
import { buildGiftTaxInput } from "@/lib/calc/gift-api";
import { firstPrefilledPriorRoundIssue } from "@/lib/calc/gift-prior-prefill-gate";
import { prefilledPriorRoundIssue } from "@/lib/calc/gift-prior-prefill-gate";
import { calcGiftTax } from "@/lib/tax-engine/gift-tax";
import { aggregatePriorGiftsForGift } from "@/lib/tax-engine/gift-prior-aggregation";
import { toExcessDividendPriorGifts } from "@/lib/tax-engine/gift-deemed/excess-dividend-prior";
import { giftTaxInputSchema } from "@/lib/validators/property-valuation-input";
import type { EstateItem } from "@/lib/tax-engine/types/inheritance-gift.types";
import type { GiftDonorRelation } from "@/lib/tax-engine/types/inheritance-gift.types";
import type { GiftTaxInput } from "@/lib/tax-engine/types/inheritance-gift.types";
import type { PriorGift } from "@/lib/tax-engine/types/inheritance-gift.types";

const DATE = "2023-02-02";
const cash = (marketValue: number): EstateItem => ({ id: "c", category: "cash", name: "현금", marketValue });

const prior = (donor: GiftDonorRelation, over: Partial<PriorGift> = {}): PriorGift => ({
  giftDate: "2022-05-02",
  isHeir: false,
  giftAmount: 100_000_000,
  giftTaxPaid: 0,
  donor,
  ...over,
});

const form = (
  donor: GiftDonorRelation,
  priors: PriorGift[],
  priorUsedDeduction = "",
  current = 100_000_000,
): FormState => ({
  ...INITIAL_FORM,
  giftDate: DATE,
  donor,
  giftItems: [cash(current)],
  priorGifts: priors,
  priorUsedDeduction,
});

const parse = (f: FormState) => giftTaxInputSchema.safeParse(JSON.parse(JSON.stringify(buildGiftTaxInput(f))));

const zodPriorPaths = (f: FormState): string[] => {
  const r = parse(f);
  return r.success ? [] : r.error.issues.map((i) => i.path.join(".")).filter((p) => p.startsWith("priorGifts"));
};

/** ④ → ⑫ → 엔진 (route와 같은 순서) */
const calcThroughApi = (f: FormState) => {
  const r = parse(f);
  if (!r.success) throw new Error(r.error.issues.map((i) => `${i.path.join(".")} ${i.message}`).join(" / "));
  return calcGiftTax(r.data as unknown as GiftTaxInput);
};

/** 계획 §2 실측 — [사례, 관계, 금번, 1차 ⑤·⑦(·⑫), 기사용 공제, 같은 사람 세액, 다른 사람 세액] */
const MEASURED: [string, GiftDonorRelation, number, Partial<PriorGift>, string, number, number][] = [
  ["교재 기타② 삼촌 → 다른 친족", "other_relative", 200_000_000, { giftTaxBase: 90_000_000, computedTax: 9_000_000 }, "10,000,000", 37_830_000, 29_100_000],
  ["형제 2명", "sibling", 100_000_000, { giftTaxBase: 90_000_000, computedTax: 9_000_000 }, "10,000,000", 18_430_000, 9_700_000],
  ["친조부 → 외조부 (§57)", "grandparent", 100_000_000, { giftTaxBase: 50_000_000, computedTax: 5_000_000, wasGenerationSkip: true, additionalGenerationSkipSurcharge: 1_500_000 }, "50,000,000", 18_915_000, 12_610_000],
  ["자녀 2명", "lineal_descendant", 100_000_000, { giftTaxBase: 50_000_000, computedTax: 5_000_000 }, "50,000,000", 14_550_000, 9_700_000],
  ["타인 2명", "other", 100_000_000, { giftTaxBase: 100_000_000, computedTax: 10_000_000 }, "0", 19_400_000, 9_700_000],
];

describe("[SD-1] 계획 §2 실측 — 같은 사람 / 다른 사람", () => {
  it.each(MEASURED)("%s", (_n, donor, current, round, used, same, different) => {
    const asSame = form(donor, [prior(donor, { ...round, sameDonorAsCurrent: true })], "", current);
    expect(validateStep(3, asSame)).toBeNull();
    expect(calcThroughApi(asSame).finalTax).toBe(same);

    const asDifferent = form(donor, [prior(donor, { ...round, sameDonorAsCurrent: false })], used, current);
    expect(validateStep(3, asDifferent)).toBeNull();
    expect(calcThroughApi(asDifferent).finalTax).toBe(different);
  });

  it.each(MEASURED)("%s — 순수 엔진의 미선택은 종전대로 같은 사람", (_n, donor, current, round, _u, same) => {
    const input = buildGiftTaxInput(form(donor, [prior(donor, round)], "", current));
    expect(calcGiftTax(input).finalTax).toBe(same);
  });
});

describe("[SD-2] 부·모(A)와 배우자(C)는 범위 밖 — «다른 사람» 값이 와도 합산한다", () => {
  it.each([
    ["father", "mother"],
    ["spouse", "spouse"],
  ] as const)("금번 %s · 사전 %s", (current, priorDonor) => {
    const r = aggregatePriorGiftsForGift([prior(priorDonor, { sameDonorAsCurrent: false })], DATE, current);
    expect(r.matchedPriorGifts).toHaveLength(1);
    expect(r.otherGroupPriorGifts).toHaveLength(0);
  });
});

describe("[SD-3] ⑧ ↔ ⑫ 격자 — 증여자 7 × 답 3 (⑤·⑦ 공란, 금번과 같은 관계)", () => {
  const ASKED: GiftDonorRelation[] = ["grandparent", "lineal_descendant", "sibling", "other_relative", "other"];
  const NOT_ASKED: GiftDonorRelation[] = ["father", "spouse"];
  const cases = [...ASKED, ...NOT_ASKED].flatMap((donor) =>
    [undefined, true, false].map((answer) => {
      const asked = ASKED.includes(donor);
      const fields = asked && answer === false
        ? []
        : [...(asked && answer === undefined ? ["sameDonorAsCurrent"] : []), "giftTaxBase", "computedTax"];
      return [donor, answer, fields] as const;
    }),
  );

  it.each(cases)("%s · 답 %s", (donor, answer, fields) => {
    const f = form(donor, [prior(donor, { sameDonorAsCurrent: answer })], "0");
    expect(zodPriorPaths(f)).toEqual(fields.map((x) => `priorGiftsWithin10Years.0.${x}`));
    expect(validateStep(2, f) === null).toBe(fields.length === 0);
  });

  it("미선택 메시지가 ⑤·⑦보다 먼저", () => {
    expect(validateStep(2, form("sibling", [prior("sibling")]))).toMatch(/^사전증여 1: 이번 증여자와 같은 사람인지 선택/);
  });
});

describe("[SD-4] 묻지 않는 회차", () => {
  it.each([
    ["다른 관계 그룹", "father" as const, prior("sibling")],
    ["조특법 특례 회차", "grandparent" as const, prior("grandparent", { specialTreatmentType: "startup" })],
    ["금번 증여 전에 사망한 형제(이번 증여자일 수 없음)", "sibling" as const, prior("sibling", { donorDeceasedDate: "2022-12-01", giftTaxBase: 90_000_000, computedTax: 9_000_000 })],
  ])("%s", (_n, current, p) => {
    expect(zodPriorPaths(form(current, [p], "0"))).toEqual([]);
    expect(validateStep(2, form(current, [p], "0"))).toBeNull();
  });

  it.each([
    ["사망한 조부모는 배우자(조모)가 이번 증여자일 수 있다", prior("grandparent", { donorDeceasedDate: "2022-12-01", giftTaxBase: 50_000_000, computedTax: 5_000_000 })],
    ["금번 증여 뒤에 사망", prior("sibling", { donorDeceasedDate: "2023-03-01", giftTaxBase: 90_000_000, computedTax: 9_000_000 })],
  ])("묻는다: %s", (_n, p) => {
    expect(zodPriorPaths(form(p.donor!, [p], "0"))).toEqual(["priorGiftsWithin10Years.0.sameDonorAsCurrent"]);
  });
});

describe("[SD-5] §53 후단 — «다른 사람» 회차의 공제도 같은 10년 한도", () => {
  const different = (donor: GiftDonorRelation) => form(donor, [prior(donor, { sameDonorAsCurrent: false })]);

  it.each(["other_relative", "sibling", "grandparent", "lineal_descendant"] as const)("%s — 기사용 공제 공란 차단", (donor) => {
    expect(validateStep(3, different(donor))).toContain("§53 후단");
  });

  it("타인(§53 공제 없음)은 요구하지 않는다", () => {
    expect(validateStep(3, different("other"))).toBeNull();
  });
});

describe("[SD-6] 재차증여 체인 탈락 · 증여자 사망 안분 — 다른 사람 회차는 후보가 아니다", () => {
  const matched = (donor: GiftDonorRelation) =>
    prior(donor, { giftTaxBase: 200_000_000, computedTax: 30_000_000, sameDonorAsCurrent: true });
  /** 금번(2023.2.2.) 10년 밖 · 직전(2022.5.2.) 10년 안 */
  const outside = (donor: GiftDonorRelation, over: Partial<PriorGift> = {}) =>
    prior(donor, { giftDate: "2012-06-01", giftTaxBase: 50_000_000, computedTax: 5_000_000, ...over });

  it.each([
    [true, true],
    [false, false],
  ])("체인 탈락 — 답 %s → %s", (answer, dropout) => {
    const r = aggregatePriorGiftsForGift([matched("sibling"), outside("sibling", { sameDonorAsCurrent: answer })], DATE, "sibling");
    expect(r.priorRoundHadDropout).toBe(dropout);
  });

  const deceased = (donor: GiftDonorRelation, over: Partial<PriorGift> = {}) =>
    prior(donor, { giftDate: "2020-01-02", donorDeceasedDate: "2022-12-01", giftTaxBase: 50_000_000, computedTax: 5_000_000, ...over });

  it.each([
    [undefined, true],
    [false, false],
  ])("사망 안분(조부모) — 답 %s → %s", (answer, apportioned) => {
    const r = aggregatePriorGiftsForGift([matched("grandparent"), deceased("grandparent", { sameDonorAsCurrent: answer })], DATE, "grandparent");
    expect(r.priorRoundHadDeceasedExclusion).toBe(apportioned);
  });

  it("형제 — 사망한 증여자는 이번 증여자가 아니므로 직전 회차 ⑦을 안분하지 않는다", () => {
    const r = aggregatePriorGiftsForGift([matched("sibling"), deceased("sibling")], DATE, "sibling");
    expect(r.priorRoundHadDeceasedExclusion).toBe(false);
    expect(r.deceasedExcludedPriorGifts).toHaveLength(1);
  });

  it("형제 — 사망한 증여자의 합산기간 밖 회차는 체인 탈락 후보가 아니다", () => {
    const r = aggregatePriorGiftsForGift([matched("sibling"), outside("sibling", { donorDeceasedDate: "2022-12-01" })], DATE, "sibling");
    expect(r.priorRoundHadDropout).toBe(false);
  });
});

describe("[SD-7] 연계 경로", () => {
  it("초과배당 이관 회차는 이번 증여자 본인의 것이다", () => {
    const rows = toExcessDividendPriorGifts({
      donorRelationship: "sibling",
      priorGifts: [{ giftDate: "2022-05-02", giftAmount: 100_000_000, computedTax: 9_000_000, giftTaxBase: 90_000_000 }],
    } as unknown as Parameters<typeof toExcessDividendPriorGifts>[0]);
    expect(rows[0].sameDonorAsCurrent).toBe(true);
  });

  const prefilled = (answer: boolean) => [
    prior("sibling", { giftDate: "2020-01-02", giftTaxBase: 90_000_000, computedTax: 9_000_000, sameDonorAsCurrent: true }),
    prior("sibling", { giftTaxBase: 90_000_000, computedTax: 9_000_000, baseTaxPrefilled: true, sameDonorAsCurrent: answer }),
  ];

  it("자동 채움 ⑤·⑦ 게이트 — 합산하지 않는 «다른 사람» 회차에는 신고서 값을 요구하지 않는다", () => {
    expect(firstPrefilledPriorRoundIssue({ priorGifts: prefilled(false), giftDate: DATE, isMinorDonee: false })).toBeNull();
    expect(firstPrefilledPriorRoundIssue({ priorGifts: prefilled(true), giftDate: DATE, isMinorDonee: false })).toContain("앞 회차");
  });
});

describe("[SD-8] 자동 채움 게이트 — «다른 사람» 앞 회차", () => {
  const filled = (giftDate: string, donor: GiftDonorRelation, sameDonorAsCurrent: boolean): PriorGift => ({
    giftDate,
    isHeir: false,
    giftAmount: 100_000_000,
    giftTaxPaid: 0,
    donor,
    sameDonorAsCurrent,
    // 자동 채움 추정과 같은 값 — 타인은 §53 공제가 없고, 형제는 1천만원
    giftTaxBase: donor === "other" ? 100_000_000 : 90_000_000,
    computedTax: donor === "other" ? 10_000_000 : 9_000_000,
    baseTaxPrefilled: true,
  });
  const issue = (donor: GiftDonorRelation, earlierSame: boolean) =>
    prefilledPriorRoundIssue([filled("2021-05-02", donor, earlierSame), filled("2022-05-02", donor, true)], 1, {
      isMinorNow: false,
    });

  it("타인 — 합산도 §53 한도 공유도 없으면 막지 않는다", () => {
    expect(issue("other", false)).toBeNull();
    expect(issue("other", true)).toContain("앞 회차(2021.5.2.)");
  });

  it("형제 — 다른 사람이어도 §53 한도를 함께 써서 막는다", () => {
    expect(issue("sibling", false)).toContain("앞 회차(2021.5.2.)");
  });
});
