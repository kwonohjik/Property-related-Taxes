/**
 * 합산배제증여재산 카드 — 문구는 §55① 호(자산 분류)를 따른다.
 * 종전: 분류와 무관하게 「§41의3·§41의5 · §55①3호 증여이익 − 3천만원」 → §45의2·§45의3 건에 거짓.
 */
import { cleanup, render, screen } from "@testing-library/react";
import { afterEach, describe, expect, it } from "vitest";

import { AggregationExcludedCard } from "@/components/calc/results/GiftTaxResultViewHelpers";
import { calcGiftTax } from "@/lib/tax-engine/gift-tax";
import type { EstateItem } from "@/lib/tax-engine/types/inheritance-gift.types";

afterEach(cleanup);

type Cls = NonNullable<EstateItem["aggregationExcludedClass"]>;

function detailFor(...classes: Cls[]) {
  const r = calcGiftTax({
    giftDate: "2025-03-15",
    donorRelation: "other_relative",
    donor: "other",
    giftItems: classes.map((cls, i) => ({
      id: `i${i}`,
      category: "other" as const,
      name: cls,
      marketValue: 200_000_000,
      isAggregationExcludedGift: true,
      aggregationExcludedClass: cls,
    })),
    priorGiftsWithin10Years: [],
    isGenerationSkip: false,
    isMinorDonee: false,
    deductionInput: { donorRelation: "other_relative" },
    creditInput: { isFiledOnTime: false },
  });
  return r.aggregationExcludedDetail!;
}

function text(detail: Parameters<typeof AggregationExcludedCard>[0]["detail"]) {
  render(<AggregationExcludedCard detail={detail} />);
  // 헤더(제목·설명)만 — 아래 내역 표는 엔진 breakdown이다.
  return screen.getByTestId("aggregation-excluded-heading").textContent ?? "";
}

describe("AggregationExcludedCard — §55① 호별 문구", () => {
  it("[AEC-1] 명의신탁 — 1호, 3천만원 공제 문구 없음", () => {
    const t = text(detailFor("nominee_trust"));
    expect(t).toContain("§45의2 명의신탁");
    expect(t).toContain("§55①1호 과세표준 = 명의신탁재산의 금액(3천만원 공제 없음)");
    expect(t).not.toContain("§41의3");
    expect(t).not.toContain("− 3천만원");
  });

  it("[AEC-2] 증여의제이익(§45의3·§45의4) — 2호, 공제 없음", () => {
    const t = text(detailFor("deemed_profit"));
    expect(t).toContain("§45의3·§45의4");
    expect(t).toContain("§55①2호 과세표준 = 증여의제이익(3천만원 공제 없음)");
    expect(t).not.toContain("− 3천만원");
  });

  it("[AEC-3] 긍정 짝: 그 밖의 합산배제 — 3호, 3천만원 공제", () => {
    const t = text(detailFor("general"));
    expect(t).toContain("§55①3호 과세표준 = 증여재산가액 − 3천만원");
  });

  it("[AEC-4] 혼합 — 있는 호만 모두 적는다", () => {
    const t = text(detailFor("nominee_trust", "general"));
    expect(t).toContain("§55①3호");
    expect(t).toContain("§55①1호");
    expect(t).not.toContain("§55①2호");
  });

  it("[AEC-5] 분류 echo가 없는 저장 이력 — 특정 호를 단정하지 않는다", () => {
    const { classes: _drop, ...saved } = detailFor("nominee_trust");
    const t = text(saved);
    expect(t).toContain("§55① 호별 과세표준");
    expect(t).not.toContain("3천만원");
    expect(t).not.toContain("§41의3");
  });
});
