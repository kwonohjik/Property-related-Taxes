/**
 * 계산 단계(PDF)의 「배부대상 산출세액」·「결정세액」 라벨은 실제로 뺀 항만 적는다.
 *   배부대상 = 산출세액 − 영리법인 «사전증여» §28 공제 − 상속인 외 자 §28② 본문 공제. 유증분 면제는 배부 뒤에 정해진다.
 */
import { describe, it, expect } from "vitest";
import { calcInheritanceTax } from "@/lib/tax-engine/inheritance-tax";
import type { Heir, InheritanceTaxInput, PriorGift } from "@/lib/tax-engine/types/inheritance-gift.types";

const son = { id: "a", relation: "child", name: "아들" } as Heir;
const inlaw = { id: "i", relation: "other", name: "며느리" } as Heir;
const co = { id: "co", relation: "corporate", name: "법인", isHeir: false, isForProfit: true } as unknown as Heir;

const inlawGift = {
  giftDate: "2022-06-01", isHeir: false, giftAmount: 250_000_000, giftTaxBase: 240_000_000,
  giftTaxPaid: 38_000_000, doneeId: "i", beneficiaryType: "legatee",
} as PriorGift;
const corpGift = {
  giftDate: "2023-06-01", isHeir: false, giftAmount: 500_000_000, giftTaxBase: 500_000_000,
  giftTaxPaid: 0, corporateGiftComputedTax: 90_000_000, doneeId: "co", beneficiaryType: "corporate",
} as PriorGift;

function run(heirs: Heir[], priorGifts: PriorGift[], corpBequest = 0, estate = 30e8) {
  const r = calcInheritanceTax({
    decedentType: "resident", deathDate: "2024-03-01", funeralExpense: 0, funeralIncludesBongan: false, debts: 0,
    estateItems: [{
      id: "c", category: "cash", name: "현금", marketValue: estate,
      heirAllocations: [
        { heirId: "a", amount: estate - corpBequest },
        ...(corpBequest ? [{ heirId: "co", amount: corpBequest }] : []),
      ],
    }],
    preGiftsWithin10Years: priorGifts, heirs, deductionInput: { heirs },
    creditInput: { priorGifts, isFiledOnTime: true },
  } as unknown as InheritanceTaxInput);
  const step = r.breakdown.find((s) => s.label.startsWith("배부대상 산출세액"))!;
  const note = r.breakdown.find((s) => s.label === "결정세액")!.note;
  const of = (prefix: string) => r.breakdown.find((s) => s.label.startsWith(prefix))!;
  return {
    r, step, note, a: r.heirAllocationResult!,
    numerator: of("간접배부 분자"), denominator: of("산출세액상당액 분모"),
  };
}

describe("배부대상 산출세액·결정세액 라벨", () => {
  it("영리법인이 없으면 영리법인 항이 없다", () => {
    const { r, step, note } = run([son], []);
    expect(step.label).toBe("배부대상 산출세액 (할증 미포함)");
    expect(step.amount).toBe(r.computedTax);
    expect(note).toBe("= 산출세액 + 세대생략할증 - 세액공제");
  });

  it("유증만 받은 영리법인 — 배부대상에서는 아무것도 빼지 않고, 결정세액에서 뺀다", () => {
    const { r, step, note } = run([son, co], [], 15e8);
    expect(r.corporateExemption!.amount).toBeGreaterThan(0);
    expect(step.label).toBe("배부대상 산출세액 (할증 미포함)");
    expect(step.amount).toBe(r.computedTax);
    expect(note).toBe("= 산출세액 + 세대생략할증 - 영리법인 공제·면제 - 세액공제");
  });

  it("사전증여만 받은 영리법인 — 그 §28 공제를 뺐다고 적는다", () => {
    const { r, step, note } = run([son, co], [corpGift]);
    const credit = r.corporateExemption!.priorGiftCreditAmount!;
    expect(credit).toBeGreaterThan(0);
    expect(step.label).toBe("배부대상 산출세액 (산출세액 − 영리법인 사전증여 증여세액공제, 할증 미포함)");
    expect(step.amount).toBe(r.computedTax - credit);
    expect(note).toContain("영리법인 공제·면제");
  });

  it("유증도 받은 영리법인의 사전증여는 배부에 남는다 — 배부대상에서 빼지 않는다", () => {
    const { r, step } = run([son, co], [corpGift], 15e8);
    expect(step.label).toBe("배부대상 산출세액 (할증 미포함)");
    expect(step.amount).toBe(r.computedTax);
  });

  it("상속인 외 자의 사전증여 — 그 공제를 뺐다고 적고 영리법인은 적지 않는다", () => {
    const { r, step, a } = run([son, inlaw], [inlawGift]);
    expect(a.nonPayerNaturalGiftCredit).toBeGreaterThan(0);
    expect(step.label).toBe("배부대상 산출세액 (산출세액 − 상속인·수유자 외 자 증여세액공제, 할증 미포함)");
    expect(step.amount).toBe(r.computedTax - a.nonPayerNaturalGiftCredit);
  });

  it("둘 다 있으면 두 항을 차례로 적는다", () => {
    const { r, step, a } = run([son, inlaw, co], [inlawGift, corpGift]);
    expect(step.label).toBe(
      "배부대상 산출세액 (산출세액 − 영리법인 사전증여 증여세액공제 − 상속인·수유자 외 자 증여세액공제, 할증 미포함)",
    );
    expect(step.amount).toBe(r.computedTax - r.corporateExemption!.priorGiftCreditAmount! - a.nonPayerNaturalGiftCredit);
  });
});

/** 간접배부 분자 = 과세표준 − 직접배부 − 수유자 아닌 영리법인 − 상속인 외 자. 산출세액상당액 분모 = 과세표준 − 뒤 두 항. */
describe("간접배부 분자·산출세액상당액 분모 라벨", () => {
  const sonGift = {
    giftDate: "2021-06-01", isHeir: true, giftAmount: 150_000_000, giftTaxBase: 100_000_000,
    giftTaxPaid: 10_000_000, doneeId: "a", beneficiaryType: "heir",
  } as PriorGift;
  const HEIR = "상속인·수유자 직접배부 과세표준 합계";
  const CORP = "수유자가 아닌 영리법인 사전증여 과세표준";
  const NONPAYER = "상속인·수유자 외 자 사전증여 과세표준";

  it.each([
    ["사전증여 없음", [son], [], 0, [], []],
    ["유증만 받은 영리법인", [son, co], [], 15e8, [], []],
    ["상속인 사전증여만", [son], [sonGift], 0, [HEIR], []],
    ["사전증여만 받은 영리법인", [son, co], [corpGift], 0, [CORP], [CORP]],
    ["유증받은 영리법인의 사전증여는 직접배부", [son, co], [corpGift], 15e8, [HEIR], []],
    ["상속인 외 자", [son, inlaw], [inlawGift], 0, [NONPAYER], [NONPAYER]],
    ["셋 다", [son, inlaw, co], [sonGift, inlawGift, corpGift], 0, [HEIR, CORP, NONPAYER], [CORP, NONPAYER]],
  ] as [string, Heir[], PriorGift[], number, string[], string[]][])(
    "%s — 뺀 항만 적고 금액 = 과세표준 − 그 항의 합",
    (_name, heirs, gifts, bequest, numTerms, denTerms) => {
      const { r, numerator, denominator } = run(heirs, gifts, bequest);
      const label = (head: string, terms: string[]) => `${head} (${["과세표준", ...terms].join(" − ")})`;
      expect(numerator.label).toBe(label("간접배부 분자", numTerms));
      expect(denominator.label).toBe(label("산출세액상당액 분모", denTerms));
      // 상속인 직접배부에는 상속인·유증받은 영리법인의 증여 과세표준이 들어간다
      const sum = (ids: string[]) => gifts.filter((g) => ids.includes(g.doneeId!)).reduce((s, g) => s + g.giftTaxBase!, 0);
      const corp = denTerms.includes(CORP) ? sum(["co"]) : 0;
      const nonPayer = sum(["i"]);
      const heirDirect = sum(["a"]) + sum(["co"]) - corp;
      expect(denominator.amount).toBe(r.taxBase - corp - nonPayer);
      expect(numerator.amount).toBe(r.taxBase - heirDirect - corp - nonPayer);
    },
  );

  it("과세표준 0원 — 산식 대신 과세표준 0원이라 적는다", () => {
    const { r, numerator, denominator } = run([son, co], [{ ...corpGift, giftAmount: 3e8, giftTaxBase: 3e8 } as PriorGift], 0, 1e8);
    expect(r.taxBase).toBe(0);
    expect(numerator.label).toBe("간접배부 분자 (과세표준 0원)");
    expect(denominator.label).toBe("산출세액상당액 분모 (과세표준 0원)");
    expect([numerator.amount, denominator.amount]).toEqual([0, 0]);
  });
});
