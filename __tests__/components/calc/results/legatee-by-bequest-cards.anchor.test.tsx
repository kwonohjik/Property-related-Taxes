/**
 * 유증도 받은 영리법인의 사전증여(세액공제 리뷰 Q-3 · N-13) — 결과 카드의 산식·금액이 집계표와 맞는지.
 */
import { describe, it, expect } from "vitest";
import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { calcInheritanceTax } from "@/lib/tax-engine/inheritance-tax";
import type { Heir, InheritanceTaxInput } from "@/lib/tax-engine/types/inheritance-gift.types";
import { InheritanceTaxSummaryCard } from "@/components/calc/results/inheritance/InheritanceTaxSummaryCard";
import { CorporateExemptionSection } from "@/components/calc/results/CorporateExemptionSection";
import { ComputedTaxDetailCard } from "@/components/calc/results/allocation-breakdown/ComputedTaxDetailCard";
import { CorporateGiftCreditDetailCard } from "@/components/calc/results/allocation-breakdown/CorporateGiftCreditDetailCard";
import { TaxBaseShareDetailCard } from "@/components/calc/results/allocation-breakdown/TaxBaseShareDetailCard";

// eslint-disable-next-line @typescript-eslint/no-explicit-any
const show = (c: any, props: any) =>
  renderToStaticMarkup(createElement(c, props)).replace(/<[^>]+>/g, " ").replace(/\s+/g, " ").trim();
const won = (n: number) => n.toLocaleString("ko-KR");
const heirs = [
  { id: "gap", relation: "child", name: "갑", birthDate: "1970-01-01" },
  { id: "z", relation: "corporate", name: "법인z", isHeir: false, isForProfit: true },
] as unknown as Heir[];
const land = (to: string, v: number) => ({ id: `e-${to}`, category: "real_estate_land", name: to, marketValue: v, heirAllocations: [{ heirId: to, amount: v }] });
const gift = { giftDate: "2024-02-01", giftAmount: 3e8, giftTaxBase: 3e8, giftTaxPaid: 0, isHeir: false, doneeId: "z", beneficiaryType: "corporate", corporateGiftComputedTax: 5e7 };
const result = calcInheritanceTax({
  decedentType: "resident", deathDate: "2026-08-01", estateItems: [land("gap", 15e8), land("z", 5e8)], funeralExpense: 0, funeralIncludesBongan: false,
  debts: 0, preGiftsWithin10Years: [gift], heirs, deductionInput: { heirs }, creditInput: { priorGifts: [gift], isFiledOnTime: true },
} as unknown as InheritanceTaxInput);
const a = result.heirAllocationResult!;
const z = a.perHeir.z;

describe("유증도 받은 영리법인의 사전증여 — 결과 카드", () => {
  it("산출세액 카드: 배부대상에서 그 공제를 빼지 않고, 법인 ⑪을 유증분 + 사전증여분으로 나눠 적는다", () => {
    const s = show(ComputedTaxDetailCard, { result, heirs });
    expect(a.distributableTax).toBe(result.computedTax);
    expect(s).toContain(`배부대상 산출세액 = ⑦ ${won(a.distributableTax)}`);
    expect(s).not.toContain("영리법인 사전증여 증여세액공제");
    expect(s).toContain(`(영리법인 유증분·사전증여분) ${won(z.computedTaxShare)}`);
    expect(s).toContain(`유증분 ${won(z.corporateBequestExemption!)}`);
    expect(s).toContain(`사전증여분 ${won(z.corporateLegateeGiftTaxShare!)}`);
  });

  it("⑩ 카드: 한도 산식이 배부대상 산출세액 × 증여 과세표준 ÷ ⑪ 배부 분모이고, 넘는 금액을 확인 필요로 적는다", () => {
    const s = show(CorporateGiftCreditDetailCard, { result, heirs });
    expect(s).toContain(`배부대상 산출세액 ${won(a.distributableTax)}`);
    expect(s).toContain(`⑪ 배부 분모 ${won(a.computedTaxShareDenominator)}`);
    expect(s).toMatch(new RegExp(`확인 필요\\) ${won(z.corporateLegateeGiftExcess!)}`));
    expect(s).toContain(`ⓒ 공제할 증여세액 = ⓐ와 ⓑ 중 작은 금액 ${won(5e7)}`);
  });

  it("⑥ 카드: ⑪ 배부 분모에 사전증여분이 들어 있음을 적는다", () => {
    expect(show(TaxBaseShareDetailCard, { result, heirs })).toContain("유증받은 영리법인의 사전증여분 포함");
  });

  it("과세 요약: 유증분 면제와 넘는 금액을 따로 적고 줄의 합이 결정세액이다", () => {
    const s = show(InheritanceTaxSummaryCard, { result });
    expect(s).toMatch(new RegExp(`영리법인 면제 \\([^)]*\\) - ${won(z.corporateBequestExemption!)}`));
    expect(s).toContain(`증여세액공제를 넘는 금액 (납부의무 없음 · 확인 필요) - ${won(z.corporateLegateeGiftExcess!)}`);
    expect(result.computedTax - 5e7 - z.corporateBequestExemption! - z.corporateLegateeGiftExcess! - result.totalTaxCredit).toBe(result.finalTax);
    expect(show(CorporateExemptionSection, { corporateExemption: result.corporateExemption, deathDate: "2026-08-01" })).toContain("사전증여 공제(§28) · 유증 면제");
  });
});

describe("산출세액 카드 — 배부대상에서 실제로 뺀 공제만 적는다", () => {
  it("유증 없이 사전증여만 받은 영리법인 — 그 §28 공제 금액을 적고 ⑦ − 공제 = 배부대상", () => {
    const r = calcInheritanceTax({
      decedentType: "resident", deathDate: "2026-08-01", estateItems: [land("gap", 20e8)], funeralExpense: 0, funeralIncludesBongan: false,
      debts: 0, preGiftsWithin10Years: [gift], heirs, deductionInput: { heirs }, creditInput: { priorGifts: [gift], isFiledOnTime: true },
    } as unknown as InheritanceTaxInput);
    const credit = r.corporateExemption!.priorGiftCreditAmount!;
    expect(credit).toBeGreaterThan(0);
    expect(show(ComputedTaxDetailCard, { result: r, heirs })).toContain(
      `배부대상 산출세액 = ⑦ − 영리법인 사전증여 증여세액공제 ${won(credit)} ${won(r.computedTax - credit)}`,
    );
  });
});
