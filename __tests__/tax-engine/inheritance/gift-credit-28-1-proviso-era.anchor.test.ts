/**
 * 상증법 §28① 단서 후단(상속세 과세가액 5억원 이하) 연혁 — 2016.1.1. 이후 상속개시분부터 (RO2612 별건 3).
 *
 * 법령(KoreanLaw MCP 재확인 2026-12-09):
 *  - 2015.12.31. 당시 시행본(시행 2015.3.19.) §28① 단서: 「…「국세기본법」 제26조의2제1항제4호 또는 같은 조
 *    제4항에 규정된 기간의 만료로 인하여 증여세가 부과되지 아니하는 경우에는 그러하지 아니하다.」 — 5억 단서 없음.
 *  - 2015.12.15. 개정(시행 2016.1.1.) 「…경우와 상속세 과세가액이 5억원 이하인 경우에는」 신설.
 *    그 부칙 제2조(일반적 적용례) 「이 법은 이 법 시행 이후 상속이 개시되거나 증여받는 경우부터 적용한다.」
 *
 * 수정 전: 요약·영리법인 경로 모두 상속개시일과 관계없이 5억 단서를 적용해 2015 개시분 공제를 뺐다.
 *   실측(수정 전): D2 2015-12-31 결정 36,000,000 · 영리법인 K 2015-12-31 결정 27,000,000.
 */
import { describe, it, expect } from "vitest";
import { calcInheritanceTax } from "@/lib/tax-engine/inheritance-tax";
import { calcGiftTaxCredit } from "@/lib/tax-engine/inheritance-gift-tax-credit";
import { isGiftCreditExcludedByEstateThreshold } from "@/lib/tax-engine/inheritance-gift-credit-proviso";
import type {
  EstateItem,
  Heir,
  InheritanceTaxInput,
  InheritanceTaxResult,
  PriorGift,
} from "@/lib/tax-engine/types/inheritance-gift.types";

const SP: Heir = { id: "sp", relation: "spouse", name: "배우자" };
const CH: Heir = { id: "ch", relation: "child", name: "장남", birthDate: "1975-01-01" };
const CORP = { id: "corp", relation: "corporate", name: "M사", isHeir: false, isForProfit: true, shareholders: [] } as Heir;
const cash = (id: string, heirId: string, v: number): EstateItem =>
  ({ id, category: "cash", name: id, marketValue: v, heirAllocations: [{ heirId, amount: v }] }) as EstateItem;
function mk(heirs: Heir[], items: EstateItem[], gifts: PriorGift[], deathDate: string): InheritanceTaxInput {
  return {
    decedentType: "non_resident", deathDate, estateItems: items, funeralExpense: 0, funeralIncludesBongan: false,
    debts: 0, preGiftsWithin10Years: gifts, heirs, deductionInput: { heirs, deathDate },
    creditInput: { priorGifts: gifts, isFiledOnTime: true },
  } as InheritanceTaxInput;
}
const s15 = (r: InheritanceTaxResult) =>
  Object.values(r.heirAllocationResult!.perHeir).filter((h) => h.isTaxPayer !== false).reduce((s, h) => s + h.finalTax, 0);

describe("헬퍼 경계", () => {
  it("2015-12-31 개시 = 미적용 · 2016-01-01 = 적용 · 날짜 없음 = 현행 · 5억 초과 = 미적용 · 과세가액 없음 = 미적용", () => {
    expect(isGiftCreditExcludedByEstateThreshold(500_000_000, "2015-12-31")).toBe(false);
    expect(isGiftCreditExcludedByEstateThreshold(500_000_000, "2016-01-01")).toBe(true);
    expect(isGiftCreditExcludedByEstateThreshold(500_000_000)).toBe(true);
    expect(isGiftCreditExcludedByEstateThreshold(500_000_001, "2016-01-01")).toBe(false);
    expect(isGiftCreditExcludedByEstateThreshold(undefined, "2016-01-01")).toBe(false);
  });

  it("calcGiftTaxCredit — deathDate 미전달은 현행(0), 2015 개시는 공제", () => {
    const g = [{ giftDate: "2012-01-01", isHeir: true, giftAmount: 150_000_000, giftTaxBase: 120_000_000, giftTaxPaid: 10_000_000 }] as PriorGift[];
    expect(calcGiftTaxCredit(g, 40_000_000, 250_000_000, 450_000_000).creditAmount).toBe(0);
    expect(calcGiftTaxCredit(g, 40_000_000, 250_000_000, 450_000_000, undefined, "2015-12-31").creditAmount).toBe(10_000_000);
  });
});

describe("D2 비거주자 과세가액 4.5억 · 장남 2012 증여 1.5억(증여세 1천만)", () => {
  const gifts = [{ giftDate: "2012-01-01", isHeir: true, doneeId: "ch", giftAmount: 150_000_000, giftTaxPaid: 10_000_000 }] as PriorGift[];

  it("2015-12-31 개시: §28 10,000,000 · §69(10%) 3,000,000 · 결정 27,000,000 (종전 36,000,000) = Σ⑮", () => {
    const r = calcInheritanceTax(mk([SP, CH], [cash("a", "sp", 300_000_000)], gifts, "2015-12-31"));
    expect(r.taxableEstateValue).toBe(450_000_000);
    expect(r.creditDetail!.giftTaxCredit).toBe(10_000_000);
    expect(r.creditDetail!.filingCredit).toBe(3_000_000);
    expect(r.finalTax).toBe(27_000_000);
    expect(r.heirAllocationResult!.giftCreditExcludedByThreshold).toBeUndefined();
    expect(s15(r)).toBe(r.finalTax);
  });

  it("2016-01-01 개시: §28 0 · 결정 36,000,000 = Σ⑮ (장남 ⑫c 0)", () => {
    const r = calcInheritanceTax(mk([SP, CH], [cash("a", "sp", 300_000_000)], gifts, "2016-01-01"));
    expect(r.creditDetail!.giftTaxCredit).toBe(0);
    expect(r.finalTax).toBe(36_000_000);
    expect(r.heirAllocationResult!.perHeir.ch.priorGiftCredit).toBe(0);
    expect(r.heirAllocationResult!.giftCreditExcludedByThreshold).toBe(true);
    expect(s15(r)).toBe(r.finalTax);
  });
});

describe("영리법인 사전증여 — 비거주자 과세가액 4억 (자녀 현금 2억 + 법인 2014 증여 2억·증여세 상당 2천만)", () => {
  const gifts = [
    { giftDate: "2014-06-01", isHeir: false, doneeId: "corp", beneficiaryType: "corporate", giftAmount: 200_000_000, giftTaxPaid: 0, corporateGiftComputedTax: 20_000_000 },
  ] as PriorGift[];

  it("2015-12-31 개시: 영리법인 §28 20,000,000 · §69 1,000,000 · 결정 9,000,000 (종전 27,000,000)", () => {
    const r = calcInheritanceTax(mk([CH, CORP], [cash("a", "ch", 200_000_000)], gifts, "2015-12-31"));
    expect(r.corporateExemption?.amount).toBe(20_000_000);
    expect(r.creditDetail!.filingCredit).toBe(1_000_000);
    expect(r.finalTax).toBe(9_000_000);
  });

  it("2016-01-01 개시: 공제 없음 · 결정 27,000,000", () => {
    const r = calcInheritanceTax(mk([CH, CORP], [cash("a", "ch", 200_000_000)], gifts, "2016-01-01"));
    expect(r.corporateExemption).toBeUndefined();
    expect(r.finalTax).toBe(27_000_000);
  });
});
