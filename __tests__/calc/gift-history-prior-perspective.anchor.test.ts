/**
 * 증여세 이력 → 상속 사전증여: 관계를 피상속인 관점으로 뒤집는다 · 비상장 이력의 추가 건 평가기준일.
 */
import { describe, expect, it } from "vitest";

import { candidateToPriorGift } from "@/lib/calc/prior-gift-lookup";
import type { PriorGiftCandidate } from "@/lib/calc/prior-gift-lookup";
import { filingCreditPercent } from "@/lib/tax-engine/credits/filing-credit";
import { derivePriorGiftTaxBase } from "@/lib/tax-engine/inheritance-prior-gift-taxbase";
import type { DonorRelation } from "@/lib/tax-engine/types/inheritance-gift.types";

const candidate = (donorRelation: DonorRelation, giftDate = "2015-06-01"): PriorGiftCandidate => ({
  calculationId: "h1",
  giftDate,
  donor: "father",
  donorRelation,
  grossGiftValue: 300_000_000,
  aggregationValue: 300_000_000, // 채무·비과세 없는 이력 — 순액 = 총액
  taxBase: 250_000_000,
  computedTax: 40_000_000,
  roundComputedTax: 40_000_000,
  finalTax: 36_000_000,
  additionalGenerationSkipSurcharge: 0,
  wasGenerationSkip: false,
  hasInnerPriorGifts: false,
  createdAt: "2015-06-01T00:00:00Z",
  clientId: null,
  title: "증여세",
});

/** 과세표준을 비워 「자동」 도출을 시킨다 */
const derived = (donorRelation: DonorRelation, giftDate?: string) => {
  const row = candidateToPriorGift(candidate(donorRelation, giftDate), { forInheritance: true });
  return derivePriorGiftTaxBase([{ ...row, giftTaxBase: undefined }], [])[0];
};

describe("[GHP] 이력 불러오기 — 상속 사전증여 관점", () => {
  it("부 → 성년 자녀 이력(2015): doneeRelation 직계비속 · 도출 과표 2.5억(공제 5천만)", () => {
    const r = derived("lineal_ascendant_adult");
    expect(r.doneeRelation).toBe("lineal_descendant");
    expect(r.giftTaxBase).toBe(250_000_000);
  });

  it("부 → 미성년 자녀 이력(2020): 미성년 표시를 남겨 과표 2.8억(공제 2천만)", () => {
    const r = derived("lineal_ascendant_minor", "2020-06-01");
    expect(r.doneeWasMinorAtGift).toBe(true);
    expect(r.giftTaxBase).toBe(280_000_000);
  });

  it("자녀 → 부모 이력(2015): doneeRelation 직계존속 · 공제 3천만", () => {
    const r = derived("lineal_descendant");
    expect(r.doneeRelation).toBe("lineal_ascendant_adult");
    expect(r.giftTaxBase).toBe(270_000_000);
  });

  it("증여세 마법사(옵션 없음)는 관계를 그대로 둔다", () => {
    expect(candidateToPriorGift(candidate("lineal_ascendant_adult")).doneeRelation).toBe("lineal_ascendant_adult");
  });
});

describe("[GHP] §69 공제율 표시", () => {
  it.each([
    ["2012-06-01", "10"],
    ["2017-06-01", "7"],
    ["2018-06-01", "5"],
    ["2025-06-01", "3"],
    ["", "3"],
  ])("%s → %s%%", (date, percent) => {
    expect(filingCreditPercent(date)).toBe(percent);
  });
});
