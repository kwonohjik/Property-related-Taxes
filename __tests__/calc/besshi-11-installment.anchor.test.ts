/**
 * 별지 제11호서식 연부연납 허가신청서 어댑터
 * 계획: docs/00-pm/inheritance-buppyo-3-2-and-attached-forms.plan.md §4
 */
import { describe, it, expect } from "vitest";
import { buildBesshi11Data, type BuildBesshi11Params } from "@/lib/calc/besshi-11-installment-data";
import { calcInheritanceTax } from "@/lib/tax-engine/inheritance-tax";
import type { EstateItem, Heir, InheritanceTaxInput } from "@/lib/tax-engine/types/inheritance-gift.types";

const DEATH = "2026-02-10";
const HEIRS: Heir[] = [
  { id: "c1", relation: "child", name: "일", residentNumber: "730101-1234567", birthDate: "1973-01-01", isHeir: true },
  { id: "c2", relation: "child", name: "이", birthDate: "1975-01-01", isHeir: true },
];
const ITEMS: EstateItem[] = [
  { id: "a", category: "real_estate_land", name: "토지", marketValue: 3_000_000_000, heirAllocations: [{ heirId: "c1", amount: 1_500_000_000 }, { heirId: "c2", amount: 1_500_000_000 }] },
];
const result = calcInheritanceTax({
  decedentType: "resident", deathDate: DEATH, funeralExpense: 0, funeralIncludesBongan: false, debts: 0,
  estateItems: ITEMS, preGiftsWithin10Years: [], heirs: HEIRS,
  deductionInput: { heirs: HEIRS, deathDate: DEATH }, creditInput: { isFiledOnTime: true },
} as InheritanceTaxInput);

const params = (extra: Partial<BuildBesshi11Params> = {}): BuildBesshi11Params => ({
  enabled: true, years: "5", futureRate: "3.1", deathDate: DEATH, result, heirs: HEIRS, decedentName: "피상", ...extra,
});

describe("별지 11호", () => {
  it("⑨ = ⑩ + ⑪, 회차별 세액 = 원금 + 가산금, 신청인·서명 줄", () => {
    const d = buildBesshi11Data(params())!;
    expect(d.totalPayable).toBe(result.finalTax);
    expect(d.firstPayment + d.deferred).toBe(d.totalPayable);
    expect(d.rounds.map((r) => r.no)).toEqual([1, 2, 3, 4, 5]);
    expect(d.rounds[0].dueDate).toBe("2027-08-31");
    expect(d.rounds[0].total).toBeGreaterThan(d.deferred / 5);
    expect([d.filingDeadline, d.applicantName, d.applicantResidentNumber]).toEqual(["2026-08-31", "일", "730101-1234567"]);
    expect(d.signers).toEqual(["일", "이"]);
    expect([d.hasFamilyBusinessPortion, d.hasGeneralPortion, d.attachment]).toEqual([false, true, null]);
  });

  it("상속인이 아닌 수유자는 서명 줄에 없다", () => {
    const heirs: Heir[] = [...HEIRS, { id: "x", relation: "other", name: "타인", isHeir: false }];
    expect(buildBesshi11Data(params({ heirs }))!.signers).toEqual(["일", "이"]);
  });

  it("신청하지 않았거나 2천만원 이하이면 서식이 없다", () => {
    expect(buildBesshi11Data(params({ enabled: false }))).toBeNull();
    expect(buildBesshi11Data(params({ result: { ...result, finalTax: 20_000_000 } }))).toBeNull();
  });

  it("가업상속재산분이 있으면 부표 — ⑪ = ⑧ × (가액 − ⑩) ÷ (⑨ − ⑩)", () => {
    const d = buildBesshi11Data(
      params({ familyBusiness: { mode: "straight20", basis: "requirements", businessValue: 1_000_000_000, unmetRequirements: [] } }),
    )!;
    expect(d.attachment).toMatchObject({ payableTax: result.finalTax, grossEstate: 3_000_000_000, deduction: 0 });
    expect(d.attachment!.installmentTax).toBe(Math.floor(result.finalTax / 3));
    expect([d.hasFamilyBusinessPortion, d.hasGeneralPortion]).toEqual([true, true]);
  });
});
