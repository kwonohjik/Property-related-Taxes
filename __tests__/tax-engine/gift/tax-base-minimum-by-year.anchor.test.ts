/**
 * §55② 과세최저한 — 증여일 기준.
 *   · 2003.12.31.까지 증여분: 20만원 (2000.1.1.·2003.1.1. 시행본 §55②)
 *   · 2004.1.1.부터 증여분: 50만원 (법률 제7010호 — 부칙 §2 「이 법 시행후 … 증여하는 분부터 적용」)
 * 금번 증여일 2000.1.1. 전은 세액 계산 자체를 막으므로(연도별 공제 Q-3) 여기서 다루지 않는다.
 */
import { describe, expect, it } from "vitest";

import { calcGiftTax } from "@/lib/tax-engine/gift-tax";
import { giftTaxBaseMinimum } from "@/lib/tax-engine/gift-tax-helpers";
import { autoComputePriorGiftTax } from "@/lib/calc/prior-gift-auto-tax";
import type { GiftTaxInput } from "@/lib/tax-engine/types/inheritance-gift.types";
import type { EstateItem } from "@/lib/tax-engine/types/inheritance-gift.types";

/** 부 → 성년 자녀 현금 1건 · 공제 3천만(2014 전 직계존속) */
const input = (giftDate: string, amount: number, extra: EstateItem[] = []): GiftTaxInput => ({
  giftDate,
  donorRelation: "lineal_ascendant_adult",
  donor: "father",
  giftItems: [{ id: "c", category: "cash", name: "현금", marketValue: amount }, ...extra],
  priorGiftsWithin10Years: [],
  isGenerationSkip: false,
  isMinorDonee: false,
  deductionInput: { donorRelation: "lineal_ascendant_adult" },
  creditInput: { isFiledOnTime: true },
});

describe("[TBM] §55② 과세최저한 — 증여일별", () => {
  it("기준일: 2003-12-31 → 20만원 · 2004-01-01 → 50만원", () => {
    expect(giftTaxBaseMinimum("2000-01-01")).toBe(200_000);
    expect(giftTaxBaseMinimum("2003-12-31")).toBe(200_000);
    expect(giftTaxBaseMinimum("2004-01-01")).toBe(500_000);
  });

  it("TBM-1 2003-12-31 과세표준 30만원 → 과세(산출세액 30,000)", () => {
    const r = calcGiftTax(input("2003-12-31", 30_300_000));
    expect(r.totalDeduction).toBe(30_000_000);
    expect(r.taxBase).toBe(300_000);
    expect(r.computedTax).toBe(30_000);
    expect(r.finalTax).toBeGreaterThan(0);
  });

  it("TBM-2 2004-01-01 같은 금액 → 과세표준 0 · 안내 「50만원 미만」", () => {
    const r = calcGiftTax(input("2004-01-01", 30_300_000));
    expect(r.taxBase).toBe(0);
    expect(r.finalTax).toBe(0);
    expect(r.breakdown.find((b) => b.label === "증여세 과세표준 ⑤")?.note).toBe("50만원 미만(300,000) — 과세 없음");
  });

  it("TBM-3 2003-06-01 과세표준 정확히 20만원 → 과세(「미만」만 제외)", () => {
    const r = calcGiftTax(input("2003-06-01", 30_200_000));
    expect(r.taxBase).toBe(200_000);
    expect(r.computedTax).toBe(20_000);
  });

  it("TBM-4 2000-01-01 과세표준 199,999 → 0 · 안내 「20만원 미만」", () => {
    const r = calcGiftTax(input("2000-01-01", 30_199_999));
    expect(r.taxBase).toBe(0);
    expect(r.breakdown.find((b) => b.label === "증여세 과세표준 ⑤")?.note).toBe("20만원 미만(199,999) — 과세 없음");
  });

  // 합산배제 스트림의 과세최저한만 고정한다 — 2003년 증여에 어느 호가 있었는지(호 연혁)는 이 테스트 범위 밖.
  it("TBM-5 합산배제 스트림(공제 0원 호) 30만원: 2003-12-31 과세 · 2004-01-01 0", () => {
    const deemed: EstateItem = {
      id: "d",
      category: "cash",
      name: "증여의제이익",
      marketValue: 300_000,
      isAggregationExcludedGift: true,
      aggregationExcludedClass: "deemed_profit",
    };
    const before = calcGiftTax(input("2003-12-31", 0, [deemed]));
    const after = calcGiftTax(input("2004-01-01", 0, [deemed]));
    expect(before.aggregationExcludedDetail?.taxBase).toBe(300_000);
    expect(after.aggregationExcludedDetail?.taxBase).toBe(0);
  });

  it("TBM-6 사전증여 회차 자동 세액 추정도 같은 기준(엔진 헬퍼 단일 소스)", () => {
    expect(autoComputePriorGiftTax(30_300_000, "lineal_descendant", "2003-12-31")).toBe(30_000);
    expect(autoComputePriorGiftTax(30_300_000, "lineal_descendant", "2004-01-01")).toBe(0);
  });
});
