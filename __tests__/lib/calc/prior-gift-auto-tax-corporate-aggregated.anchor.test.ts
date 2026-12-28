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
  refreshCorporateHistoryGiftTaxes,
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

  it("B-4 직접 친 ⑩a(manual)는 건드리지 않는다 — 이력 행은 합산값으로 다시 계산한다(N-36, 사용자 결정 2026-12-28 · 종전 단언 반전)", () => {
    const row1 = { ...g1, corporateGiftComputedTax: 50_000_000, priorGiftTaxSource: "auto" as const };
    const manual = { ...g2, corporateGiftComputedTax: 99_000_000, priorGiftTaxSource: "manual" as const };
    const hist = { ...g2, corporateGiftComputedTax: 70_000_000, priorGiftTaxSource: "auto" as const, sourceCalculationId: "h1" };
    const edited1 = { ...row1, giftAmount: 100_000_000, corporateGiftComputedTax: 10_000_000 };
    expect(refreshAggregatedPriorGiftTaxes([row1, manual], [edited1, manual])[1]).toBe(manual);
    expect(refreshAggregatedPriorGiftTaxes([row1, hist], [edited1, hist])[1]).toEqual({ ...hist, corporateGiftComputedTax: 80_000_000 });
  });
});

describe("N-36 이력에서 불러온 같은 영리법인 행 — 합산해 다시 계산", () => {
  const h = (date: string, amount: number, tax: number, extra: Partial<PriorGift> = {}) =>
    corp(date, amount, "eul", { corporateGiftComputedTax: tax, sourceCalculationId: `h${date}`, ...extra });
  const a = h("2021-05-20", 200_000_000, 30_000_000);
  const b = h("2023-09-15", 600_000_000, 120_000_000);
  const taxes = (g: PriorGift[]) => g.map((x) => x.corporateGiftComputedTax);

  it("2차 150,000,000 = 합산 8억 180,000,000 − 1차 30,000,000 · 이력 링크 유지 · 1차 행은 그대로 · 입력 순서 무관", () => {
    const out = refreshAggregatedPriorGiftTaxes([a, b], [a, b]);
    expect(out[0]).toBe(a);
    expect(out[1]).toEqual({ ...b, corporateGiftComputedTax: 150_000_000, priorGiftTaxSource: "auto" });
    expect(taxes(refreshAggregatedPriorGiftTaxes([b, a], [b, a]))).toEqual([150_000_000, 30_000_000]);
  });

  it("한 건뿐이거나 다른 법인·수증자 미지정·합산기간 밖이면 그대로", () => {
    for (const rows of [[b], [{ ...a, doneeId: "gap" }, b], [{ ...a, doneeId: undefined }, b], [h("2012-05-20", 2e8, 3e7), b]])
      expect(taxes(refreshAggregatedPriorGiftTaxes(rows, rows)).at(-1)).toBe(120_000_000);
  });

  it("직접 친 값·앱 자동값이 아닌 옛 이력 산출세액은 덮지 않는다 — 앞 회차면 그 값을 뺀다", () => {
    const manual = { ...b, corporateGiftComputedTax: 99_000_000, priorGiftTaxSource: "manual" as const };
    const oldSeven = { ...b, corporateGiftComputedTax: 105_000_000 };
    expect(taxes(refreshAggregatedPriorGiftTaxes([a, manual], [a, manual]))).toEqual([30_000_000, 99_000_000]);
    expect(taxes(refreshAggregatedPriorGiftTaxes([a, oldSeven], [a, oldSeven]))).toEqual([30_000_000, 105_000_000]);
    const front = { ...a, corporateGiftComputedTax: 20_000_000 };
    expect(taxes(refreshAggregatedPriorGiftTaxes([front, b], [front, b]))).toEqual([20_000_000, 160_000_000]);
  });

  it("앞 회차를 지우면 단건값 120,000,000으로 돌아온다", () => {
    const both = refreshAggregatedPriorGiftTaxes([a, b], [a, b]);
    expect(taxes(refreshAggregatedPriorGiftTaxes(both, [both[1]]))).toEqual([120_000_000]);
  });

  it("직접 친 앞 회차 값이 합산세액 이상이면 뒤 회차를 비운다(낡은 값을 남기지 않는다) · 앞 회차를 줄이면 ④가 합산값으로 채운다", () => {
    const front = { ...a, corporateGiftComputedTax: 180_000_000, priorGiftTaxSource: "manual" as const };
    const out = refreshAggregatedPriorGiftTaxes([a, b], [front, b]);
    expect(taxes(out)).toEqual([180_000_000, undefined]);
    const lowered = refreshAggregatedPriorGiftTaxes(out, [{ ...front, corporateGiftComputedTax: 20_000_000 }, out[1]]);
    expect(taxes(applyCorporateGiftTaxFallback(lowered))).toEqual([20_000_000, 160_000_000]);
  });

  it("복원: 단건값으로 저장된 이력 행과 그 값을 뺀 뒤 회차 auto 행만 바꾸고 자연인 행은 그대로", () => {
    // 3차 1억: 합산 9억 210,000,000 − (30,000,000 + 120,000,000) = 60,000,000 → 2차가 150,000,000이면 30,000,000
    const c = corp("2024-03-01", 100_000_000, "eul", { corporateGiftComputedTax: 60_000_000, priorGiftTaxSource: "auto" });
    const natural: PriorGift = { giftDate: "2022-01-01", giftAmount: 1e8, giftTaxPaid: 1, isHeir: true, doneeId: "c1", beneficiaryType: "heir", doneeRelation: "lineal_descendant", priorGiftTaxSource: "auto" };
    const out = refreshCorporateHistoryGiftTaxes([a, b, c, natural]);
    expect(taxes(out)).toEqual([30_000_000, 150_000_000, 30_000_000, undefined]);
    expect(out[3]).toBe(natural);
    const none = [c, natural];
    expect(refreshCorporateHistoryGiftTaxes(none)).toBe(none);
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
