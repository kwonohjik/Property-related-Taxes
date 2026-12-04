/**
 * 교재 증여재산공제 계산사례 + 한도 인상 뒤 합산 (§53 후단 · 상증령 §46①1호).
 *
 * 추가 공제는 «해당 증여가액»까지다 — 합산되는 사전증여 중 그때 공제받지 못한 금액은
 * 한도가 올라도 다시 공제하지 않는다 (서면4팀-941 2008.4.15. 「해당 증여가액에서 공제받을 금액」).
 */
import { describe, expect, it } from "vitest";

import { calcGiftTax } from "@/lib/tax-engine/gift-tax";
import { calcSimultaneousGifts } from "@/lib/tax-engine/gift-simultaneous";
import type { DonorRelation } from "@/lib/tax-engine/types/inheritance-gift.types";
import type { GiftDonorRelation } from "@/lib/tax-engine/types/inheritance-gift.types";
import type { GiftTaxInput } from "@/lib/tax-engine/types/inheritance-gift.types";
import type { GiftTaxResult } from "@/lib/tax-engine/types/inheritance-gift.types";
import type { PriorGift } from "@/lib/tax-engine/types/inheritance-gift.types";

const E = 100_000_000;
const M = 10_000;

const input = (
  giftDate: string,
  donor: GiftDonorRelation,
  rel: DonorRelation,
  amount: number,
  prior: PriorGift[] = [],
  deduction: Partial<GiftTaxInput["deductionInput"]> = {},
): GiftTaxInput => ({
  giftDate,
  donorRelation: rel,
  donor,
  giftItems: [{ id: "c", category: "cash", name: "현금", marketValue: amount }],
  priorGiftsWithin10Years: prior,
  isGenerationSkip: donor === "grandparent",
  isMinorDonee: rel === "lineal_ascendant_minor",
  deductionInput: { donorRelation: rel, ...deduction },
  creditInput: { isFiledOnTime: true },
});

const priorRow = (
  giftDate: string,
  donor: GiftDonorRelation,
  amount: number,
  giftTaxBase: number,
  computedTax: number,
): PriorGift => ({ giftDate, isHeir: false, giftAmount: amount, giftTaxPaid: 0, donor, giftTaxBase, computedTax });

/** 앱 결과의 ⑤·⑦을 그대로 다음 회차 사전증여 칸에 옮긴다 */
const carry = (giftDate: string, donor: GiftDonorRelation, amount: number, r: GiftTaxResult): PriorGift =>
  priorRow(giftDate, donor, amount, r.taxBase, r.computedTax);

describe("[T53] 교재 배우자공제 계산사례 — 회차별 추가 공제", () => {
  it.each<[string, number[], number[]]>([
    ["사례1", [5, 3, 4], [5, 0, 1]],
    ["사례2", [3, 3, 4], [3, 0, 3]],
    ["사례3", [2, 2, 2], [2, 1, 2]],
  ])("%s", (_label, amounts, expected) => {
    const dates = ["2002-06-01", "2007-12-31", "2010-06-01"];
    const prior: PriorGift[] = [];
    let previousTotal = 0;
    const added = amounts.map((a, i) => {
      const r = calcGiftTax(
        input(dates[i], "spouse", "spouse", a * E, [...prior],
          i === 1 ? { spouseDeductedBefore2003: Math.min(amounts[0], 5) * E } : {}),
      );
      prior.push(carry(dates[i], "spouse", a * E, r));
      const increment = r.totalDeduction - previousTotal;
      previousTotal = r.totalDeduction;
      return increment;
    });
    expect(added).toEqual(expected.map((v) => v * E));
  });

  it("사례3 2010 — 과세표준 1억 · 결정 0, 다음 2011 회차(앱 ⑤·⑦ 이관)도 결정 0", () => {
    const prior = [
      priorRow("2002-06-01", "spouse", 2 * E, 0, 0),
      priorRow("2007-12-31", "spouse", 2 * E, E, 10_000_000),
    ];
    const third = calcGiftTax(input("2010-06-01", "spouse", "spouse", 2 * E, prior));
    expect([third.totalDeduction, third.taxBase, third.finalTax]).toEqual([5 * E, E, 0]);
    const fourth = calcGiftTax(
      input("2011-06-01", "spouse", "spouse", E, [...prior, carry("2010-06-01", "spouse", 2 * E, third)]),
    );
    expect([fourth.totalDeduction, fourth.taxBase, fourth.finalTax]).toEqual([6 * E, E, 0]);
  });
});

describe("[T53] 교재 동시증여 · 기타사례", () => {
  it("부·모 1.3억 + 조부 7천만 동시 — 3,250만 / 1,750만", () => {
    const results = calcSimultaneousGifts([
      input("2023-02-01", "father", "lineal_ascendant_adult", 13_000 * M),
      input("2023-02-01", "grandparent", "lineal_ascendant_adult", 7_000 * M),
    ]);
    expect(results.map((r) => r.totalDeduction)).toEqual([3_250 * M, 1_750 * M]);
  });

  it("① 부 5천만 → 조부 0", () => {
    expect(calcGiftTax(input("2022-05-02", "father", "lineal_ascendant_adult", E)).totalDeduction).toBe(5_000 * M);
    const grand = calcGiftTax(
      input("2023-02-02", "grandparent", "lineal_ascendant_adult", 2 * E,
        [priorRow("2022-05-02", "father", E, 5_000 * M, 500 * M)], { priorUsedDeduction: 5_000 * M }),
    );
    expect(grand.totalDeduction).toBe(0);
  });

  it("② 삼촌 1천만 → 조카 0 (다른 사람이라 사전증여 목록에 넣지 않고 기사용 공제 입력)", () => {
    expect(calcGiftTax(input("2022-05-02", "other_relative", "other_relative", E)).totalDeduction).toBe(1_000 * M);
    const nephew = calcGiftTax(
      input("2023-02-02", "other_relative", "other_relative", 2 * E, [], { priorUsedDeduction: 1_000 * M }),
    );
    expect(nephew.totalDeduction).toBe(0);
  });

  it("③ 모 사망 뒤 부 3억 — 공제 0 · 과세표준 3억", () => {
    const r = calcGiftTax(
      input("2023-02-02", "father", "lineal_ascendant_adult", 3 * E,
        [{ ...priorRow("2022-05-02", "mother", 2 * E, 15_000 * M, 2_000 * M), donorDeceasedDate: "2023-01-01" }],
        { priorUsedDeduction: 5_000 * M }),
    );
    expect([r.totalDeduction, r.taxBase]).toEqual([0, 3 * E]);
  });
});

describe("[T53] 한도 인상·성년 전환 뒤 합산 — 추가 공제는 금번 증여가액까지", () => {
  const before2014 = priorRow("2012-06-01", "father", 5_000 * M, 2_000 * M, 200 * M);

  it("2012 부 5천만(공제 3천만) → 2015 부 1천만: 누계 4천만 · 과세표준 2천만", () => {
    const r = calcGiftTax(input("2015-06-01", "father", "lineal_ascendant_adult", 1_000 * M, [before2014]));
    expect([r.totalDeduction, r.taxBase, r.finalTax]).toEqual([4_000 * M, 2_000 * M, 0]);
  });

  it("2015 부 1억(인상분 2천만보다 큼): 누계 5천만 — 종전과 같다", () => {
    const r = calcGiftTax(input("2015-06-01", "father", "lineal_ascendant_adult", E, [before2014]));
    expect(r.totalDeduction).toBe(5_000 * M);
  });

  const asMinor = priorRow("2018-06-01", "father", 5_000 * M, 3_000 * M, 300 * M);

  it("미성년 2018 5천만(⑤ 3천만) → 성년 2023 1천만: 누계 3천만 · 과세표준 3천만", () => {
    const r = calcGiftTax(input("2023-06-01", "father", "lineal_ascendant_adult", 1_000 * M, [asMinor]));
    expect([r.totalDeduction, r.taxBase, r.finalTax]).toEqual([3_000 * M, 3_000 * M, 0]);
  });

  it("그 다음 2024 성년 1억(앱 ⑤·⑦ 이관): 결정 8,730,000", () => {
    const second = calcGiftTax(input("2023-06-01", "father", "lineal_ascendant_adult", 1_000 * M, [asMinor]));
    const third = calcGiftTax(
      input("2024-06-01", "father", "lineal_ascendant_adult", E,
        [asMinor, carry("2023-06-01", "father", 1_000 * M, second)]),
    );
    expect([third.totalDeduction, third.finalTax]).toEqual([5_000 * M, 8_730_000]);
  });

  it("현재도 미성년이면 종전 미성년 한도 기준 — 2012 5천만(1,500만) → 2015 100만: 누계 1,600만", () => {
    const r = calcGiftTax(
      input("2015-06-01", "father", "lineal_ascendant_minor", 100 * M,
        [priorRow("2012-06-01", "father", 5_000 * M, 3_500 * M, 350 * M)]),
    );
    expect(r.totalDeduction).toBe(1_600 * M);
  });

  it("한도가 그대로면 종전과 같다 — 2020 부 1천만(전액 공제) → 2023 부 1천만: 누계 2천만", () => {
    const r = calcGiftTax(
      input("2023-06-01", "father", "lineal_ascendant_adult", 1_000 * M,
        [priorRow("2020-06-01", "father", 1_000 * M, 0, 0)]),
    );
    expect(r.totalDeduction).toBe(2_000 * M);
  });

  it("직전 회차 ⑤가 합산 사전증여가액보다 크면(목록에 없는 회차 포함) ⑤로 줄이지 않는다", () => {
    const r = calcGiftTax(
      input("2023-06-01", "father", "lineal_ascendant_adult", 1_000 * M,
        [priorRow("2020-06-01", "father", 1_000 * M, 9_000 * M, 900 * M)]),
    );
    expect(r.totalDeduction).toBe(2_000 * M);
  });

  it("동시증여 — 인상분 안분 몫도 금번 증여가액까지, 남는 몫은 상대 건으로", () => {
    const [father, grand] = calcSimultaneousGifts([
      input("2015-06-01", "father", "lineal_ascendant_adult", 100 * M, [before2014]),
      input("2015-06-01", "grandparent", "lineal_ascendant_adult", E, [], { priorUsedDeduction: 3_000 * M }),
    ]);
    expect([father.totalDeduction, grand.totalDeduction]).toEqual([3_100 * M, 1_900 * M]);
  });
});
