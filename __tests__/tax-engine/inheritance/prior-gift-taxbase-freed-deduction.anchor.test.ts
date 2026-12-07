/**
 * 사전증여 과세표준 자동 도출 — 풀린 공제 보정 anchor (상증법 §28② · 2026-12-07 사용자 결정 ②).
 *
 * 합산기간 밖으로 빠진 더 앞 증여가 쓰던 공제가 그 증여의 합산에서 다시 생기면, 순차 공제는 그 공제를
 * 전부 이 증여에 배정해 과세표준이 0이 되고 §28 한도가 0이 된다. 이때만
 *   이 증여의 과세표준 = 그 합산의 과세표준 − 앞 회차 과세표준(재산세과-289 방식)
 * 근거: 재산세과-289(2009.9.23.) · 서일46014-10913(2003.7.11.) · 조심2018서4769(2019.6.21. — 과세표준 음수로
 *   기납부 증여세를 공제하지 못하는 해석은 §28② 개정취지에 반함).
 * 풀린 공제가 없으면 종전 순차 공제 그대로 — 재산세과-449(2012.12.12.)·법규재산2014-254(2014.8.6.) 값 유지.
 */
import { describe, it, expect } from "vitest";
import { derivePriorGiftTaxBase } from "@/lib/tax-engine/inheritance-prior-gift-taxbase";
import { calcInheritanceTax } from "@/lib/tax-engine/inheritance-tax";
import type { Heir, InheritanceTaxInput, PriorGift } from "@/lib/tax-engine/types/inheritance-gift.types";

const CHILD: Heir = { id: "c1", name: "자녀", relation: "child", birthDate: "1960-01-01" };
const SPOUSE: Heir = { id: "sp", name: "배우자", relation: "spouse", birthDate: "1950-01-01" };

function gift(doneeId: string, giftDate: string, giftAmount: number, giftTaxPaid = 0): PriorGift {
  return { doneeId, giftDate, giftAmount, giftTaxPaid, isHeir: true };
}
const bases = (gifts: PriorGift[], heirs: Heir[]) => derivePriorGiftTaxBase(gifts, heirs).map((g) => g.giftTaxBase);

// 재산세과-289 [갑] (원문 「2001년 천만원」은 4천만원 오기) — 2009분 증여세 1,000,000
const GAP = [
  gift("c1", "1997-06-01", 40_000_000, 1_000_000),
  gift("c1", "2001-06-01", 40_000_000, 4_000_000),
  gift("c1", "2009-06-01", 20_000_000, 1_000_000),
];

describe("풀린 공제 보정 — 바뀌는 경우", () => {
  it("재산세과-289 [갑]: 2009분 과세표준 0 → 1천만 (합산 3천만 − 2001분 4천만 − 3천만×4/6)", () => {
    expect(bases(GAP, [CHILD])).toEqual([10_000_000, 40_000_000, 10_000_000]);
  });

  function inherit(deathDate: string) {
    const input = {
      decedentType: "resident",
      deathDate,
      estateItems: [{ id: "e", category: "cash", name: "현금", marketValue: 2_000_000_000 }],
      heirs: [CHILD],
      preGiftsWithin10Years: GAP,
      funeralExpense: 0,
      funeralIncludesBongan: false,
      debts: 0,
      deductionInput: { heirs: [CHILD], deathDate },
      creditInput: { priorGifts: GAP, isFiledOnTime: true },
    } as unknown as InheritanceTaxInput;
    return calcInheritanceTax(input);
  }

  it("2015.6.1. 상속(2009분만 가산): 증여세액공제 0 → 1,000,000", () => {
    const r = inherit("2015-06-01");
    expect(r.priorGiftAggregated).toBe(20_000_000);
    const heir = r.heirAllocationResult!.perHeir.c1;
    expect(heir.directTaxBaseShare).toBe(10_000_000);
    expect(heir.priorGiftCredit).toBe(1_000_000);
  });

  it("2010.6.1. 상속(2001·2009분 가산): 직접배부 4천만 → 5천만 · 공제 5,000,000", () => {
    const heir = inherit("2010-06-01").heirAllocationResult!.perHeir.c1;
    expect(heir.directTaxBaseShare).toBe(50_000_000);
    expect(heir.priorGiftCredit).toBe(5_000_000);
  });
});

describe("풀린 공제 보정 — 바뀌지 않아야 하는 경우", () => {
  it("법규재산2014-254: 배우자 2003.5. 7억(공제 3억) · 2011.11. 3억(공제 증가분 3억) → 4억 · 0", () => {
    expect(bases([gift("sp", "2003-05-01", 700_000_000), gift("sp", "2011-11-01", 300_000_000)], [SPOUSE])).toEqual([
      400_000_000, 0,
    ]);
  });

  it("재산세과-449: 4~6차 가산 과세표준 0 · 383,064,000 · 0 (공제 적용액 171,900천원 · 3억)", () => {
    const g = [
      gift("sp", "2000-01-19", 20_000_000),
      gift("sp", "2000-01-27", 30_000_000),
      gift("sp", "2002-05-27", 78_100_000),
      gift("sp", "2003-05-12", 25_000_000),
      gift("sp", "2003-11-13", 529_964_000),
      gift("sp", "2008-03-04", 300_000_000),
    ];
    expect(bases(g, [SPOUSE])).toEqual([0, 0, 0, 0, 383_064_000, 0]);
  });

  it("공제를 못 받은 회차가 있어도 합산기간 안이면 순차 공제 그대로: 2010 3천 · 2012 2천 · 2015 4천 → 0 · 2천 · 2천", () => {
    const g = [gift("c1", "2010-06-01", 30_000_000), gift("c1", "2012-06-01", 20_000_000), gift("c1", "2015-06-01", 40_000_000)];
    expect(bases(g, [CHILD])).toEqual([0, 20_000_000, 20_000_000]);
  });
});
