/**
 * 가업상속공제 수정 anchor — 결정세액까지 (N-16·N-19·N-22·N-65·N-68·N-79·N-136)
 * 계획서: docs/00-pm/inheritance-family-business-bundle-fix.plan.md
 */
import { describe, expect, it } from "vitest";

import { deriveFBDecedentCEO } from "@/lib/tax-engine/deductions/family-business";
import { calcInheritanceTax } from "@/lib/tax-engine/inheritance-tax";
import type { DebtItem, EstateItem, FamilyBusinessInheritanceInput, Heir, InheritanceDeductionInput, InheritanceTaxInput, PriorGift } from "@/lib/tax-engine/types/inheritance-gift.types";
import { FB_ADDITIONAL_MET } from "@/__tests__/_helpers/fb-additional-met";

const E = 100_000_000;
const child = (id: string): Heir => ({ id, relation: "child", name: id, birthDate: "1980-01-01", isHeir: true });
const A = child("A");
const B = child("B");
const S: Heir = { id: "S", relation: "spouse", name: "S", birthDate: "1950-01-01", isHeir: true };

type Split = Record<string, number>;
const alloc = (s?: Split) => (s ? { heirAllocations: Object.entries(s).map(([heirId, amount]) => ({ heirId, amount })) } : {});
const stock = (value: number, s?: Split, over: Partial<EstateItem> = {}): EstateItem =>
  ({ id: "주식", category: "unlisted_stock", name: "가업주식", marketValue: value, familyBusinessCategory: "corporate_stock", ...alloc(s), ...over }) as EstateItem;
const cash = (value: number, s?: Split): EstateItem => ({ id: "현금", category: "cash", name: "현금", marketValue: value, ...alloc(s) }) as EstateItem;
const gift = (doneeId: string, amount: number): PriorGift =>
  ({ id: `증여-${doneeId}`, giftDate: "2020-06-01", giftAmount: amount, isHeir: true, beneficiaryType: "heir", doneeId, doneeRelation: "lineal_descendant", giftTaxPaid: 620_000_000, giftTaxBase: amount - 0.5 * E }) as PriorGift;

const FB = (over: Partial<FamilyBusinessInheritanceInput> = {}): FamilyBusinessInheritanceInput => ({
  businessType: "corporate", operatingYears: 25, enterpriseSize: "sme", totalAssets: 1000 * E, isEligibleIndustry: true,
  decedentMajorShareholdingMet: true, decedentCEORequirementMet: true, heirIsAdult: true, heirTwoYearEngagement: true,
  heirOfficerByFilingDeadline: true, heirCEOWithinTwoYears: true, unrelatedAssetsAcknowledged: true, postManagementAcknowledged: true,
  heirId: "A", ...over,
});
const MEDIUM: Partial<FamilyBusinessInheritanceInput> = { enterpriseSize: "medium", totalAssets: undefined, averageRevenue3Y: 4000 * E };

function run(o: { heirs?: Heir[]; items: EstateItem[]; fb?: Partial<FamilyBusinessInheritanceInput>; death?: string; di?: Partial<InheritanceDeductionInput>; gifts?: PriorGift[]; debts?: DebtItem[]; over?: Partial<InheritanceTaxInput> }) {
  const heirs = o.heirs ?? [A, B];
  return calcInheritanceTax({
    decedentType: "resident", deathDate: o.death ?? "2026-06-01", estateItems: o.items, heirs, funeralExpense: 0, funeralIncludesBongan: false,
    debts: 0, debtItems: o.debts ?? [], preGiftsWithin10Years: o.gifts ?? [],
    deductionInput: { heirs, familyBusiness: FB(o.fb), ...o.di },
    creditInput: { isFiledOnTime: true, priorGifts: o.gifts ?? [] }, ...o.over,
  } as InheritanceTaxInput);
}
const pair = (r: ReturnType<typeof run>) => [r.deductionDetail.familyBusinessDeduction, r.finalTax];
const detail = (r: ReturnType<typeof run>) => r.deductionDetail.familyBusinessDetail!;

describe("가업상속인이 받은 몫 (N-16 · 상증령 §15⑤)", () => {
  const cashB = cash(20 * E, { B: 20 * E });

  it.each([
    ["A가 전부", { A: 200 * E }, 200 * E, 424_860_000],
    ["반씩", { A: 100 * E, B: 100 * E }, 100 * E, 5_128_875_000],
    ["A가 받지 않음", { A: 0, B: 200 * E }, 0, 9_978_875_000],
    ["나누지 않음 → 법정상속분 (사용자 결정)", undefined, 100 * E, 5_128_875_000],
  ] as const)("%s", (_t, split, deduction, tax) => {
    expect(pair(run({ items: [stock(200 * E, split), cashB] }))).toEqual([deduction, tax]);
  });

  it("받은 것이 없으면 사유를 적고, 나누지 않았으면 기준을 알린다", () => {
    expect(detail(run({ items: [stock(200 * E, { B: 200 * E }), cashB] })).ineligibleReasons).toEqual(["heir_received_nothing"]);
    const undivided = run({ items: [stock(200 * E), cashB] });
    expect(undivided.warnings.join()).toContain("가업상속인의 법정상속분만 가업상속 재산가액에 넣었습니다(전체 20,000,000,000원 중 10,000,000,000원)");
    expect(run({ items: [stock(200 * E, { A: 100 * E, B: 100 * E }), cashB] }).warnings.join()).not.toContain("법정상속분만");
    expect(run({ heirs: [A], items: [stock(200 * E)] }).warnings.join()).not.toContain("법정상속분만");
  });

  it("사업무관자산·담보채무를 뺀 가액을 받은 비율로 나눈다", () => {
    const nonBusiness = { corporateTotalAssets: 100 * E, corporateNonBusinessAssets: { nonBusinessLand: 40 * E } } as Partial<EstateItem>;
    expect(run({ items: [stock(100 * E, { A: 50 * E, B: 50 * E }, nonBusiness), cashB] }).deductionDetail.familyBusinessDeduction).toBe(30 * E);
    const factory = { id: "공장", category: "real_estate_building", name: "공장", marketValue: 50 * E, mortgageAmount: 30 * E, familyBusinessCategory: "business_real_estate", ...alloc({ A: 25 * E, B: 25 * E }) } as EstateItem;
    expect(run({ items: [factory, cashB], fb: { businessType: "individual" } }).deductionDetail.familyBusinessDeduction).toBe(10 * E);
  });

  it("공동 가업상속인은 각자 받은 몫을 더한다 — 상속인이 아닌 사람은 넣지 않는다", () => {
    const items = [stock(200 * E, { A: 120 * E, B: 80 * E }), cashB];
    expect(pair(run({ items, fb: { coHeirIds: ["B"] } }))).toEqual([200 * E, 424_860_000]);
    expect(run({ items }).deductionDetail.familyBusinessDeduction).toBe(120 * E);
    expect(run({ items, fb: { coHeirIds: ["없는사람", "A"] } }).deductionDetail.familyBusinessDeduction).toBe(120 * E);
  });

  it("2016.2.5. 전 상속은 한 사람이 전부 받아야 한다 — 당일부터 받은 몫", () => {
    const half = { A: 100 * E, B: 100 * E };
    const at = (death: string, split: Split | undefined, fb = {}) => run({ death, items: [stock(200 * E, split), cashB], fb });
    expect(detail(at("2016-02-04", half)).ineligibleReasons).toEqual(["heir_not_sole_successor"]);
    expect(at("2016-02-04", half).deductionDetail.familyBusinessDeduction).toBe(0);
    expect(at("2016-02-04", half, { coHeirIds: ["B"] }).deductionDetail.familyBusinessDeduction).toBe(0);
    expect(at("2016-02-04", { A: 200 * E }).deductionDetail.familyBusinessDeduction).toBe(200 * E);
    expect(at("2016-02-05", half).deductionDetail.familyBusinessDeduction).toBe(100 * E);
  });

  it("가업상속인을 고르지 않으면 공제하지 않는다 — 상속인이 한 명이면 자동", () => {
    const items = [stock(200 * E, { A: 100 * E, B: 100 * E }), cashB];
    expect(detail(run({ items, fb: { heirId: undefined } })).ineligibleReasons).toEqual(["heir_not_designated"]);
    expect(run({ heirs: [A], items: [stock(200 * E)], fb: { heirId: undefined } }).deductionDetail.familyBusinessDeduction).toBe(200 * E);
  });

  it("직접 입력한 가액은 그대로 쓰되 받은 몫보다 크면 알린다", () => {
    const items = [stock(200 * E, { A: 100 * E, B: 100 * E }), cashB];
    const over = run({ items, di: { familyBusinessValue: 150 * E } });
    expect(over.deductionDetail.familyBusinessDeduction).toBe(150 * E);
    expect(over.warnings.join()).toContain("가업상속인이 받은 몫 10,000,000,000원보다 큽니다");
    expect(run({ items, di: { familyBusinessValue: 100 * E } }).warnings.join()).not.toContain("보다 큽니다");
  });
});

describe("추가 가업 (N-19 · 상증령 §15④)", () => {
  const main = stock(100 * E, undefined, { id: "가주식" });
  const second = stock(50 * E, undefined, { id: "나주식" });
  const items = [main, second, cash(30 * E)];
  const fb = (extra: object) => ({ operatingYears: 30, additionalFamilyBusinesses: [{ ...FB_ADDITIONAL_MET, operatingYears: 12, businessValue: 0, ...extra }] });

  it("연결한 자산은 추가 가업으로 옮겨 한 번만 센다 → 150억 · 812,860,000", () => {
    const r = run({ heirs: [A], items, fb: fb({ estateItemIds: ["나주식"] }) });
    expect(pair(r)).toEqual([150 * E, 812_860_000]);
    expect(detail(r).multipleBusinessDetail!.lineItems.map((l) => [l.operatingYears, l.value])).toEqual([[30, 100 * E], [12, 50 * E]]);
  });
  it("연결한 자산도 가업상속인이 받은 몫만", () => {
    const split = [main, { ...second, ...alloc({ A: 10 * E, B: 40 * E }) } as EstateItem, cash(30 * E)].map((i) => (i.id === "가주식" ? ({ ...i, ...alloc({ A: 100 * E }) } as EstateItem) : i));
    expect(run({ items: split, fb: fb({ estateItemIds: ["나주식"] }) }).deductionDetail.familyBusinessDeduction).toBe(110 * E);
  });
});

describe("중견기업 200% 판정 (N-22 · N-65 · 상증령 §15⑥⑦)", () => {
  const guard = (r: ReturnType<typeof run>) => detail(r).mediumGuard!;

  it("비교 세액 = 가업공제 없이 돌린 배부표의 그 상속인 산출세액 몫", () => {
    const cases = [
      { heirs: [A, B], items: [stock(10 * E, { A: 10 * E }), cash(60 * E, { B: 60 * E })] },
      { heirs: [S, A], items: [stock(20 * E), cash(40 * E)], gifts: [gift("A", 10 * E)] },
      { heirs: [S, A, B], items: [stock(20 * E, { A: 5 * E, B: 15 * E }), cash(30 * E, { A: 20 * E, B: 10 * E })], over: { appraisalFee: { unlistedStockAppraisalFees: [10_000_000] } } },
    ];
    let compared = 0;
    for (const c of cases) {
      const r = run({ ...c, fb: MEDIUM });
      const without = run({ ...c, di: { familyBusiness: undefined } });
      const row = without.heirAllocationResult?.perHeir.A;
      if (row) compared++;
      if (row) expect(guard(r).taxIfNoFBD).toBe(row.computedTaxShare);
      expect(guard(r).cap200pct).toBe(guard(r).taxIfNoFBD * 2);
    }
    expect(compared).toBe(3);
  });

  it("다른 상속인이 받은 가업재산은 이 사람의 부담분·가업외 재산에 들지 않는다", () => {
    // 가업 20억을 A 5억 · B 15억, 현금 A 20억 · B 10억 → 가업외 20억 > 893,750,000 × 2 → 배제
    const r = run({ items: [stock(20 * E, { A: 5 * E, B: 15 * E }), cash(30 * E, { A: 20 * E, B: 10 * E })], fb: MEDIUM });
    expect(guard(r)).toMatchObject({ taxIfNoFBD: 893_750_000, otherEstateNet: 20 * E, exceeded: true, heirId: "A" });
    expect(pair(r)).toEqual([0, 1_733_875_000]);
  });

  it("추가 가업 몫까지 가업상속 재산가액으로 뺀다 → 적용 30억 · 1,248,875,000", () => {
    const r = run({
      heirs: [A], items: [stock(10 * E, undefined, { id: "가주식" }), stock(20 * E, undefined, { id: "나주식" }), cash(40 * E)],
      fb: { ...MEDIUM, additionalFamilyBusinesses: [{ ...FB_ADDITIONAL_MET, operatingYears: 12, businessValue: 0, estateItemIds: ["나주식"] }] },
    });
    expect(guard(r)).toMatchObject({ otherEstateNet: 40 * E, exceeded: false });
    expect(pair(r)).toEqual([30 * E, 1_248_875_000]);
  });

  it("담보채무는 한 번만, 사업무관자산 몫은 가업외에 남는다 (칸을 비워도 판정한다)", () => {
    const factory = { id: "공장", category: "real_estate_building", name: "공장", marketValue: 50 * E, mortgageAmount: 30 * E, familyBusinessCategory: "business_real_estate", ...alloc({ A: 50 * E }) } as EstateItem;
    const debt = { id: "채무", category: "financial", name: "은행", amount: 30 * E, ...alloc({ A: 30 * E }) } as DebtItem;
    const secured = run({ heirs: [S, A], items: [factory, cash(40 * E, { A: 10 * E, S: 30 * E })], debts: [debt], fb: { ...MEDIUM, businessType: "individual" } });
    expect(guard(secured).otherEstateNet).toBe(10 * E);

    const nonBusiness = { corporateTotalAssets: 100 * E, corporateNonBusinessAssets: { nonBusinessLand: 60 * E } } as Partial<EstateItem>;
    const mixed = run({ heirs: [S, A], items: [stock(40 * E, { A: 40 * E }, nonBusiness), cash(35 * E, { A: 5 * E, S: 30 * E })], fb: MEDIUM });
    expect(guard(mixed).otherEstateNet).toBe(29 * E); // 5억 + 사업무관자산 몫 24억
    expect(guard(mixed)).toMatchObject({ exceeded: true, differsWithoutNonBusiness: true });
    expect(mixed.warnings.join()).toContain("사업무관자산 몫을 가업상속재산 외의 상속재산에 넣었습니다");
  });

  it("직접 입력하면 그 금액으로, 0도 0원으로 판정한다", () => {
    const items = [stock(10 * E, { A: 10 * E }), cash(130 * E, { A: 100 * E, B: 30 * E })];
    expect(guard(run({ items, fb: MEDIUM }))).toMatchObject({ otherEstateNet: 100 * E, exceeded: true });
    expect(guard(run({ items, fb: { ...MEDIUM, heirOtherEstateValue: 0 } }))).toMatchObject({ otherEstateNet: 0, exceeded: false, typedOtherEstate: true });
    expect(guard(run({ items, fb: { ...MEDIUM, heirOtherEstateValue: 30 * E, heirDebt: 10 * E } })).otherEstateNet).toBe(20 * E);
  });

  it("본인 사전증여 — 증여세액공제 전 금액으로 비교하고, 뺀 뒤에 갈리면 알린다 (사용자 결정)", () => {
    const r = run({ items: [stock(10 * E, { A: 10 * E }), cash(60 * E, { B: 60 * E })], gifts: [gift("A", 20 * E)], fb: MEDIUM });
    expect(guard(r)).toMatchObject({ otherEstateNet: 20 * E, exceeded: false, differsAfterGiftCredit: true });
    expect(r.deductionDetail.familyBusinessDeduction).toBe(10 * E);
    expect(r.warnings.join()).toContain("증여세액공제를 빼기 전 금액으로 보았습니다");
  });

  it("공동 가업상속인 중 넘은 사람의 몫만 뺀다 (법 §18의2②)", () => {
    const items = [stock(10 * E, { A: 5 * E, B: 5 * E }), cash(20 * E, { B: 20 * E })];
    const r = run({ items, fb: { ...MEDIUM, coHeirIds: ["B"] } });
    expect(detail(r).mediumGuards!.map((g) => [g.heirId, g.exceeded])).toEqual([["A", false], ["B", true]]);
    expect(r.deductionDetail.familyBusinessDeduction).toBe(5 * E);
    expect(r.warnings.join()).toContain("B — 가업상속재산 외의 상속재산이 부담 상속세의 200%를 넘어");
  });
});

describe("대표이사 재직 (N-79 · N-136 · N-68 · 상증령 §15③1호나목)", () => {
  const ceo = (periods: [string, string][], opening: string, death: string) =>
    deriveFBDecedentCEO(periods.map(([startDate, endDate]) => ({ startDate, endDate })), opening, death);

  it.each([
    ["정확히 5년(퇴임일까지 센다)", [["2014-06-01", "2019-05-31"]], "2024-06-01", true],
    ["하루 모자람", [["2014-06-02", "2019-05-31"]], "2024-06-01", false],
    ["윤일이 든 5년에서 하루 모자람", [["2015-06-02", "2020-05-31"]], "2025-06-01", false],
    ["3년 + 2년", [["2015-01-01", "2017-12-31"], ["2019-01-01", "2020-12-31"]], "2024-06-01", true],
    ["2년 6개월씩 두 번", [["2014-09-01", "2017-02-28"], ["2018-09-01", "2021-02-28"]], "2024-06-01", true],
    ["같은 것에서 하루 모자람", [["2014-09-01", "2017-02-28"], ["2018-09-02", "2021-02-28"]], "2024-06-01", false],
    ["같은 4년을 두 줄로", [["2016-06-01", "2020-05-31"], ["2016-06-01", "2020-05-31"]], "2024-06-01", false],
    ["겹친 구간", [["2014-06-01", "2018-05-31"], ["2016-06-01", "2019-05-31"]], "2024-06-01", true],
  ] as const)("10년 중 5년 — %s", (_t, periods, death, met) => {
    expect(ceo(periods.map((p) => [...p] as [string, string]), "1980-01-01", death).satisfiedAlternative).toBe(met ? 3 : null);
  });

  it("영위기간의 절반은 달력으로 센다 — 날수와 갈리면 표시한다 (사용자 결정)", () => {
    const at = (end: string) => ceo([["2005-03-10", end]], "2005-03-10", "2025-03-10");
    expect(at("2015-03-09")).toMatchObject({ satisfiedAlternative: 1, halfDependsOnUnit: true });
    expect(at("2015-03-08")).toMatchObject({ met: false, halfDependsOnUnit: false });
    expect(at("2016-03-09")).toMatchObject({ satisfiedAlternative: 1, halfDependsOnUnit: false });
    // 두 번에 나누어 재직
    expect(ceo([["1996-06-01", "2008-05-31"], ["2010-06-01", "2014-05-31"]], "1996-06-01", "2026-06-01").satisfiedAlternative).toBe(1);
  });

  it("한쪽 날짜가 빈 구간은 세지 않는다 — 종전에는 개업일부터 재직한 것으로 셌다", () => {
    expect(ceo([["", "2024-06-01"]], "1996-06-01", "2026-06-01").met).toBe(false);
    expect(ceo([["1996-06-01", ""]], "1996-06-01", "2026-06-01").met).toBe(false);
  });

  it("개인사업은 화면에 없는 법인용 보정값·재직구간을 읽지 않는다", () => {
    const at = (fb: Partial<FamilyBusinessInheritanceInput>) =>
      run({ heirs: [A], items: [{ id: "공장", category: "real_estate_building", name: "공장", marketValue: 100 * E, familyBusinessCategory: "business_real_estate" } as EstateItem], fb: { businessType: "individual", ...fb } }).deductionDetail.familyBusinessDeduction;
    expect(at({ decedentCEORequirementMet: false, decedentCEORequirementMetOverride: true })).toBe(0);
    expect(at({ decedentCEORequirementMet: true, decedentCEORequirementMetOverride: false })).toBe(100 * E);
    expect(at({ decedentCEORequirementMet: true, openingDate: "1996-06-01", decedentCEOPeriods: [{ startDate: "2001-01-01", endDate: "2003-01-01" }] })).toBe(100 * E);
  });
});

describe("가업승계 특례 증여주식 (N-72)", () => {
  it("재산가액에 넣지 않고 요건과 넣는 방법을 알린다", () => {
    const special = { ...gift("A", 30 * E), specialTreatmentType: "family_business" } as PriorGift;
    const r = run({ heirs: [A], items: [stock(50 * E), cash(30 * E)], gifts: [special] });
    expect(r.deductionDetail.familyBusinessDeduction).toBe(50 * E);
    expect(r.warnings.join()).toContain("조특령 §27의6⑨ 요건");
    expect(run({ heirs: [A], items: [stock(50 * E), cash(30 * E)] }).warnings.join()).not.toContain("§27의6");
  });
});

describe("반박 검토에서 재현된 것 (2026-12-25)", () => {
  it("2016.2.5. 전 「가업의 전부」 — 담보 잡힌 자산을 다른 사람이 받아도 걸린다 (2017.2.7. 전이라 담보채무는 빼지 않는다)", () => {
    const biz = (id: string, value: number, mortgageAmount: number, s: Split) =>
      ({ id, category: "real_estate_building", name: id, marketValue: value, mortgageAmount, familyBusinessCategory: "business_real_estate", ...alloc(s) }) as EstateItem;
    const r = run({ death: "2015-06-01", items: [biz("공장", 50 * E, 50 * E, { B: 50 * E }), biz("기계", 30 * E, 0, { A: 30 * E }), cash(20 * E)], fb: { businessType: "individual" } });
    expect(detail(r).ineligibleReasons).toEqual(["heir_not_sole_successor"]);
  });

  it("중견기업 200% 배제는 2019.1.1. 이후 상속부터 (법률 제15224호 부칙 §1 단서)", () => {
    const at = (death: string) => run({ death, heirs: [A], items: [stock(10 * E), cash(100 * E)], fb: { ...MEDIUM, averageRevenue3Y: 2000 * E } });
    expect(pair(at("2018-06-01"))).toEqual([10 * E, 4_073_125_000]);
    expect(detail(at("2018-12-31")).mediumGuard).toBeUndefined();
    expect(detail(at("2019-01-01")).ineligibleReasons).toEqual(["medium_other_estate_exceeds_200pct"]);
  });

  it("가액을 직접 넣어도 공동 가업상속인의 가업 몫은 가업외 재산이 아니다", () => {
    const c60 = { ...cash(60 * E, { S: 60 * E }), id: "예금" } as EstateItem;
    const base = { heirs: [S, A, B], items: [stock(10 * E, { A: 5 * E, B: 5 * E }), cash(6 * E, { A: 3 * E, B: 3 * E }), c60], fb: { ...MEDIUM, coHeirIds: ["B"] } };
    const others = (r: ReturnType<typeof run>) => detail(r).mediumGuards!.map((g) => [g.otherEstateNet, g.exceeded]);
    expect(others(run(base))).toEqual([[3 * E, false], [3 * E, false]]);
    const typed = run({ ...base, di: { familyBusinessValue: 10 * E } });
    expect(others(typed)).toEqual([[3 * E, false], [3 * E, false]]);
    expect(typed.deductionDetail.familyBusinessDeduction).toBe(10 * E);
  });

  it("직접 입력한 가액에서도 넘은 사람의 몫을 실제로 뺀다 — 고지와 공제가 같다", () => {
    const items = [stock(10 * E, { A: 5 * E, B: 5 * E }), cash(20 * E, { B: 20 * E })];
    const r = run({ items, fb: { ...MEDIUM, coHeirIds: ["B"] }, di: { familyBusinessValue: 10 * E } });
    expect(detail(r).mediumGuards!.map((g) => g.exceeded)).toEqual([false, true]);
    expect(r.deductionDetail.familyBusinessDeduction).toBe(5 * E);
    expect(detail(r).breakdown.map((x) => x.label).join()).toContain("B이(가) 받은 몫만 제외");
  });

  it("받은 가업재산이 없는 공동 가업상속인은 판정하지 않는다", () => {
    const r = run({ items: [stock(10 * E, { A: 10 * E }), cash(60 * E, { B: 60 * E })], fb: { ...MEDIUM, coHeirIds: ["B"] } });
    expect(detail(r).mediumGuards).toBeUndefined();
    expect(r.warnings.join()).not.toContain("공제하지 않았습니다");
  });

  it("가액이 0원인 가업의 영위기간이 공제액을 바꾸면 알린다 (상증칙 §5 — 확인 필요)", () => {
    const items = [stock(500 * E, { A: 500 * E }, { id: "가주식" }), stock(400 * E, { A: 400 * E }, { id: "다주식" }), stock(10 * E, { B: 10 * E }, { id: "나주식" }), cash(20 * E)];
    const fb = (years: number) => ({
      operatingYears: 12,
      additionalFamilyBusinesses: [{ ...FB_ADDITIONAL_MET, operatingYears: 20, businessValue: 0, estateItemIds: ["다주식"] }, { ...FB_ADDITIONAL_MET, operatingYears: years, businessValue: 0, estateItemIds: ["나주식"] }],
    });
    const longer = run({ items, fb: fb(30) });
    expect(longer.deductionDetail.familyBusinessDeduction).toBe(600 * E);
    expect(longer.warnings.join()).toContain("포함하지 않으면 공제액은 40,000,000,000원입니다");
    expect(run({ items, fb: fb(11) }).warnings.join()).not.toContain("통합 한도");
  });

  it("직접 입력한 가액에서 뺀 것이 있으면 뺀 금액을 적고 「입력한 금액으로」라고 하지 않는다", () => {
    const r = run({ items: [stock(20 * E, { A: 10 * E, B: 10 * E }), cash(40 * E, { B: 40 * E })], fb: { ...MEDIUM, coHeirIds: ["B"] }, di: { familyBusinessValue: 25 * E } });
    expect(pair(r)).toEqual([15 * E, 1_491_375_000]);
    expect(detail(r).manualValueAfterExclusion).toBe(15 * E);
    expect(detail(r).breakdown.find((x) => x.label.includes("몫을 뺀 금액"))!.amount).toBe(15 * E);
    expect(r.warnings.join()).not.toContain("입력한 금액으로 계산했습니다");
  });

  it("나누어 재직한 합계가 5년 근처면 충족이든 미충족이든 알린다", () => {
    const at = (periods: [string, string][]) => deriveFBDecedentCEO(periods.map(([startDate, endDate]) => ({ startDate, endDate })), "1950-01-01", "2025-12-25");
    const rest: [string, string] = ["2021-02-01", "2024-12-02"];
    // 1월 31일부터 한 달은 2월 28일까지(민법 §160③)
    expect(at([["2016-01-01", "2017-01-29"], ["2017-01-31", "2017-02-28"], rest])).toMatchObject({ met: true, fiveYearsDependsOnMethod: true });
    expect(at([["2016-01-01", "2017-01-30"], ["2017-01-31", "2017-02-27"], rest])).toMatchObject({ met: false, fiveYearsDependsOnMethod: true });
    expect(at([["2018-01-01", "2019-12-31"], ["2021-01-01", "2024-12-31"]])).toMatchObject({ met: true, fiveYearsDependsOnMethod: false });
    expect(at([["2020-01-02", "2024-12-31"]])).toMatchObject({ met: false, fiveYearsDependsOnMethod: false });
  });

  it("나누어 재직한 5년 — 하루 더 재직하면 미충족이 되지 않는다", () => {
    const at = (start: string) => deriveFBDecedentCEO([{ startDate: start, endDate: "2023-02-09" }, { startDate: "2023-03-02", endDate: "2026-03-31" }], "1980-01-01", "2026-03-31").satisfiedAlternative;
    expect([at("2021-03-12"), at("2021-03-11"), at("2021-03-10")]).toEqual([null, 3, 3]);

    // 단조성 격자 — 앞 구간을 하루씩 늘린다
    const day = 86_400_000;
    const iso = (t: number) => new Date(t).toISOString().slice(0, 10);
    let flips = 0, met = 0, unmet = 0;
    for (const death of ["2024-02-29", "2025-03-01", "2026-03-31", "2026-08-31"]) {
      const end = Date.parse(death);
      for (let second = 700; second < 1300; second += 37) {
        for (let gap = 1; gap < 60; gap += 9) {
          let prev = false;
          for (let total = 1818; total <= 1832; total++) {
            const s2 = end - second * day;
            const e1 = s2 - gap * day;
            const now = deriveFBDecedentCEO([{ startDate: iso(e1 - (total - second) * day), endDate: iso(e1) }, { startDate: iso(s2), endDate: death }], "1950-01-01", death).satisfiedAlternative === 3;
            if (prev && !now) flips++;
            if (now) met++; else unmet++;
            prev = now;
          }
        }
      }
    }
    expect(flips).toBe(0);
    expect(met).toBeGreaterThan(500);
    expect(unmet).toBeGreaterThan(500);
  });
});
