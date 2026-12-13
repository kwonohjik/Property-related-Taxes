/**
 * 영리법인 사전증여 ⑩a 자동계산 — 같은 영리법인의 앞 증여를 §47② 합산 (사용자 결정 2026-12-13).
 *
 * 근거: 재산상속46014-2182(1999.12.31.) — 같은 영리법인에 두 번 증여하면 공제할 증여세액 =
 *   1차 산출세액 + (1·2차 합산 산출세액 − 1차 산출세액 상당액). 영리법인은 §53 공제가 없다(별건 R).
 * 종전(2026-12-13 실측): 건별 독립 — 3억 50,000,000 + 4억 70,000,000 = 120,000,000. 합산이면 150,000,000
 * (7억 한 번 증여한 산출세액과 같다).
 */
import { describe, it, expect } from "vitest";
import {
  autoComputePriorGiftTax,
  autoComputePriorGiftTaxInList,
  applyCorporateGiftTaxFallback,
  refreshAggregatedPriorGiftTaxes,
} from "@/lib/calc/prior-gift-auto-tax";
import { calcInheritanceTax } from "@/lib/tax-engine/inheritance-tax";
import type { Heir, PriorGift } from "@/lib/tax-engine/types/inheritance-gift.types";

function corp(date: string, amount: number, donee = "msa", extra: Partial<PriorGift> = {}): PriorGift {
  return { giftDate: date, giftAmount: amount, giftTaxPaid: 0, isHeir: false, beneficiaryType: "corporate", doneeId: donee, ...extra };
}

describe("영리법인 ⑩a — 같은 법인 §47② 합산 증분", () => {
  const g1 = corp("2022-03-10", 300_000_000);
  const g2 = corp("2024-06-10", 400_000_000);

  it("A-1 첫 회차는 단건값 50,000,000", () => {
    expect(autoComputePriorGiftTaxInList([g1, g2], 0)).toBe(50_000_000);
  });

  it("A-2 둘째 회차 = 합산 7억 산출세액 150,000,000 − 앞 회차 50,000,000 = 100,000,000 (종전 단건 70,000,000)", () => {
    expect(autoComputePriorGiftTax(700_000_000, undefined, "2024-06-10")).toBe(150_000_000);
    expect(autoComputePriorGiftTaxInList([g1, g2], 1)).toBe(100_000_000);
  });

  it("A-3 두 회차 합 = 7억 한 번 증여한 산출세액 150,000,000", () => {
    const sum = autoComputePriorGiftTaxInList([g1, g2], 0) + autoComputePriorGiftTaxInList([g1, g2], 1);
    expect(sum).toBe(150_000_000);
  });

  it("A-4 앞 회차 ⑩a를 직접 고쳤으면 그 값을 뺀다 (입력값 존중)", () => {
    const edited = { ...g1, corporateGiftComputedTax: 40_000_000 };
    expect(autoComputePriorGiftTaxInList([edited, g2], 1)).toBe(110_000_000);
  });

  it("A-5 3회차: 합산 가액 전체 세액 − 앞 두 회차 합", () => {
    const g3 = corp("2025-01-10", 200_000_000);
    // 9억 → 9억×30% − 6천만 = 210,000,000. 앞 두 회차 = 50,000,000 + 100,000,000
    expect(autoComputePriorGiftTaxInList([g1, g2, g3], 2)).toBe(210_000_000 - 150_000_000);
  });

  it("A-6 입력 순서와 무관하게 증여일 순서로 앞뒤를 정한다", () => {
    expect(autoComputePriorGiftTaxInList([g2, g1], 0)).toBe(100_000_000);
    expect(autoComputePriorGiftTaxInList([g2, g1], 1)).toBe(50_000_000);
  });

  it("A-7 다른 영리법인 · 수증자 미지정 행은 합산하지 않는다 (단건값)", () => {
    expect(autoComputePriorGiftTaxInList([g1, corp("2024-06-10", 400_000_000, "nsa")], 1)).toBe(70_000_000);
    expect(autoComputePriorGiftTaxInList([g1, corp("2024-06-10", 400_000_000, "")], 1)).toBe(70_000_000);
  });

  it("A-8 합산기간(10년) 밖 앞 증여는 합산하지 않는다", () => {
    expect(autoComputePriorGiftTaxInList([corp("2010-01-10", 300_000_000), g2], 1)).toBe(70_000_000);
  });

  it("A-9 합산 대상 앞 증여가 있어도 자연인 행은 그대로 (영리법인 행만 이 식)", () => {
    const natural: PriorGift = { giftDate: "2024-06-10", giftAmount: 400_000_000, giftTaxPaid: 0, isHeir: true, doneeId: "c1", beneficiaryType: "natural" as PriorGift["beneficiaryType"], doneeRelation: "child" as PriorGift["doneeRelation"] };
    expect(autoComputePriorGiftTaxInList([g1, natural], 1)).toBe(autoComputePriorGiftTax(400_000_000, "child" as PriorGift["doneeRelation"], "2024-06-10"));
  });
});

describe("④ 진입 fallback·목록 갱신", () => {
  const g1 = corp("2022-03-10", 300_000_000);
  const g2 = corp("2024-06-10", 400_000_000);

  it("B-1 빈 ⑩a는 합산 증분으로 채운다", () => {
    const out = applyCorporateGiftTaxFallback([g1, g2]);
    expect(out[0].corporateGiftComputedTax).toBe(50_000_000);
    expect(out[1].corporateGiftComputedTax).toBe(100_000_000);
  });

  it("B-2 이미 값이 있으면 덮지 않는다", () => {
    const out = applyCorporateGiftTaxFallback([g1, { ...g2, corporateGiftComputedTax: 70_000_000 }]);
    expect(out[1].corporateGiftComputedTax).toBe(70_000_000);
  });

  it("B-3 앞 회차 가액을 고치면 auto 표지 뒤 회차 ⑩a가 따라 바뀐다", () => {
    const row1 = { ...g1, corporateGiftComputedTax: 50_000_000, priorGiftTaxSource: "auto" as const };
    const row2 = { ...g2, corporateGiftComputedTax: 100_000_000, priorGiftTaxSource: "auto" as const };
    const edited1 = { ...row1, giftAmount: 100_000_000, corporateGiftComputedTax: 10_000_000 };
    const out = refreshAggregatedPriorGiftTaxes([row1, row2], [edited1, row2]);
    // 합산 5억 = 90,000,000(5억×20%−1천만) − 앞 회차 10,000,000
    expect(out[1].corporateGiftComputedTax).toBe(80_000_000);
    expect(out[1].priorGiftTaxSource).toBe("auto");
  });

  it("B-4 직접 친 ⑩a(manual)·이력 행은 건드리지 않는다", () => {
    const row1 = { ...g1, corporateGiftComputedTax: 50_000_000, priorGiftTaxSource: "auto" as const };
    const manual = { ...g2, corporateGiftComputedTax: 99_000_000, priorGiftTaxSource: "manual" as const };
    const hist = { ...g2, corporateGiftComputedTax: 70_000_000, priorGiftTaxSource: "auto" as const, sourceCalculationId: "h1" };
    const edited1 = { ...row1, giftAmount: 100_000_000, corporateGiftComputedTax: 10_000_000 };
    expect(refreshAggregatedPriorGiftTaxes([row1, manual], [edited1, manual])[1]).toBe(manual);
    expect(refreshAggregatedPriorGiftTaxes([row1, hist], [edited1, hist])[1]).toBe(hist);
  });
});

describe("엔진 연결 — 합산 값이 들어가면 §28 공제가 150,000,000", () => {
  const CHILD: Heir = { id: "c1", relation: "child", name: "자녀1", birthDate: "1970-01-01", isHeir: true };
  const MSA: Heir = { id: "msa", relation: "corporate", name: "M사", isHeir: false, isForProfit: true, shareholders: [] };
  it("C-1 normalize 경로(④)로 같은 법인 두 건을 넣으면 공제 150,000,000 (종전 120,000,000)", () => {
    const gifts = applyCorporateGiftTaxFallback([corp("2022-03-10", 300_000_000), corp("2024-06-10", 400_000_000)]);
    const heirs = [CHILD, MSA];
    const r = calcInheritanceTax({
      decedentType: "resident", deathDate: "2026-05-21",
      estateItems: [{ id: "e1", category: "cash", name: "현금", marketValue: 2_000_000_000 }],
      funeralExpense: 0, funeralIncludesBongan: false, debts: 0,
      preGiftsWithin10Years: gifts, heirs,
      deductionInput: { heirs, deathDate: "2026-05-21" }, creditInput: { isFiledOnTime: true },
    });
    expect(r.corporateExemption?.amount).toBe(150_000_000);
  });
});
