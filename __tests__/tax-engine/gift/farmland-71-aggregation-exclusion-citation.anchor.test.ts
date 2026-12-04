/**
 * 조특법 §71 감면농지 §47② 합산 배제 — 항 번호를 금번 증여일 시행본으로 인용
 *
 * KoreanLaw 시행본 대조(2026-12-04):
 *   2006.12.30. 본조신설 ~ 2022.12.31. ⑥ (MST 93520·109448·197415·228245·237393)
 *   2023.1.1. ~ ⑦ (MST 247473 — 2022.12.31. 개정, 신고·납부 ③ 신설로 한 칸 밀림)
 *   현행 ⑥은 상속세 §13① 가산 제외 조항 → 2023년 이후 증여에 「§71⑥」은 다른 조항을 가리킨다.
 *
 * 합산 산식은 바꾸지 않는다(과세부분 ㉯ 합산) — 인용 문자열만 증여일로 고른다.
 */
import { describe, it, expect } from "vitest";
import { calcGiftTax } from "@/lib/tax-engine/gift-tax";
import { farmlandAggregationExclusionLawRef } from "@/lib/tax-engine/gift-prior-aggregation";
import type { GiftTaxInput } from "@/lib/tax-engine/types/inheritance-gift.types";

describe("§71 합산 배제 항 — 금번 증여일 시행본", () => {
  it.each([
    ["2007-01-01", "조특법 §71 ⑥"],
    ["2021-04-19", "조특법 §71 ⑥"],
    ["2022-12-31", "조특법 §71 ⑥"],
    ["2023-01-01", "조특법 §71 ⑦"],
    ["2026-12-04", "조특법 §71 ⑦"],
  ])("%s → %s", (giftDate, expected) => {
    expect(farmlandAggregationExclusionLawRef(giftDate)).toBe(expected);
  });
});

const base = (giftDate: string): GiftTaxInput => ({
  giftDate,
  donorRelation: "lineal_ascendant_adult",
  donor: "father",
  giftItems: [{ id: "c", category: "cash", name: "현금", marketValue: 300_000_000 }],
  priorGiftsWithin10Years: [
    {
      giftDate: "2020-06-01",
      donor: "father",
      isHeir: false,
      giftAmount: 813_066_000,
      giftTaxPaid: 0,
      computedTax: 0,
      giftTaxBase: 0,
      farmlandReductionApplied: true,
      farmlandTaxablePortion: 500_000_000,
    },
  ],
  isGenerationSkip: false,
  isMinorDonee: false,
  deductionInput: { donorRelation: "lineal_ascendant_adult" },
  creditInput: { isFiledOnTime: false },
});

function farmlandAggStep(giftDate: string) {
  const r = calcGiftTax(base(giftDate));
  const step = r.breakdown.find((s) => s.label.includes("농지 과세부분 ㉯"));
  return { r, step };
}

describe("산출근거 §47 합산 행", () => {
  it("2022.12.31. 증여 → ⑥, 합산가액 ㉯ 5억(산식 불변)", () => {
    const { r, step } = farmlandAggStep("2022-12-31");
    expect(step?.label).toContain("조특법 §71 ⑥ 농지 과세부분 ㉯");
    expect(step?.amount).toBe(500_000_000);
    expect(r.aggregatedGiftValue).toBe(800_000_000);
  });

  it("2023.1.1. 증여 → ⑦, 합산가액 동일", () => {
    const { r, step } = farmlandAggStep("2023-01-01");
    expect(step?.label).toContain("조특법 §71 ⑦ 농지 과세부분 ㉯");
    expect(r.aggregatedGiftValue).toBe(800_000_000);
  });
});
