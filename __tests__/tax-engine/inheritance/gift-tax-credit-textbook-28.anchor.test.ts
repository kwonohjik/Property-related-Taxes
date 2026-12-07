/**
 * 교재 「증여세액공제」 사례 anchor — 상증법 §28 (2026-12-07 교재 대조).
 *
 * 사례 1 (서사-916, 2004.6.22. 인용): 1998.7.1. 父 증여 1억 · 2002.7.1. 父 증여 2억 · 2010.5.31. 상속(자녀 1인)
 *   상속세 과세표준 6억 → 산출세액 120,000,000. 1998분은 10년 밖이라 가산 안 함.
 *   2002분 증여세 = [(2억+1억) − 3천만] × 20% − 1천만 = 44,000,000 − 1998분 7,000,000 = 37,000,000
 *   공제 = Min(37,000,000, 120,000,000 × 2억/6억 = 40,000,000) = 37,000,000
 * 사례 2 (상속인·영리법인 증여세액공제 계산 명세): 산출세액 800,000,000 · 과세표준 2,400,000,000
 *   영리법인 150,000,000(한도 233,333,333) · 장남 340,000,000 · 납부할 세액 111,264,706 / 152,347,059 / 37,088,235
 */
import { describe, it, expect } from "vitest";
import { calcGiftTaxCredit } from "@/lib/tax-engine/inheritance-gift-tax-credit";
import { calcInheritanceTax } from "@/lib/tax-engine/inheritance-tax";
import { calcHeirAllocation } from "@/lib/tax-engine/inheritance-allocation";
import { calcCorporateExemption } from "@/lib/tax-engine/inheritance-corporate-exemption";
import { autoComputePriorGiftTaxInList } from "@/lib/calc/prior-gift-auto-tax";
import type {
  DebtItem,
  EstateItem,
  Heir,
  InheritanceTaxInput,
  PriorGift,
} from "@/lib/tax-engine/types/inheritance-gift.types";

describe("교재 사례 1 — 1·2차 합산 과세 후 2차분만 가산 (서사-916)", () => {
  it("§28 공제 = Min(37,000,000, 한도 40,000,000) = 37,000,000", () => {
    const gift: PriorGift = {
      giftDate: "2002-07-01",
      isHeir: true,
      giftAmount: 200_000_000,
      giftTaxBase: 200_000_000, // 증여재산공제는 1998분에 적용됨 → 2002분 과세표준 = 가액
      giftTaxPaid: 37_000_000,
    };
    const r = calcGiftTaxCredit([gift], 120_000_000, 600_000_000, 1_100_000_000);
    expect(r.creditAmount).toBe(37_000_000);
    expect(r.breakdown.find((b) => b.label.includes("안분 한도"))?.amount).toBe(40_000_000);
  });

  it("화면 경로: 1998·2002분을 함께 입력하면 자동 기납부 37,000,000 → 상속인 공제 37,000,000", () => {
    const child: Heir = { id: "c1", name: "자녀", relation: "child", birthDate: "1970-01-01" };
    const rows: PriorGift[] = [
      { giftDate: "1998-07-01", isHeir: true, doneeId: "c1", doneeRelation: "lineal_descendant", giftAmount: 100_000_000, giftTaxPaid: 0 },
      { giftDate: "2002-07-01", isHeir: true, doneeId: "c1", doneeRelation: "lineal_descendant", giftAmount: 200_000_000, giftTaxPaid: 0 },
    ];
    rows[0] = { ...rows[0], giftTaxPaid: autoComputePriorGiftTaxInList(rows, 0) };
    rows[1] = { ...rows[1], giftTaxPaid: autoComputePriorGiftTaxInList(rows, 1) };
    expect(rows.map((g) => g.giftTaxPaid)).toEqual([7_000_000, 37_000_000]);

    const input = {
      decedentType: "resident",
      deathDate: "2010-05-31",
      estateItems: [{ id: "e", category: "cash", name: "현금", marketValue: 900_000_000 }],
      heirs: [child],
      preGiftsWithin10Years: rows,
      funeralExpense: 0,
      funeralIncludesBongan: false,
      debts: 0,
      deductionInput: { heirs: [child], deathDate: "2010-05-31" },
      creditInput: { priorGifts: rows, isFiledOnTime: true },
    } as unknown as InheritanceTaxInput;
    const r = calcInheritanceTax(input);
    expect(r.priorGiftAggregated).toBe(200_000_000); // 1998분은 10년 밖 — 가산 안 함
    const heir = r.heirAllocationResult!.perHeir.c1;
    expect(heir.directTaxBaseShare).toBe(200_000_000);
    expect(heir.priorGiftCredit).toBe(37_000_000);
  });
});

describe("교재 사례 2 — 상속인·영리법인 증여세액공제 계산 명세", () => {
  const heirs: Heir[] = [
    { id: "sp", name: "배우자", relation: "spouse" },
    { id: "s1", name: "장남", relation: "child" },
    { id: "s2", name: "차남", relation: "child" },
    { id: "corp", name: "영리법인", relation: "corporate", isForProfit: true },
  ];
  const estateItems = [
    {
      id: "e",
      category: "cash",
      name: "현금",
      marketValue: 2_000_000_000,
      heirAllocations: [
        { heirId: "sp", amount: 1_400_000_000 },
        { heirId: "s1", amount: 200_000_000 },
        { heirId: "s2", amount: 400_000_000 },
      ],
    },
  ] as unknown as EstateItem[];
  const debtItems = [
    { id: "d", category: "financial", name: "채무", amount: 200_000_000, heirAllocations: [{ heirId: "sp", amount: 200_000_000 }] },
  ] as unknown as DebtItem[];
  const priorGifts: PriorGift[] = [
    { giftDate: "2015-01-01", isHeir: true, doneeId: "s1", giftAmount: 1_300_000_000, giftTaxBase: 1_250_000_000, giftTaxPaid: 340_000_000 },
    {
      giftDate: "2019-01-01", isHeir: false, doneeId: "corp", beneficiaryType: "corporate",
      giftAmount: 700_000_000, giftTaxBase: 700_000_000, giftTaxPaid: 0, corporateGiftComputedTax: 150_000_000,
    },
  ];
  const corp = calcCorporateExemption({
    corporateGiftComputedTax: 150_000_000,
    corporateGiftTaxBase: 700_000_000,
    totalComputedTax: 800_000_000,
    totalTaxBase: 2_400_000_000,
  });
  const r = calcHeirAllocation({
    heirs, estateItems, presumedItems: [], debtItems, funeralDeduction: 0, priorGifts,
    presumedAddedById: new Map(),
    valuatedAmountById: new Map([["e", 2_000_000_000]]),
    taxBase: 2_400_000_000, computedTax: 800_000_000, generationSkipSurcharge: 0,
    corporateExemption: corp.amount, corporateGiftTaxBase: 700_000_000,
    grossEstateWithGifts: 3_800_000_000, isFiledOnTime: true, filingCreditRate: 0.03,
  });

  it("⑩ 영리법인: 공제 150,000,000 · 한도 233,333,333", () => {
    expect(corp.limit).toBe(233_333_333);
    expect(corp.amount).toBe(150_000_000);
  });

  it("⑥ 과세표준 배부: 배우자 300,000,000 · 장남 1,300,000,000(직접 1,250,000,000) · 차남 100,000,000", () => {
    expect(r.perHeir.sp.taxBaseShare).toBe(300_000_000);
    expect(r.perHeir.s1.directTaxBaseShare).toBe(1_250_000_000);
    expect(r.perHeir.s1.taxBaseShare).toBe(1_300_000_000);
    expect(r.perHeir.s2.taxBaseShare).toBe(100_000_000);
  });

  it("⑪ 배분 산출세액: 114,705,882 · 497,058,824 · 38,235,294", () => {
    expect(r.perHeir.sp.computedTaxShare).toBe(114_705_882);
    expect(r.perHeir.s1.computedTaxShare).toBe(497_058_824);
    expect(r.perHeir.s2.computedTaxShare).toBe(38_235_294);
  });

  it("⑫ 장남 증여세액공제 340,000,000 (한도 477,941,177 — 교재 476은 끝자리 절사, 공제액 영향 없음)", () => {
    expect(r.perHeir.s1.priorGiftCredit).toBe(340_000_000);
    expect(r.perHeir.s1.priorGiftCreditLimit).toBe(477_941_177);
  });

  it("⑮ 납부할 세액: 111,264,706 · 152,347,059 · 37,088,235 (합계 300,700,000)", () => {
    expect(r.perHeir.sp.finalTax).toBe(111_264_706);
    expect(r.perHeir.s1.finalTax).toBe(152_347_059);
    expect(r.perHeir.s2.finalTax).toBe(37_088_235);
  });
});
