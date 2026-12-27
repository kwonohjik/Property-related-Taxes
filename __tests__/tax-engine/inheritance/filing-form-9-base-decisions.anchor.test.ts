/**
 * 별지 제9호서식 리뷰 결정 묶음(2026-12-26) — N-26·N-27·N-29(Q-14 옛 상속 시기 구분) · Q-5 · Q-10 · Q-9.
 */
import { describe, expect, it } from "vitest";
import { calcInheritanceTax } from "@/lib/tax-engine/inheritance-tax";
import { calcFuneralExpenseDeduction, capFuneralRowAmounts } from "@/lib/tax-engine/inheritance-gift-common";
import { computeInheritanceSummary } from "@/lib/stores/inheritance-summary";
import { buildBuppyo3Data } from "@/lib/calc/deduction-besshi-data";
import type { InheritanceTaxInput } from "@/lib/tax-engine/types/inheritance-gift.types";

type Obj = Record<string, unknown>;

const child = { id: "c", name: "자녀", relation: "child", birthDate: "1975-01-01" };
const spouse = { id: "s", name: "배우자", relation: "spouse", birthDate: "1950-01-01", gender: "female" };
const grand = (birthDate = "1990-01-01") => ({ id: "g", name: "손자", relation: "legatee", birthDate, isGenerationSkipBeneficiary: true });
const corp = { id: "k", name: "회사", relation: "corporate", isForProfit: true };
const cash = (id: string, v: number, heirId?: string) => ({
  id, category: "cash", name: id, marketValue: v, ...(heirId ? { heirAllocations: [{ heirId, amount: v }] } : {}),
});
const gift = (giftDate: string, giftAmount: number, doneeId: string) => ({
  giftDate, giftAmount, giftTaxPaid: 0, doneeId, isHeir: true, beneficiaryType: "heir", doneeRelation: "lineal_descendant",
});

function input(o: Obj): InheritanceTaxInput {
  const heirs = (o.heirs as Obj[] | undefined) ?? [child];
  const gifts = (o.preGiftsWithin10Years as Obj[] | undefined) ?? [];
  return {
    decedentType: "resident", deathDate: "2025-10-01", funeralExpense: 0, funeralIncludesBongan: false, debts: 0,
    estateItems: [cash("e1", 5_000_000_000)], preGiftsWithin10Years: gifts, heirs,
    deductionInput: { heirs, spouseActualAmount: 0 }, creditInput: { isFiledOnTime: true, priorGifts: gifts },
    ...o,
  } as unknown as InheritanceTaxInput;
}
const calc = (o: Obj) => calcInheritanceTax(input(o));
const warned = (r: ReturnType<typeof calc>, text: string) => r.warnings.some((w) => w.includes(text));

describe("N-26 장례비 — 2001.12.31. 이전 상속개시는 봉안 500만원을 따로 더하지 않는다(구 상증령 §9②)", () => {
  const funeralItems = [
    { id: "a", category: "funeral", name: "식대", amount: 10_000_000 },
    { id: "b", category: "funeral", name: "봉안", amount: 5_000_000, isBongan: true },
  ];

  it("2001 — 세 입력 경로 모두 1천만원 한도", () => {
    expect(calc({ deathDate: "2001-06-01", funeralExpense: 10_000_000, funeralBonganExpense: 5_000_000 }).taxableEstateValue).toBe(4_990_000_000);
    expect(calc({ deathDate: "2001-06-01", debtItems: funeralItems }).taxableEstateValue).toBe(4_990_000_000);
    expect(calc({ deathDate: "2001-12-31", funeralExpense: 15_000_000, funeralIncludesBongan: true }).taxableEstateValue).toBe(4_990_000_000);
  });

  it("2001 — 봉안 비용만 300만원이면 최소 500만원(따로 더해 800만원이 아니다)", () => {
    const r = calc({ deathDate: "2001-06-01", debtItems: [funeralItems[1] && { ...funeralItems[1], amount: 3_000_000 }] });
    expect(r.taxableEstateValue).toBe(4_995_000_000);
  });

  it("2002.1.1. 이후는 그대로 1,500만원", () => {
    expect(calc({ deathDate: "2002-01-01", funeralExpense: 10_000_000, funeralBonganExpense: 5_000_000 }).taxableEstateValue).toBe(4_985_000_000);
    expect(calc({ deathDate: "2002-01-01", debtItems: funeralItems }).taxableEstateValue).toBe(4_985_000_000);
  });

  it("헬퍼 — 시기 인자", () => {
    expect(calcFuneralExpenseDeduction(10_000_000, 5_000_000, "2001-06-01")).toMatchObject({ deduction: 10_000_000, mealApplied: 10_000_000, bonganApplied: 0 });
    expect(calcFuneralExpenseDeduction(2_000_000, 1_000_000, "2001-06-01").deduction).toBe(5_000_000);
    expect(calcFuneralExpenseDeduction(10_000_000, 5_000_000).deduction).toBe(15_000_000);
    const rows = [{ amount: 9_000_000, isBongan: false }, { amount: 4_000_000, isBongan: true }];
    expect(capFuneralRowAmounts(rows, "2001-06-01")).toEqual([9_000_000, 1_000_000]);
    expect(capFuneralRowAmounts(rows)).toEqual([9_000_000, 4_000_000]);
    expect(capFuneralRowAmounts([{ amount: 3_000_000, isBongan: true }], "2001-06-01")).toEqual([5_000_000]);
  });

  it("사이드바 추정도 같은 한도", () => {
    const form = (deathDate: string, over: Obj) =>
      ({ estateItems: [cash("e1", 1_000_000_000)], stockItems: [], presumedItems: [], priorGifts: [], exemptionItems: [],
        deathDate, valuationDate: deathDate, decedentType: "resident", debts: "", funeralExpense: "", funeralIncludesBongan: false, ...over }) as never;
    expect(computeInheritanceSummary(form("2001-06-01", { funeralExpense: "10000000", funeralBonganExpense: "5000000" }), null).funeralApplied).toBe(10_000_000);
    expect(computeInheritanceSummary(form("2001-06-01", { debtItems: funeralItems }), null).funeralApplied).toBe(10_000_000);
    expect(computeInheritanceSummary(form("2002-01-01", { funeralExpense: "10000000", funeralBonganExpense: "5000000" }), null).funeralApplied).toBe(15_000_000);
  });

  it("부표 3 장례비 행 합계가 엔진 공제액과 같다", () => {
    const r = calc({ deathDate: "2001-06-01", debtItems: funeralItems });
    const rows = buildBuppyo3Data(r, funeralItems as never).funeralRows;
    expect(rows.reduce((s, x) => s + x.amount, 0)).toBe(10_000_000);
  });
});

describe("N-27 비과세 한도의 시행 시점 — 구 상증령 §8③", () => {
  const forest = [{ ruleId: "inh_forest_burial", claimedAmount: 300_000_000, claimedAreaM2: 100 }];
  const ritual = [{ ruleId: "inh_ritual_items", claimedAmount: 50_000_000 }];

  it("금양임야·묘토 2억원 한도는 2002.1.1. 이후 상속개시분부터", () => {
    expect(calc({ deathDate: "2001-12-31", exemptions: forest }).exemptAmount).toBe(300_000_000);
    expect(calc({ deathDate: "2002-01-01", exemptions: forest }).exemptAmount).toBe(200_000_000);
  });

  it("족보·제구 1천만원 한도는 2013.2.15. 이후 상속개시분부터", () => {
    expect(calc({ deathDate: "2013-02-14", exemptions: ritual }).exemptAmount).toBe(50_000_000);
    expect(calc({ deathDate: "2013-02-15", exemptions: ritual }).exemptAmount).toBe(10_000_000);
  });
});

describe("N-29 비거주자 2003.12.31. 이전 — 임차권(임대보증금) 담보채무는 빼지 않는다(구 §14②2호)", () => {
  const apt = { id: "r", category: "real_estate_apartment", name: "아파트", marketValue: 2_000_000_000, leaseDeposit: 150_000_000, mortgageAmount: 100_000_000, deductSecuredClaimAsDebt: true };

  it("저당 1억원만 뺀다 + 고지", () => {
    const r = calc({ decedentType: "non_resident", deathDate: "2003-12-31", estateItems: [apt] });
    expect(r.taxableEstateValue).toBe(1_900_000_000);
    expect(r.collateralDebtDetail?.map((d) => d.amount)).toEqual([100_000_000]);
    expect(warned(r, "임대보증금 150,000,000원")).toBe(true);
  });

  it("2004.1.1. 이후 비거주자·2003년 거주자는 그대로 2억5천만원", () => {
    expect(calc({ decedentType: "non_resident", deathDate: "2004-01-01", estateItems: [apt] }).collateralDebtDetail?.map((d) => d.amount)).toEqual([250_000_000]);
    const res = calc({ deathDate: "2003-06-01", estateItems: [apt] });
    expect(res.collateralDebtDetail?.map((d) => d.amount)).toEqual([250_000_000]);
    expect(warned(res, "임대보증금 150,000,000원")).toBe(false);
  });

  it("사이드바 추정도 저당만", () => {
    const form = (deathDate: string) =>
      ({ estateItems: [apt], stockItems: [], presumedItems: [], priorGifts: [], exemptionItems: [],
        deathDate, valuationDate: deathDate, decedentType: "non_resident", debts: "", funeralExpense: "", funeralIncludesBongan: false }) as never;
    expect(computeInheritanceSummary(form("2003-06-01"), null).totalDebts).toBe(100_000_000);
    expect(computeInheritanceSummary(form("2004-01-01"), null).totalDebts).toBe(250_000_000);
  });
});

describe("Q-5 세대생략 할증 분자 — 그 사람이 맡은 채무를 뺀다", () => {
  const debt = [{ id: "d", category: "financial", name: "대출", amount: 200_000_000, heirAllocations: [{ heirId: "g", amount: 200_000_000 }] }];
  const base = { heirs: [spouse, child, grand()], estateItems: [cash("e1", 1_900_000_000), cash("e2", 500_000_000, "g")] };

  it("분자 5억 − 채무 2억 = 3억", () => {
    const r = calc({ ...base, debtItems: debt });
    expect(r.computedTax).toBe(318_000_000);
    expect(r.generationSkipDetail?.rows[0]).toMatchObject({ numerator: 300_000_000, burdenPart: 200_000_000, surcharge: 13_038_724 });
    expect(r.generationSkipSurcharge).toBe(13_038_724);
    expect(warned(r, "200,000,000원을 받은 재산에서 빼고 계산했습니다")).toBe(true);
    expect(warned(r, "(확인 필요)")).toBe(true);
  });

  it("채무가 없으면 그대로", () => {
    const r = calc(base);
    expect(r.generationSkipDetail?.rows[0]).toMatchObject({ numerator: 500_000_000, surcharge: 24_926_931 });
    expect(r.generationSkipDetail?.rows[0].burdenPart).toBeUndefined();
    expect(warned(r, "빼고 계산했습니다")).toBe(false);
  });

  it("20억원 판정도 뺀 금액 — 21억 − 2억 = 19억이면 30%", () => {
    const r = calc({ heirs: [child, grand("2015-01-01")], estateItems: [cash("e1", 1_000_000_000), cash("e2", 2_100_000_000, "g")], debtItems: debt });
    expect(r.generationSkipDetail?.rows[0]).toMatchObject({ numerator: 1_900_000_000, rate: 0.3, surcharge: 157_119_170 });
  });

  it("채무가 받은 재산보다 크면 분자 0 — 사전증여는 2000.1.1. 이후 개시분에서 깎지 않는다", () => {
    const r = calc({
      ...base,
      debtItems: [{ ...debt[0], amount: 900_000_000, heirAllocations: [{ heirId: "g", amount: 900_000_000 }] }],
      preGiftsWithin10Years: [{ ...gift("2023-01-01", 100_000_000, "g"), isHeir: false, beneficiaryType: "legatee" }],
    });
    expect(r.generationSkipDetail?.rows[0]).toMatchObject({ numerator: 100_000_000, burdenPart: 500_000_000 });
    expect(warned(r, "받은 재산(비과세·불산입 제외)을 넘는 400,000,000원은 사전증여에서 빼지 않았습니다")).toBe(true);
  });

  const toGrand = (amount: number) => [{ id: "d", category: "financial", name: "대출", amount, heirAllocations: [{ heirId: "g", amount }] }];
  const legateeGift = (amount: number) => [{ ...gift("2023-03-01", amount, "g"), isHeir: false, beneficiaryType: "legatee" }];

  it("받은 재산을 넘는 채무를 사전증여에서 빼지 않아 할증이 달라지면 알린다", () => {
    const r = calc({ heirs: [child, grand()], estateItems: [cash("e1", 3_000_000_000, "c"), cash("e2", 100_000_000, "g")], debtItems: toGrand(300_000_000), preGiftsWithin10Years: legateeGift(500_000_000) });
    expect(r.generationSkipDetail?.rows[0]).toMatchObject({ numerator: 500_000_000, burdenPart: 100_000_000, surcharge: 43_611_532 });
    expect(warned(r, "받은 재산(비과세·불산입 제외)을 넘는 200,000,000원은 사전증여에서 빼지 않았습니다")).toBe(true);
    expect(r.warnings.filter((w) => w.includes("사전증여에서 빼지 않았습니다"))[0]).toContain("(확인 필요)");
  });

  it("받은 재산이 전부 비과세여서 뺀 금액이 0이어도 알린다", () => {
    const forest = { id: "f", category: "real_estate_land", name: "임야", marketValue: 150_000_000, heirAllocations: [{ heirId: "g", amount: 150_000_000 }] };
    const r = calc({
      heirs: [child, grand()], estateItems: [cash("e1", 3_000_000_000, "c"), forest], debtItems: toGrand(100_000_000), preGiftsWithin10Years: legateeGift(1_000_000_000),
      exemptions: [{ ruleId: "inh_forest_burial", claimedAmount: 150_000_000, claimedAreaM2: 3000, heirAllocations: [{ heirId: "g", amount: 150_000_000 }] }],
    });
    expect(r.generationSkipDetail?.rows[0].burdenPart).toBeUndefined();
    expect(warned(r, "받은 재산(비과세·불산입 제외)을 넘는 100,000,000원은 사전증여에서 빼지 않았습니다")).toBe(true);
  });

  it("사전증여가 없거나 채무가 받은 재산 이하면 그 고지는 없다", () => {
    expect(warned(calc({ heirs: [child, grand()], estateItems: [cash("e1", 3_000_000_000, "c"), cash("e2", 100_000_000, "g")], debtItems: toGrand(300_000_000) }), "사전증여에서 빼지 않았습니다")).toBe(false);
    expect(warned(calc({ ...base, debtItems: debt, preGiftsWithin10Years: legateeGift(500_000_000) }), "사전증여에서 빼지 않았습니다")).toBe(false);
  });
});

describe("Q-5 §74 징수유예의 할증 몫 설명 — 분자는 「받은 재산」이 아니라 맡은 채무를 뺀 할증 대상 재산", () => {
  const heritage = { id: "h", category: "real_estate_building", name: "문화유산", marketValue: 900_000_000, culturalHeritageType: "designated", heirAllocations: [{ heirId: "g", amount: 900_000_000 }] };
  const estateItems = [cash("e1", 3_900_000_000, "c"), cash("e2", 100_000_000, "g"), heritage];
  const note = (r: ReturnType<typeof calc>) => r.breakdown.find((s) => s.label === "문화유산 등 징수유예세액 (§74)")?.note ?? "";

  it("뺀 뒤의 분자(8억)보다 문화유산(9억)이 크면 비율을 1로 본다고 적는다", () => {
    const debtItems = [{ id: "d", category: "financial", name: "대출", amount: 200_000_000, heirAllocations: [{ heirId: "g", amount: 200_000_000 }] }];
    const text = note(calc({ deathDate: "2026-06-01", heirs: [child, grand()], estateItems, debtItems }));
    expect(text).toContain("(문화유산 900,000,000을 할증 대상 재산(맡은 공과금·장례비·채무를 뺀 금액) 800,000,000으로 나눈 비율 — 비율은 1로 봅니다)");
    expect(text).not.toContain("받은 재산 800,000,000");
  });

  it("채무가 없으면 1을 넘지 않아 상한 문구가 없다", () => {
    const text = note(calc({ deathDate: "2026-06-01", heirs: [child, grand()], estateItems }));
    expect(text).toContain("(문화유산 900,000,000을 할증 대상 재산(맡은 공과금·장례비·채무를 뺀 금액) 1,000,000,000으로 나눈 비율)");
    expect(text).not.toContain("비율은 1로");
  });
});

describe("Q-10 영리법인이 유증받은 문화유산은 징수유예(㉗)에서 뺀다", () => {
  const land = { id: "land", category: "real_estate_land", name: "토지", marketValue: 3_000_000_000, heirAllocations: [{ heirId: "c", amount: 3_000_000_000 }] };
  const heritage = (allocs: { heirId: string; amount: number }[]) => ({
    id: "h", category: "real_estate_land", name: "문화유산", marketValue: 1_000_000_000, culturalHeritageType: "designated", heirAllocations: allocs,
  });

  it("전부 영리법인 — 유예 0, 결정세액은 문화유산 표시가 없을 때와 같다", () => {
    const r = calc({ heirs: [child, corp], estateItems: [land, heritage([{ heirId: "k", amount: 1_000_000_000 }])] });
    expect(r.culturalHeritageDeferredTax ?? 0).toBe(0);
    expect(r.finalTax).toBe(936_265_488);
    expect(r.corporateExemption?.amount).toBe(322_277_847);
    expect(r.culturalHeritageDeferralDetail?.corporateExcludedValue).toBe(1_000_000_000);
    expect(r.heirAllocationResult?.perHeir.c.culturalDeferralShare ?? 0).toBe(0);
  });

  it("일부 영리법인 — 자녀 몫 6억만 유예하고 그 몫은 자녀에게", () => {
    const r = calc({ heirs: [child, corp], estateItems: [land, heritage([{ heirId: "c", amount: 600_000_000 }, { heirId: "k", amount: 400_000_000 }])] });
    expect(r.culturalHeritageDeferredTax).toBe(193_366_708);
    expect(r.culturalHeritageDeferralDetail).toMatchObject({ qualifyingAssetValue: 600_000_000, corporateExcludedValue: 400_000_000 });
    expect(r.heirAllocationResult?.perHeir.c.culturalDeferralShare).toBe(193_366_708);
    expect(r.heirAllocationResult?.perHeir.k.culturalDeferralShare ?? 0).toBe(0);
  });

  it("영리법인이 없으면 그대로", () => {
    const r = calc({ estateItems: [{ ...heritage([]), heirAllocations: undefined }, cash("e1", 3_000_000_000)] });
    expect(r.culturalHeritageDeferredTax).toBe(322_277_847);
    expect(r.culturalHeritageDeferralDetail?.corporateExcludedValue).toBeUndefined();
  });
});

describe("Q-9 채무 초과 판정 — 계산은 그대로, 확인 필요 고지", () => {
  const contribution = { estateItems: [cash("e1", 1_000_000_000)], exemptions: [{ ruleId: "inh_public_interest", claimedAmount: 800_000_000 }], debts: 500_000_000 };

  it("비과세·불산입 뒤 초과 + 사전증여 — 다른 기준의 과세가액을 알린다", () => {
    const r = calc({ ...contribution, preGiftsWithin10Years: [gift("2020-01-01", 2_000_000_000, "c")] });
    expect(r.taxableEstateValue).toBe(2_000_000_000);
    expect(warned(r, "과세가액은 1,695,000,000원")).toBe(true);
  });

  it("결과가 같으면 알리지 않는다", () => {
    expect(warned(calc(contribution), "채무 초과 판정")).toBe(false);
    expect(warned(calc({ estateItems: [cash("e1", 300_000_000)], debts: 500_000_000, preGiftsWithin10Years: [gift("2020-01-01", 2_000_000_000, "c")] }), "채무 초과 판정")).toBe(false);
  });
});
