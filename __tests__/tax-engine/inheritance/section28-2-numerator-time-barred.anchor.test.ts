/**
 * 상증법 §28② 한도 분자 — 증여세 부과제척기간 만료 증여의 과세표준은 분자에 남는다 (2026-12-21).
 *
 * §28① 단서 전단은 만료 증여의 증여세를 「공제하지 아니한다」. §28② 한도 분자는 「가산한 증여재산의 과세표준」
 *   (1999.1.1. 시행본은 「가산한 증여재산」 가액)이고 만료 증여도 §13으로 가산된다. 집행기준 28-0-2 ②도 「공제되지 않는다」,
 *   28-20의4-1 분자에 제외 서술이 없다. 증여세 §58②(gift-special-prior-credit.ts)와 같은 읽기.
 *
 * 모든 사례: 같은 수증자의 만료 증여(과세표준 4억·증여세 8천만) + 공제 대상 증여(1억·5천만), 산출세액 3억 · 분모 10억.
 *   새 한도 = 3억 × 5억 / 10억 = 1.5억 → 공제 5천만. 만료분을 분자에서 빼면 한도 3천만 → 공제 3천만(종전).
 */
import { describe, it, expect } from "vitest";
import {
  calcGiftTaxCredit,
  calcInheritanceTaxCredits,
} from "@/lib/tax-engine/inheritance-gift-tax-credit";
import { computeCorporateExemptionStep } from "@/lib/tax-engine/inheritance-corporate-exemption-step";
import { calcInheritanceTax } from "@/lib/tax-engine/inheritance-tax";
import type { Heir, InheritanceTaxInput } from "@/lib/tax-engine/types/inheritance-gift.types";
import type { PriorGift } from "@/lib/tax-engine/types/inheritance-prior-gift.types";

const COMPUTED_TAX = 300_000_000;
const TAX_BASE = 1_000_000_000;
const TAXABLE_ESTATE = 1_200_000_000;

const pair = (over: Partial<PriorGift>, barredDate: string, creditDate: string): PriorGift[] => [
  {
    giftDate: barredDate,
    isHeir: true,
    doneeId: "d1",
    giftAmount: 400_000_000,
    giftTaxBase: 400_000_000,
    giftTaxPaid: 80_000_000,
    giftTaxTimeBarred: true,
    ...over,
  } as PriorGift,
  {
    giftDate: creditDate,
    isHeir: true,
    doneeId: "d1",
    giftAmount: 100_000_000,
    giftTaxBase: 100_000_000,
    giftTaxPaid: 50_000_000,
    ...over,
  } as PriorGift,
];

describe("§28② 한도 분자 — 제척기간 만료 증여 과세표준 포함", () => {
  it("N-1 전단(수증자별 Min) — 한도 1.5억 · 공제 5천만 (분자에서 빼면 3천만)", () => {
    const r = calcInheritanceTaxCredits({
      creditInput: { priorGifts: pair({}, "2019-01-01", "2022-01-01"), isFiledOnTime: false },
      computedTax: COMPUTED_TAX,
      generationSkipSurcharge: 0,
      taxableEstateValue: TAXABLE_ESTATE,
      taxBase: TAX_BASE,
      deathDate: "2026-05-21",
    });
    expect(r.giftTaxCredit).toBe(50_000_000);
  });

  it("N-1′ 공제 합계는 여전히 만료분 제외 — 만료 증여만 있으면 0", () => {
    const r = calcGiftTaxCredit(pair({}, "2019-01-01", "2022-01-01").slice(0, 1), COMPUTED_TAX, TAX_BASE, TAXABLE_ESTATE, undefined, "2026-05-21");
    expect(r.creditAmount).toBe(0);
  });

  it("N-1″ 만료 행은 공제 제외 사유 1줄만 남긴다 — 비상속인 재귀에서 같은 줄을 두 번 만들지 않는다", () => {
    const r = calcGiftTaxCredit(pair({}, "2019-01-01", "2022-01-01"), COMPUTED_TAX, TAX_BASE, TAXABLE_ESTATE, undefined, "2026-05-21");
    expect(r.breakdown.filter((s) => s.label.includes("부과제척기간 만료")).length).toBe(1);
  });

  it("N-2 후단(상속인별 한도) — round(3억 × 5억 / 10억) = 1.5억 · 공제 5천만", () => {
    const basis = new Map([
      ["d1", { distributableTax: COMPUTED_TAX, computedTaxShareDenominator: TAX_BASE, surcharge: 0, taxBaseShare: TAX_BASE }],
    ]);
    const r = calcGiftTaxCredit(pair({}, "2019-01-01", "2022-01-01"), COMPUTED_TAX, TAX_BASE, TAXABLE_ESTATE, basis, "2026-05-21");
    expect(r.creditAmount).toBe(50_000_000);
  });

  it("N-3 2001.1.1. 전 개시분(구 §28② 재산가액 비율) — 분자 가산 증여재산가액 5억 · 분모 과세가액 10억 → 공제 5천만", () => {
    const r = calcGiftTaxCredit(pair({}, "1998-01-01", "1999-01-01"), COMPUTED_TAX, TAX_BASE, 1_000_000_000, undefined, "2000-06-01");
    expect(r.creditAmount).toBe(50_000_000);
  });

  it("N-4 영리법인 — 법인별 한도 분자에 만료 과세표준 포함 · 공제 5천만", () => {
    const gifts = pair(
      { isHeir: false, beneficiaryType: "corporate", doneeId: "c1", giftTaxPaid: 0 },
      "2023-01-01",
      "2024-01-01",
    ).map((g, i) => ({ ...g, corporateGiftComputedTax: i === 0 ? 80_000_000 : 50_000_000 }));
    const r = computeCorporateExemptionStep(gifts, "2026-05-21", COMPUTED_TAX, TAX_BASE, TAXABLE_ESTATE);
    expect(r.corporateExemption?.amount).toBe(50_000_000);
    expect(r.corporateExemption?.priorGiftCreditByCorporate).toEqual({ c1: 50_000_000 });
    expect(r.corporateGiftTaxBase).toBe(500_000_000);
  });

  it("N-5 상속인 몫이 만료 증여뿐이면 후단 경로 줄을 만들지 않는다(공제할 세액 0 — 금액은 같다)", () => {
    const basis = new Map([
      ["d1", { distributableTax: COMPUTED_TAX, computedTaxShareDenominator: TAX_BASE, surcharge: 0, taxBaseShare: TAX_BASE }],
    ]);
    const gifts = [
      pair({}, "2019-01-01", "2022-01-01")[0],
      { ...pair({}, "2019-01-01", "2022-01-01")[1], doneeId: "x", isHeir: false } as PriorGift,
    ];
    const r = calcGiftTaxCredit(gifts, COMPUTED_TAX, TAX_BASE, TAXABLE_ESTATE, basis, "2026-05-21");
    // x 혼자 분자 1억 → 한도 3천만 · 공제 3천만
    expect(r.creditAmount).toBe(30_000_000);
    expect(r.breakdown.some((s) => s.label.includes("상속인·수유자 수증분"))).toBe(false);
    // 전단 한도 줄에도 그 상속인(후단 대상)을 넣지 않는다 — x 한 명의 한도 3천만
    const limitRow = r.breakdown.find((s) => s.label.includes("안분 한도"));
    expect(limitRow?.amount).toBe(30_000_000);
    expect(limitRow?.note).not.toContain("수증자 2명");
  });

  it("N-6 배부 엔진 2001.1.1. 전 개시분 — 상속인 ⑫b 분자(가산 증여재산가액)에 만료 증여 가액 포함", () => {
    const child: Heir = { id: "c1", name: "자녀", relation: "child", birthDate: "1960-01-01" };
    const gifts: PriorGift[] = [
      { giftDate: "1997-06-01", isHeir: true, doneeId: "c1", giftAmount: 300_000_000, giftTaxBase: 270_000_000, giftTaxPaid: 44_000_000, giftTaxTimeBarred: true } as PriorGift,
      { giftDate: "1998-06-01", isHeir: true, doneeId: "c1", giftAmount: 100_000_000, giftTaxBase: 100_000_000, giftTaxPaid: 10_000_000 } as PriorGift,
    ];
    const r = calcInheritanceTax({
      decedentType: "resident",
      deathDate: "1999-06-01",
      estateItems: [{ id: "e", category: "cash", name: "현금", marketValue: 1_000_000_000 }],
      heirs: [child],
      preGiftsWithin10Years: gifts,
      funeralExpense: 0,
      funeralIncludesBongan: false,
      debts: 0,
      deductionInput: { heirs: [child], deathDate: "1999-06-01" },
      creditInput: { priorGifts: gifts, isFiledOnTime: true },
    } as unknown as InheritanceTaxInput);
    const p = r.heirAllocationResult!.perHeir.c1;
    expect(p.priorGiftCreditValueRatioGiftValue).toBe(400_000_000);
    expect(p.priorGiftTimeBarredTax).toBe(44_000_000);
    expect(p.priorGiftCredit).toBe(Math.min(10_000_000, p.priorGiftCreditLimit ?? 0));
  });
});
