/**
 * 연도별 증여재산공제(§53) — 금번 증여일(상속은 각 사전증여일)의 한도·호 구성.
 * 계획: docs/00-pm/gift-deduction-by-year.plan.md §1·§2
 */
import { describe, expect, it } from "vitest";

import { buildBurdenedGiftGiftTax } from "@/lib/tax-engine/burdened-gift-gift-tax";
import { computePriorGiftDeductionForLimit } from "@/lib/tax-engine/deductions/inheritance-deduction-limit";
import { GIFT_DEDUCTION_LIMIT } from "@/lib/tax-engine/deductions/gift-deductions";
import { resolveGiftDeductionRule } from "@/lib/tax-engine/deductions/gift-deductions";
import { sequentialRelationDeductions } from "@/lib/tax-engine/deductions/gift-deductions";
import { derivePriorGiftTaxBase } from "@/lib/tax-engine/inheritance-prior-gift-taxbase";
import { GIFT } from "@/lib/tax-engine/legal-codes";
import { parseISO } from "@/lib/tax-engine/utc-date";
import { suggestPriorGiftDeductionTotal } from "@/lib/calc/inheritance-deduction-suggest";
import { autoComputeGiftTaxBase } from "@/lib/calc/prior-gift-auto-tax";
import { autoComputePriorGiftTax } from "@/lib/calc/prior-gift-auto-tax";
import { computePriorGiftBaseTaxPrefill } from "@/lib/calc/prior-gift-auto-tax";
import { isReplaceablePriorGiftTax } from "@/lib/calc/prior-gift-auto-tax";
import type { Heir } from "@/lib/tax-engine/types/inheritance-gift.types";
import type { PriorGift } from "@/lib/tax-engine/types/inheritance-gift.types";
import { calcGiftTax } from "@/lib/tax-engine/gift-tax";
import { calcSimultaneousGifts } from "@/lib/tax-engine/gift-simultaneous";
import type { DonorRelation } from "@/lib/tax-engine/types/inheritance-gift.types";
import type { GiftDonorRelation } from "@/lib/tax-engine/types/inheritance-gift.types";
import type { GiftTaxInput } from "@/lib/tax-engine/types/inheritance-gift.types";

/** 현금 1건 · 신고기한 내 */
const input = (giftDate: string, donor: GiftDonorRelation, rel: DonorRelation, amount: number): GiftTaxInput => ({
  giftDate,
  donorRelation: rel,
  donor,
  giftItems: [{ id: "c", category: "cash", name: "현금", marketValue: amount }],
  priorGiftsWithin10Years: [],
  isGenerationSkip: false,
  isMinorDonee: rel === "lineal_ascendant_minor",
  deductionInput: { donorRelation: rel },
  creditInput: { isFiledOnTime: true },
});

describe("[GDY] 연도별 증여재산공제 — 첫 anchor", () => {
  it("S1 — 2012 부 → 성년 자녀 1억: 공제 3천만 · 결정 6,300,000", () => {
    const r = calcGiftTax(input("2012-06-01", "father", "lineal_ascendant_adult", 100_000_000));
    expect(r.totalDeduction).toBe(30_000_000);
    expect(r.finalTax).toBe(6_300_000);
  });

  it("S8 — 2007.12.31. 배우자 10억: 공제 3억 · 결정 135,000,000", () => {
    const r = calcGiftTax(input("2007-12-31", "spouse", "spouse", 1_000_000_000));
    expect(r.totalDeduction).toBe(300_000_000);
    expect(r.finalTax).toBe(135_000_000);
  });

  it("M1 — 2012 부 1억 · 직계비속 1억 동시증여: 같은 호 3천만을 나눠 각 1,500만 · 각 7,650,000", () => {
    const results = calcSimultaneousGifts([
      input("2012-06-01", "father", "lineal_ascendant_adult", 100_000_000),
      input("2012-06-01", "lineal_descendant", "lineal_descendant", 100_000_000),
    ]);
    expect(results.map((r) => r.totalDeduction)).toEqual([15_000_000, 15_000_000]);
    expect(results.map((r) => r.finalTax)).toEqual([7_650_000, 7_650_000]);
  });

  it("I4 — 상속 §24: 2005 배우자 사전증여 10억의 공제는 3억", () => {
    const deduction = computePriorGiftDeductionForLimit(
      [{ giftDate: "2005-06-01", isHeir: true, giftAmount: 1_000_000_000, giftTaxPaid: 0, doneeRelation: "spouse" }],
      "2010-06-01",
    );
    expect(deduction).toBe(300_000_000);
  });

  it("I4 — 도출 과세표준 7억(= 10억 − 3억)", () => {
    const [row] = derivePriorGiftTaxBase(
      [{ giftDate: "2005-06-01", isHeir: true, giftAmount: 1_000_000_000, giftTaxPaid: 0, doneeRelation: "spouse" }],
      [],
    );
    expect(row.giftTaxBase).toBe(700_000_000);
  });
});

const WON_100M = 100_000_000;

describe("[GDY] 시기별 한도 · 경계 전후일 (신고기한 내 · §69 공제율은 연도표)", () => {
  it.each<[string, string, GiftDonorRelation, DonorRelation, number, number, number]>([
    ["S2 2012 부 → 미성년", "2012-06-01", "father", "lineal_ascendant_minor", WON_100M, 15_000_000, 7_650_000],
    ["S3 2013.12.31. 직계비속 증여", "2013-12-31", "lineal_descendant", "lineal_descendant", WON_100M, 30_000_000, 6_300_000],
    ["S4 2014.1.1. 부 → 성년", "2014-01-01", "father", "lineal_ascendant_adult", WON_100M, 50_000_000, 4_500_000],
    ["S5 2015.12.31. 직계비속 증여", "2015-12-31", "lineal_descendant", "lineal_descendant", WON_100M, 30_000_000, 6_300_000],
    ["2016.1.1. 직계비속 증여", "2016-01-01", "lineal_descendant", "lineal_descendant", WON_100M, 50_000_000, 4_500_000],
    ["S6 2015 기타친족", "2015-06-01", "other_relative", "other_relative", WON_100M, 5_000_000, 8_550_000],
    ["2016.1.1. 기타친족", "2016-01-01", "other_relative", "other_relative", WON_100M, 10_000_000, 8_100_000],
    ["S7 2002.12.31. 배우자 10억", "2002-12-31", "spouse", "spouse", 10 * WON_100M, 500_000_000, 81_000_000],
    ["S8 2003.1.1. 배우자 10억", "2003-01-01", "spouse", "spouse", 10 * WON_100M, 300_000_000, 135_000_000],
    ["2008.1.1. 배우자 10억", "2008-01-01", "spouse", "spouse", 10 * WON_100M, 600_000_000, 63_000_000],
  ])("%s", (_label, date, donor, rel, amount, deduction, finalTax) => {
    const r = calcGiftTax(input(date, donor, rel, amount));
    expect(r.totalDeduction).toBe(deduction);
    expect(r.finalTax).toBe(finalTax);
  });

  it("1997~1998 규칙 — 배우자 5억 · 직계존비속 3천(미성년 1,500) · 기타 500", () => {
    const r = resolveGiftDeductionRule("1998-12-31");
    expect(r.limits).toMatchObject({
      spouse: 500_000_000,
      lineal_ascendant_adult: 30_000_000,
      lineal_ascendant_minor: 15_000_000,
      lineal_descendant: 30_000_000,
      other_relative: 5_000_000,
      none: 0,
    });
    expect(r.linealMerged).toBe(true);
  });

  it("§45의5 패널이 직접 읽는 현행 한도표는 그 계산기가 받는 가장 이른 날(2020.2.11.)의 규칙과 같다", () => {
    expect(resolveGiftDeductionRule("2020-02-11").limits).toEqual(GIFT_DEDUCTION_LIMIT);
  });

  it("증여일이 없으면 현행 한도로 되메우지 않고 던진다", () => {
    expect(() => resolveGiftDeductionRule("")).toThrow("증여일");
  });
});

describe("[GDY] §53의2 시행일 · 부칙 §10 · Q-1", () => {
  const married = (date: string): GiftTaxInput => ({
    ...input(date, "father", "lineal_ascendant_adult", 300_000_000),
    deductionInput: { donorRelation: "lineal_ascendant_adult", marriageExemption: WON_100M },
  });

  it("S10 — 2023.6. 부 → 성년 3억 + 혼인공제 입력 1억: 공제 5천만 · 결정 38,800,000 + 안내", () => {
    const r = calcGiftTax(married("2023-06-01"));
    expect(r.totalDeduction).toBe(50_000_000);
    expect(r.finalTax).toBe(38_800_000);
    expect(r.deductionDetail?.marriageBirthDeduction).toBe(0);
    expect(r.warnings.some((w) => w.includes(GIFT.MARRIAGE_BIRTH_ERA_ADDENDA))).toBe(true);
    expect(r.appliedLaws).not.toContain(GIFT.MARRIAGE_DEDUCTION);
  });

  it("2023.12.31. 은 0 · 2024.1.1. 은 1억", () => {
    expect(calcGiftTax(married("2023-12-31")).totalDeduction).toBe(50_000_000);
    const r = calcGiftTax(married("2024-01-01"));
    expect(r.totalDeduction).toBe(150_000_000);
    expect(r.appliedLaws).toContain(GIFT.MARRIAGE_DEDUCTION);
  });

  /** 2002 배우자 5억(전액 공제) — 같은 동일인 그룹이면 합산 */
  const prior2002: PriorGift = {
    giftDate: "2002-06-01",
    isHeir: false,
    giftAmount: 500_000_000,
    giftTaxPaid: 0,
    donor: "spouse",
    giftTaxBase: 0,
    computedTax: 0,
  };

  it("T1 — 2005 배우자 5억 + 2002 배우자 5억 합산: 공제 5억(3억 + 부칙 §10 2억) · 결정 81,000,000", () => {
    const r = calcGiftTax({
      ...input("2005-06-01", "spouse", "spouse", 500_000_000),
      priorGiftsWithin10Years: [prior2002],
      deductionInput: { donorRelation: "spouse", spouseDeductedBefore2003: 500_000_000 },
    });
    expect(r.totalDeduction).toBe(500_000_000);
    expect(r.finalTax).toBe(81_000_000);
    expect(r.appliedLaws).toContain(GIFT.SPOUSE_DEDUCTION_TRANSITION_ADDENDA);
  });

  it("Q-2 — 합산되지 않는 2002 배우자 공제 5억 뒤 2005 배우자 5억: 금번 공제 0 · 결정 81,000,000", () => {
    const r = calcGiftTax({
      ...input("2005-06-01", "spouse", "spouse", 500_000_000),
      deductionInput: { donorRelation: "spouse", priorUsedDeduction: 500_000_000, spouseDeductedBefore2003: 500_000_000 },
    });
    expect(r.totalDeduction).toBe(0);
    expect(r.finalTax).toBe(81_000_000);
  });

  it.each([
    [0, 300_000_000],
    [200_000_000, 300_000_000],
    [400_000_000, 400_000_000],
    [900_000_000, 500_000_000], // 종전 한도 5억을 넘는 값은 5억까지
  ])("부칙 §10 한도 = max(3억, 2002 이전 공제 %i)", (before, expected) => {
    const r = calcGiftTax({
      ...input("2005-06-01", "spouse", "spouse", 1_000_000_000),
      deductionInput: { donorRelation: "spouse", spouseDeductedBefore2003: before },
    });
    expect(r.totalDeduction).toBe(expected);
  });

  it("부칙 §10은 2008 이후 한도에 닿지 않는다", () => {
    const r = calcGiftTax({
      ...input("2008-01-01", "spouse", "spouse", 1_000_000_000),
      deductionInput: { donorRelation: "spouse", spouseDeductedBefore2003: 500_000_000 },
    });
    expect(r.totalDeduction).toBe(600_000_000);
  });

  it("Q-1 — 2015 부 증여의 한도에서 2012 직계비속 증여 공제는 빼지 않는다: 결정 4,500,000", () => {
    const r = calcGiftTax({
      ...input("2015-06-01", "father", "lineal_ascendant_adult", WON_100M),
      priorGiftsWithin10Years: [
        { giftDate: "2012-06-01", isHeir: false, giftAmount: WON_100M, giftTaxPaid: 0, donor: "lineal_descendant" },
      ],
    });
    expect(r.finalTax).toBe(4_500_000);
    const rows = (second: string) =>
      sequentialRelationDeductions([
        { giftDate: "2012-06-01", donorRelation: "lineal_descendant", giftAmount: WON_100M },
        { giftDate: second, donorRelation: "lineal_ascendant_adult", giftAmount: WON_100M },
      ]);
    expect(rows("2013-12-31")).toEqual([30_000_000, 0]); // 같은 호
    expect(rows("2014-01-01")).toEqual([30_000_000, 50_000_000]); // 호 분리
  });

  it("2014.1.1. 동시증여는 부·직계비속이 다른 호 — 안분 없이 각 호의 한도(5천만 · 3천만)", () => {
    const results = calcSimultaneousGifts([
      input("2014-01-01", "father", "lineal_ascendant_adult", WON_100M),
      input("2014-01-01", "lineal_descendant", "lineal_descendant", WON_100M),
    ]);
    expect(results.map((r) => r.totalDeduction)).toEqual([50_000_000, 30_000_000]);
  });
});

describe("[GDY] 부담부증여의 증여세 요약", () => {
  const burdened = (date: string, donorRelation?: DonorRelation) =>
    buildBurdenedGiftGiftTax({
      info: { donorRelation } as Parameters<typeof buildBurdenedGiftGiftTax>[0]["info"],
      giftDate: parseISO(date),
      giftValuationMax: 300_000_000,
      assumedDebtAmount: WON_100M,
      gratuitousPortion: 200_000_000,
    })!;

  it("B1 — 2012 평가 3억 · 채무 1억 · 부 → 성년: 공제 3천만 · 결정 21,600,000", () => {
    const r = burdened("2012-06-01", "lineal_ascendant_adult");
    expect(r.deduction).toBe(30_000_000);
    expect(r.finalTax).toBe(21_600_000);
  });

  it("B2 — 2015 관계 미입력(기본값 = 증여자가 직계존속): 공제 5천만 · 결정 18,000,000. 직계비속을 고르면 3천만", () => {
    const byDefault = burdened("2015-06-01");
    expect(byDefault.donorRelation).toBe("lineal_ascendant_adult");
    expect(byDefault.deduction).toBe(50_000_000);
    expect(byDefault.finalTax).toBe(18_000_000);
    expect(burdened("2015-06-01", "lineal_descendant").finalTax).toBe(21_600_000);
  });
});

describe("[GDY] 상속세 사전증여", () => {
  /** 피상속인 관점 — 자녀 상속인은 lineal_descendant */
  const child = (giftDate: string, giftAmount: number, over: Partial<PriorGift> = {}): PriorGift => ({
    giftDate,
    isHeir: true,
    giftAmount,
    giftTaxPaid: 0,
    doneeId: "ch1",
    doneeRelation: "lineal_descendant",
    ...over,
  });
  const heirs: Heir[] = [{ id: "ch1", relation: "child", name: "자녀", birthDate: "1980-01-01" }];

  it("I3 — 2023 자녀 사전증여 3억 + 혼인 1억 입력: §24 공제 5천만 · 도출 과세표준 2.5억", () => {
    const gifts = [child("2023-06-01", 300_000_000, { marriageBirthDeduction: WON_100M })];
    expect(computePriorGiftDeductionForLimit(gifts, "2025-06-01")).toBe(50_000_000);
    expect(derivePriorGiftTaxBase(gifts, heirs)[0].giftTaxBase).toBe(250_000_000);
  });

  it("자녀 2012·2015 두 건 — 날짜순 순차 공제(3천만 → 5천만 한도에서 3천만 차감), 입력 순서 무관", () => {
    const gifts = [child("2015-06-01", 50_000_000), child("2012-06-01", 30_000_000)];
    expect(derivePriorGiftTaxBase(gifts, heirs).map((g) => g.giftTaxBase)).toEqual([30_000_000, 0]);
    expect(computePriorGiftDeductionForLimit(gifts, "2020-06-01")).toBe(50_000_000);
    expect(suggestPriorGiftDeductionTotal(gifts).value).toBe(50_000_000);
  });

  it.each([
    ["1999.1.1. 전 증여분은 5년 — 1998 공제는 2005 한도에서 빠지지 않는다", "1998-06-01", [30_000_000, 30_000_000]],
    ["1999.1.1. 이후 증여분은 10년", "1999-06-01", [30_000_000, 0]],
  ])("%s", (_label, first, expected) => {
    expect(
      sequentialRelationDeductions([
        { giftDate: first, donorRelation: "lineal_ascendant_adult", giftAmount: WON_100M },
        { giftDate: "2005-06-01", donorRelation: "lineal_ascendant_adult", giftAmount: WON_100M },
      ]),
    ).toEqual(expected);
  });

  it("I5 — ⑤·⑦ 추정: 2012 부 1억 → 과표 7천만 · 세액 700만", () => {
    expect(autoComputeGiftTaxBase(WON_100M, "lineal_descendant", "2012-06-01")).toBe(70_000_000);
    expect(autoComputePriorGiftTax(WON_100M, "lineal_descendant", "2012-06-01")).toBe(7_000_000);
    expect(computePriorGiftBaseTaxPrefill("father", WON_100M, "2012-06-01")).toEqual({
      giftTaxBase: 70_000_000,
      computedTax: 7_000_000,
    });
  });

  it("추정 — 증여자 관계는 한 번만 뒤집는다: 자녀에게서 받은 2015 증여는 3천만, 부모(상속인)가 받은 것도 3천만", () => {
    expect(computePriorGiftBaseTaxPrefill("lineal_descendant", WON_100M, "2015-06-01")?.giftTaxBase).toBe(70_000_000);
    expect(autoComputeGiftTaxBase(WON_100M, "lineal_ascendant_adult", "2015-06-01")).toBe(70_000_000);
  });

  it("추정 — 관계가 있는데 증여일이 비면 추정하지 않는다. 옮겨 적은 세액은 날짜를 고쳐도 덮지 않는다", () => {
    expect(autoComputePriorGiftTax(WON_100M, "lineal_descendant", "")).toBe(0);
    expect(computePriorGiftBaseTaxPrefill("father", WON_100M, "")).toBeNull();
    expect(isReplaceablePriorGiftTax(7_000_000, WON_100M, "lineal_descendant")).toBe(true);
    expect(isReplaceablePriorGiftTax(6_300_000, WON_100M, "lineal_descendant")).toBe(false);
  });

  it("A-5 제안 — 증여일이 빈 건은 합계에서 빼고 알린다", () => {
    const r = suggestPriorGiftDeductionTotal([child("", WON_100M), child("2012-06-01", WON_100M)]);
    expect(r.value).toBe(30_000_000);
    expect(r.notes?.some((n) => n.includes("증여일 미입력 1건"))).toBe(true);
  });
});
