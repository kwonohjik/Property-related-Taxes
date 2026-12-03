/**
 * §47② 합산기간 — 1999.1.1. 전 증여분은 종전 5년 (상증법 법률 제5582호 부칙 ④: §47②·§53① 합산기간).
 * 설계: docs/02-design/features/gift-nominee-trust-prior-aggregation.engine.design.md (NA)
 */
import { describe, expect, it } from "vitest";

import { aggregatePriorGiftsForGift } from "@/lib/tax-engine/gift-prior-aggregation";
import { belowThresholdPriorNeedsUsedDeduction } from "@/lib/calc/gift-required-inputs";
import { deceasedDonorPriorNeedsUsedDeduction } from "@/lib/calc/gift-required-inputs";
import { otherGroupSamePoolPriorNeedsUsedDeduction } from "@/lib/calc/gift-required-inputs";
import { GIFT } from "@/lib/tax-engine/legal-codes";
import type { PriorGift } from "@/lib/tax-engine/types/inheritance-gift.types";

const prior = (giftDate: string, over: Partial<PriorGift> = {}): PriorGift => ({
  giftDate,
  isHeir: false,
  giftAmount: 100_000_000,
  giftTaxPaid: 0,
  donor: "father",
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
