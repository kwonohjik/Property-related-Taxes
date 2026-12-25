/**
 * Anchor — 배우자 실제 상속액을 비웠을 때의 기본값 (상증법 §19①)
 *
 * 법정상속분 한도 (A − B + C) × D − E 에는 추정상속재산(§15)·상속인 사전증여(§13)가 들어가지만,
 * 「실제 상속받은 금액」에는 들어가지 않는다(재정경제부 재산세제과-566, 2007.5.15. · 집행기준 19-17-1).
 *   기본값 = max(0, 상속재산 − 상속인 외 유증 − 공과금·채무(장례비 제외) − 비과세) × 배우자 법정상속분(포기자 제외)
 *
 * 계획서: docs/00-pm/inheritance-presumed-only-estate.plan.md §2·§4
 */
import { describe, it, expect } from "vitest";
import { calcInheritanceTax } from "@/lib/tax-engine/inheritance-tax";
import type { InheritanceTaxInput, Heir, PresumedInheritanceItem } from "@/lib/tax-engine/types/inheritance-gift.types";

const E = 100_000_000;
const spouse: Heir = { id: "sp", relation: "spouse", name: "배우자", isHeir: true };
const child = (n: number, over: Partial<Heir> = {}): Heir => ({
  id: `c${n}`,
  relation: "child",
  name: `자녀${n}`,
  isHeir: true,
  birthDate: "1980-01-01",
  ...over,
});

const cash = (amount: number) =>
  ({ id: "e", category: "cash", name: "현금", marketValue: amount }) as InheritanceTaxInput["estateItems"][number];
/** 1년 이내 처분액 gross, 용도 입증 0 → 추정상속재산 = gross − min(gross × 20%, 2억) */
const presumed = (gross: number): PresumedInheritanceItem =>
  ({ id: "p1", category: "real_estate", amountWithin1Y: gross, amountWithin2Y: 0, verifiedUseAmount: 0 });

function run(
  over: Partial<Omit<InheritanceTaxInput, "deductionInput">>,
  deduction: Partial<InheritanceTaxInput["deductionInput"]> = {},
) {
  const heirs = over.heirs ?? [spouse, child(1)];
  return calcInheritanceTax({
    decedentType: "resident",
    deathDate: "2024-05-10",
    estateItems: [],
    funeralExpense: 0,
    funeralIncludesBongan: false,
    debts: 0,
    debtItems: [],
    preGiftsWithin10Years: [],
    creditInput: { priorGifts: [], isFiledOnTime: true },
    isGenerationSkip: false,
    ...over,
    heirs,
    deductionInput: { heirs, ...deduction },
  } as unknown as InheritanceTaxInput);
}

describe("배우자 실제 상속액 빈칸 — 추정상속재산·사전증여를 넣지 않는다", () => {
  it("[S1] 추정상속재산 28억만 → 실제 상속액 0 → 최소 5억", () => {
    const r = run({ presumedItems: [presumed(30 * E)] });
    const d = r.deductionDetail.spouseDeductionDetail!;
    expect(d.legalShareTable?.legalShare).toBe(1_680_000_000); // 한도에는 추정상속재산이 들어간다
    expect(d.actualAmountCapped).toBe(0);
    expect(r.deductionDetail.spouseDeduction).toBe(5 * E);
    expect(r.finalTax).toBe(541_260_000);
  });

  it("[S2] 현금 20억 + 추정 10억 → 한도 18억, 실제 12억", () => {
    const r = run({ estateItems: [cash(20 * E)], presumedItems: [presumed(12 * E)] });
    const d = r.deductionDetail.spouseDeductionDetail!;
    expect(d.legalShareCapped).toBe(18 * E);
    expect(d.actualAmountCapped).toBe(12 * E);
    expect(r.deductionDetail.spouseDeduction).toBe(12 * E);
    expect(r.finalTax).toBe(347_260_000);
  });

  it("[S3] 현금 20억 + 자녀 사전증여 5억 → 한도 15억, 실제 12억", () => {
    const r = run({
      estateItems: [cash(20 * E)],
      preGiftsWithin10Years: [
        { giftDate: "2020-05-01", isHeir: true, giftAmount: 5 * E, giftTaxBase: 4.5 * E, giftTaxPaid: 0, doneeId: "c1", doneeRelation: "lineal_descendant", beneficiaryType: "heir" },
      ] as InheritanceTaxInput["preGiftsWithin10Years"],
    });
    expect(r.deductionDetail.spouseDeductionDetail!.legalShareCapped).toBe(15 * E);
    expect(r.deductionDetail.spouseDeduction).toBe(12 * E);
    expect(r.finalTax).toBe(173_145_000);
  });

  it("[S4] 추정상속재산·사전증여가 없으면 종전과 같다", () => {
    expect(run({ estateItems: [cash(20 * E)] }).finalTax).toBe(47_530_000);
    expect(run({ estateItems: [cash(20 * E)], debts: 5 * E }).finalTax).toBe(9_215_000);
  });

  it("[S4-2] 상속인 외 유증·채무는 기본값에서도 뺀다 — (25억 − 5억 − 5억) × 3/5 = 9억", () => {
    const heirs: Heir[] = [spouse, child(1), { id: "lg", relation: "legatee", name: "수유자" } as Heir];
    const r = run({
      heirs,
      estateItems: [cash(20 * E), { ...cash(5 * E), id: "to-legatee", heirAllocations: [{ heirId: "lg", amount: 5 * E }] }],
      debts: 5 * E,
      presumedItems: [presumed(12 * E)],
    });
    expect(r.deductionDetail.spouseDeductionDetail!.legalShareCapped).toBe(15 * E);
    expect(r.deductionDetail.spouseDeduction).toBe(9 * E);
  });

  it("[S5] 직접 입력이 우선한다 — 0이면 5억, 18억이면 18억", () => {
    const base = { estateItems: [cash(20 * E)], presumedItems: [presumed(12 * E)] };
    expect(run(base, { spouseActualAmount: 0 }).deductionDetail.spouseDeduction).toBe(5 * E);
    const direct = run(base, { spouseActualAmount: 18 * E });
    expect(direct.deductionDetail.spouseDeduction).toBe(18 * E);
    expect(direct.deductionDetail.spouseDeductionDetail!.defaultActualAmountTable).toBeUndefined();
  });

  it("[S6] 배우자 사전증여 — 한도에서만 과세표준을 빼고 기본값에서는 빼지 않는다", () => {
    const r = run({
      estateItems: [cash(20 * E)],
      preGiftsWithin10Years: [
        { giftDate: "2020-05-01", isHeir: true, giftAmount: 8 * E, giftTaxBase: 2 * E, giftTaxPaid: 0, doneeId: "sp", doneeRelation: "spouse", beneficiaryType: "heir" },
      ] as InheritanceTaxInput["preGiftsWithin10Years"],
    });
    expect(r.deductionDetail.spouseDeductionDetail!.legalShareCapped).toBe(1_480_000_000); // 28억 × 3/5 − 2억
    expect(r.deductionDetail.spouseDeduction).toBe(12 * E);
  });

  it("[S7] 자녀 1명 상속포기 — 기본값은 포기자 제외(3/5), 한도는 포기 전(3/7)", () => {
    const r = run({
      heirs: [spouse, child(1), child(2, { isHeir: false })],
      estateItems: [cash(20 * E)],
      presumedItems: [presumed(12 * E)],
    });
    const d = r.deductionDetail.spouseDeductionDetail!;
    expect(d.legalShareCapped).toBe(1_285_714_285); // 30억 × 3/7
    expect(d.actualAmountCapped).toBe(12 * E); // 20억 × 3/5
    expect(r.deductionDetail.spouseDeduction).toBe(12 * E);
  });

  it("[S8] 중견기업 200% 판정도 본 계산과 같은 기본값을 쓴다", () => {
    const base: Parameters<typeof run>[0] = {
      estateItems: [
        cash(20 * E),
        { id: "fb", category: "unlisted_stock", name: "가업 법인주식", marketValue: 10 * E, familyBusinessCategory: "corporate_stock", isFamilyBusinessAsset: true },
      ] as InheritanceTaxInput["estateItems"],
      presumedItems: [presumed(12 * E)],
    };
    const familyBusiness = {
      heirId: "c1",
      businessType: "corporate", operatingYears: 20, enterpriseSize: "medium", averageRevenue3Y: 400_000_000_000,
      isEligibleIndustry: true, decedentMajorShareholdingMet: true, isListedOnExchange: false,
      decedentCEORequirementMet: true, heirIsAdult: true, heirTwoYearEngagement: true,
      heirOfficerByFilingDeadline: true, heirCEOWithinTwoYears: true, unrelatedAssetsAcknowledged: true,
      postManagementAcknowledged: true, heirOtherEstateValue: 1 * E, heirDebt: 0,
    } as InheritanceTaxInput["deductionInput"]["familyBusiness"];
    const blank = run(base, { familyBusiness });
    const explicit = run(base, { familyBusiness, spouseActualAmount: 18 * E }); // 30억 × 3/5
    expect(blank.deductionDetail.spouseDeduction).toBe(18 * E);
    expect(blank.deductionDetail.familyBusinessDetail!.mediumGuard!.taxIfNoFBD).toBeGreaterThan(0);
    expect(blank.deductionDetail.familyBusinessDetail!.mediumGuard).toEqual(explicit.deductionDetail.familyBusinessDetail!.mediumGuard);
    expect(blank.finalTax).toBe(explicit.finalTax);
  });

  it("[S9] 법정상속분을 직접 입력해도 실제 상속액 기본값은 상속재산에서 구한다", () => {
    const r = run(
      { estateItems: [cash(20 * E)], presumedItems: [presumed(12 * E)] },
      { spouseLegalShareOverride: 20 * E },
    );
    expect(r.deductionDetail.spouseDeduction).toBe(12 * E);
  });

  it("[S10] 근거 표 — 나눈 것이 없을 때만 기본값 산출 내역을 싣고, 나눈 것이 있으면 협의분할 산출표를 싣는다", () => {
    const r = run({ estateItems: [cash(20 * E)], debts: 5 * E, presumedItems: [presumed(12 * E)] });
    expect(r.deductionDetail.spouseDeductionDetail!.defaultActualAmountTable).toEqual({
      estateValue: 20 * E,
      legateeNonHeirDeducted: 0,
      debtDeducted: 5 * E,
      exemptDeducted: 0,
      base: 15 * E,
      spouseRatio: 0.6,
      actualAmount: 9 * E,
    });
    const partial = run({
      estateItems: [cash(20 * E), { ...cash(5 * E), id: "e2", heirAllocations: [{ heirId: "c1", amount: 5 * E }] }],
    });
    const d = partial.deductionDetail.spouseDeductionDetail!;
    expect(d.defaultActualAmountTable).toBeUndefined();
    expect(d.actualAmountTable!.actualAmount).toBe(12 * E); // 자녀가 받은 5억은 빼고 나누지 않은 20억 × 3/5
  });
});
