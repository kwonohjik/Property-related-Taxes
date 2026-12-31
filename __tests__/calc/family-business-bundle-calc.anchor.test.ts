/**
 * 가업상속공제 — 입력 검사(⑧=⑫)·상속인 정리·별지 제1호·이월과세 불러오기·연부연납 자동값
 * 계획서: docs/00-pm/inheritance-family-business-bundle-fix.plan.md
 */
import { describe, expect, it } from "vitest";

import { pruneOrphanHeirReferences, INITIAL_FORM, type FormState } from "@/components/calc/inheritance/shared";
import { buildBesshi1Data } from "@/lib/calc/deduction-besshi-data";
import { selectFamilyBusinessHeirPatch } from "@/lib/calc/family-business-heir-fields";
import { filterFamilyBusinessInheritanceCandidates } from "@/lib/calc/family-business-inheritance-lookup";
import { familyBusinessReasonLabel } from "@/lib/calc/family-business-reason-label";
import { installmentFbAutoValue } from "@/lib/calc/inheritance-installment-family-business";
import { validateInheritanceTaxInput } from "@/lib/calc/inheritance-validate";
import { calcInheritanceTax } from "@/lib/tax-engine/inheritance-tax";
import type { EstateItem, FamilyBusinessInheritanceInput, Heir, InheritanceDeductionInput, InheritanceTaxInput } from "@/lib/tax-engine/types/inheritance-gift.types";
import { inheritanceTaxInputSchema } from "@/lib/validators/property-valuation-input";
import { FB_ADDITIONAL_MET } from "@/__tests__/_helpers/fb-additional-met";

const E = 100_000_000;
const child = (id: string, over: Partial<Heir> = {}): Heir => ({ id, relation: "child", name: id, birthDate: "1980-01-01", isHeir: true, ...over });
const A = child("A");
const B = child("B");
const split = (s: Record<string, number>) => Object.entries(s).map(([heirId, amount]) => ({ heirId, amount }));
const factory = (id: string, value: number, over: Partial<EstateItem> = {}): EstateItem =>
  ({ id, category: "real_estate_building", name: id, marketValue: value, areaSqm: 1000, familyBusinessCategory: "business_real_estate", ...over }) as EstateItem;
const cash: EstateItem = { id: "현금", category: "cash", name: "현금", marketValue: 20 * E } as EstateItem;
const FB = (over: Partial<FamilyBusinessInheritanceInput> = {}): FamilyBusinessInheritanceInput => ({
  businessType: "individual", operatingYears: 25, enterpriseSize: "sme", totalAssets: 1000 * E, isEligibleIndustry: true, decedentCEORequirementMet: true,
  heirIsAdult: true, heirTwoYearEngagement: true, heirOfficerByFilingDeadline: true, heirCEOWithinTwoYears: true,
  unrelatedAssetsAcknowledged: true, postManagementAcknowledged: true, heirId: "A", ...over,
});
const input = (fb: Partial<FamilyBusinessInheritanceInput>, o: { heirs?: Heir[]; items?: EstateItem[]; di?: Partial<InheritanceDeductionInput>; over?: Partial<InheritanceTaxInput> } = {}): InheritanceTaxInput => {
  const heirs = o.heirs ?? [A, B];
  return {
    decedentType: "resident", deathDate: "2026-06-01", estateItems: o.items ?? [factory("공장", 100 * E), cash], heirs, funeralExpense: 0,
    funeralIncludesBongan: false, debts: 0, debtItems: [], preGiftsWithin10Years: [],
    deductionInput: { heirs, familyBusiness: FB(fb), ...o.di }, creditInput: { isFiledOnTime: true }, ...o.over,
  } as InheritanceTaxInput;
};

describe("입력 검사 — 화면(⑧)과 서버(⑫)가 같은 문구로 막는다", () => {
  const both = (i: InheritanceTaxInput) => {
    const parsed = inheritanceTaxInputSchema.safeParse(i);
    return [validateInheritanceTaxInput(i), parsed.success ? null : parsed.error.issues.map((x) => x.message).join(" | ")] as const;
  };
  // 추가 가업도 기업 규모를 묻는다 — 채워 두어 각 행이 보려는 사유만 남긴다
  const add = (over: object) => ({ additionalFamilyBusinesses: [{ ...FB_ADDITIONAL_MET, operatingYears: 12, businessValue: 0, enterpriseSize: "sme" as const, totalAssets: 1000 * E, ...over }] });

  it.each([
    ["가업상속인 미지정", input({ heirId: undefined }), "가업상속인을 고르세요"],
    ["영위 연수 소수", input({ operatingYears: 25.5 }), "만 연수(정수)로 입력하세요"],
    ["추가 가업 영위 연수 소수", input(add({ operatingYears: 12.5, estateItemIds: ["공장"] })), "만 연수(정수)로 입력하세요"],
    ["중견 — 직접 입력한 가액이 공동 가업상속인 몫보다 작음", input({ enterpriseSize: "medium", totalAssets: undefined, averageRevenue3Y: 1000 * E, coHeirIds: ["B"] }, { di: { familyBusinessValue: 40 * E } }), "공동 가업상속인이 받은 몫 5,000,000,000원보다 작습니다"],
    ["추가 가업만 중견 — 직접 입력한 가액 검사는 같다", input({ coHeirIds: ["B"], ...add({ enterpriseSize: "medium", averageRevenue3Y: 1000 * E, estateItemIds: ["없는자산"], businessValue: 50 * E }) }, { di: { familyBusinessValue: 40 * E } }), "공동 가업상속인이 받은 몫 5,000,000,000원보다 작습니다"],
    ["재직구간 한쪽만", input({ businessType: "corporate", decedentMajorShareholdingMet: true, decedentCEOPeriods: [{ startDate: "", endDate: "2024-06-01" }] }), "1번째 줄에 취임일과 퇴임일을 모두 입력하세요"],
    ["추가 가업에 금액만", input(add({ businessValue: 50 * E })), "분류한 뒤 여기서 고르세요"],
    ["지운 자산만 연결", input(add({ businessValue: 50 * E, estateItemIds: ["없는자산"] })), "분류한 뒤 여기서 고르세요"],
    ["지운 자산만 연결 · 금액 없음 (한도만 올라가던 것)", input(add({ operatingYears: 30, estateItemIds: ["없는자산"] })), "이 가업의 재산을 고르세요"],
    ["같은 자산을 두 가업에", input({ additionalFamilyBusinesses: [1, 2].map(() => ({ ...FB_ADDITIONAL_MET, operatingYears: 12, businessValue: 0, estateItemIds: ["공장"] })) }), "같은 자산을 두 가업에 넣었습니다"],
    ["연결한 가업이 10년 미만", input(add({ operatingYears: 9, estateItemIds: ["공장"] })), "영위 10년 미만은 가업이 아닙니다"],
  ])("%s", (_t, i, message) => {
    const [screen, server] = both(i);
    expect(screen).toContain(message);
    expect(server).toContain(message);
  });

  it.each([
    ["상속인 1명이면 자동", input({ heirId: undefined }, { heirs: [A] })],
    ["공제액을 직접 입력하면 묻지 않는다", input({ heirId: undefined }, { di: { familyBusinessDirectAmount: 5 * E } })],
    ["상속개시 전에 이미 대표이사 (서면-2017-법령해석재산-1278)", input({ heirCEOAppointDate: "2023-01-01" })],
    ["개인사업에 남은 반쪽 재직구간은 화면에 없는 칸이라 막지 않는다", input({ decedentCEOPeriods: [{ startDate: "", endDate: "2024-06-01" }] })],
    ["주 가업 가액을 직접 넣었으면 추가 가업도 금액으로", input(add({ businessValue: 50 * E }), { di: { familyBusinessValue: 100 * E } })],
    ["자산을 연결", input(add({ estateItemIds: ["공장"] }))],
  ])("통과 — %s", (_t, i) => {
    expect(both(i)).toEqual([null, null]);
  });

  it("⑫가 새 필드를 버리지 않는다", () => {
    const fb = inheritanceTaxInputSchema.parse(input({ coHeirIds: ["B"], ...add({ estateItemIds: ["공장"] }) })).deductionInput.familyBusiness!;
    expect(fb.coHeirIds).toEqual(["B"]);
    expect(fb.additionalFamilyBusinesses![0].estateItemIds).toEqual(["공장"]);
  });

  it("비과세 재산의 없는 상속인 배분을 막는다", () => {
    const i = input({}, { over: { exemptions: [{ ruleId: "inh_state_bequest", claimedAmount: E, heirAllocations: [{ heirId: "없음", amount: E }] }] as never } });
    expect(validateInheritanceTaxInput(i)).toContain("비과세 재산");
  });
});

describe("상속인을 지우거나 바꾸면 그 사람에게 딸린 값도 지운다 (N-75)", () => {
  const bound = { heirIsAdultOverride: true, heirEngagementStartDate: "2010-01-01", heirCEOAppointDate: "2026-07-01", heirOtherEstateValue: 3 * E };
  const form = (heirs: Heir[], fb: Partial<FamilyBusinessInheritanceInput>, over: Partial<FormState> = {}): FormState => ({ ...INITIAL_FORM, heirs, familyBusiness: FB(fb), ...over });
  const cleared = { heirId: undefined, heirIsAdultOverride: undefined, heirEngagementStartDate: undefined, heirCEOAppointDate: undefined, heirOtherEstateValue: undefined };

  it("지운 사람 · 수유자로 바꾼 사람 · 자동으로 정해졌던 사람", () => {
    expect(pruneOrphanHeirReferences(form([B], bound)).familyBusiness).toMatchObject(cleared);
    expect(pruneOrphanHeirReferences(form([child("A", { relation: "legatee", isHeir: false }), B], bound)).familyBusiness).toMatchObject(cleared);
    expect(pruneOrphanHeirReferences(form([B], { ...bound, heirId: undefined }), [A]).familyBusiness).toMatchObject(cleared);
    expect(pruneOrphanHeirReferences(form([B], bound)).familyBusiness!.operatingYears).toBe(25); // 가업 자체의 값은 남는다
  });
  it("남아 있는 사람 · 상속포기자는 그대로", () => {
    const f = form([A, B], bound);
    expect(pruneOrphanHeirReferences(f, [A, B]).familyBusiness).toBe(f.familyBusiness);
    expect(pruneOrphanHeirReferences(form([child("A", { isHeir: false }), B], bound)).familyBusiness).toMatchObject({ heirId: "A", ...bound });
  });
  it("혼자라 자동으로 정해졌던 사람은 상속인이 늘면 고른 것으로 남고, 다른 사람을 고르면 값이 지워진다", () => {
    expect(pruneOrphanHeirReferences(form([A, B], { heirId: undefined }), [A]).familyBusiness!.heirId).toBeUndefined(); // 넣은 값이 없으면 고정하지 않는다
    const pinned = pruneOrphanHeirReferences(form([A, B], { ...bound, heirId: undefined }), [A]).familyBusiness!;
    expect(pinned).toMatchObject({ heirId: "A", ...bound });
    expect(selectFamilyBusinessHeirPatch(pinned, "B")).toMatchObject({ ...cleared, heirId: "B" });
  });
  it("공동 가업상속인과 비과세 배분의 지운 사람", () => {
    const f = pruneOrphanHeirReferences(form([A], { coHeirIds: ["B"] }, { exemptionItems: [{ ruleId: "r", claimedAmount: E, heirAllocations: split({ A: 1, B: 2 }) }] as never }));
    expect(f.familyBusiness!.coHeirIds).toEqual([]);
    expect(f.exemptionItems[0].heirAllocations).toEqual(split({ A: 1 }));
  });
  it("다른 사람을 고르면 지우고, 처음 고르는 것이면 남긴다", () => {
    expect(selectFamilyBusinessHeirPatch(FB({ ...bound, coHeirIds: ["B"] }), "B")).toMatchObject({ ...cleared, heirId: "B", coHeirIds: [] });
    expect(selectFamilyBusinessHeirPatch(FB({ ...bound, heirId: undefined }), "B")).toEqual({ heirId: "B" });
  });
});

describe("별지 제1호서식 (N-73 · N-82)", () => {
  const forms = (fb: Partial<FamilyBusinessInheritanceInput>, items: EstateItem[], heirs = [A, B], over: Partial<InheritanceTaxInput> = {}) => {
    const i = input(fb, { items, heirs, over });
    return buildBesshi1Data(calcInheritanceTax(i), items, i.deductionInput.familyBusiness, heirs, undefined, undefined, "2026-06-01");
  };

  it("마. 담보채무를 뺀 가액 중 가업상속인이 받은 몫 · 수량도 받은 몫 · 남이 받은 자산은 적지 않는다", () => {
    const d = forms({}, [
      factory("공장", 100 * E, { mortgageAmount: 40 * E, heirAllocations: split({ A: 50 * E, B: 50 * E }) }),
      factory("창고", 10 * E, { heirAllocations: split({ B: 10 * E }) }),
      cash,
    ])!;
    expect(d.assetRows.map((r) => [r.note, r.quantity, r.unitPrice, r.amount])).toEqual([["공장", "500㎡", 10_000_000, 30 * E]]);
    expect(d.declaredAmount).toBe(30 * E);
    expect(d.notes!.join()).toMatch(/담보된 채무액.*가업상속인이 받은 몫/);
  });

  it("라. 지정한 가업상속인 · 다. 판정에 쓴 지분율·최대주주·재직기간", () => {
    const stock = { id: "주식", category: "unlisted_stock", name: "주식", marketValue: 60 * E, familyBusinessCategory: "corporate_stock", heirAllocations: split({ A: 20 * E, B: 40 * E }) } as EstateItem;
    const d = forms(
      { businessType: "corporate", decedentShareRatioNum: 0.6, decedentShareAcquiredDate: "2000-01-01", openingDate: "2000-01-01", decedentCEOPeriods: [{ startDate: "2000-01-01", endDate: "2024-12-31" }] },
      [stock, cash],
    )!;
    expect([d.heirName, d.isMajorShareholder, d.shareRatio, d.ceoTenure]).toEqual(["A", true, "60%", "2000-01-01~2024-12-31"]);
    expect(forms({ coHeirIds: ["B"], decedentMajorShareholdingMet: true }, [factory("공장", 60 * E), cash])!.heirName).toBe("A, B");
  });

  it("직접 입력한 공제액·금액만 넣은 추가 가업은 주석으로 밝힌다", () => {
    const items = [factory("공장", 100 * E, { heirAllocations: split({ A: 100 * E }) }), cash];
    const notes = (i: InheritanceTaxInput) => buildBesshi1Data(calcInheritanceTax(i), items, i.deductionInput.familyBusiness, i.heirs, undefined, undefined, "2026-06-01")!.notes!.join();
    const direct = notes(input({ additionalFamilyBusinesses: [{ ...FB_ADDITIONAL_MET, operatingYears: 12, businessValue: 40 * E }] }, { items, di: { familyBusinessDirectAmount: 30 * E } }));
    expect(direct).toContain("직접 입력한 공제액");
    expect(direct).not.toContain("금액만 입력해");
    expect(notes(input({ additionalFamilyBusinesses: [{ ...FB_ADDITIONAL_MET, operatingYears: 12, businessValue: 40 * E, label: "나" }] }, { items, di: { familyBusinessValue: 100 * E } }))).toContain("나 4,000,000,000원은 금액만 입력해 행이 없습니다");
  });

  it("비거주자처럼 공제가 0이면 만들지 않는다", () => {
    const i = input({}, { over: { decedentType: "non_resident" }, di: { familyBusinessDirectAmount: 50 * E, decedentType: "non_resident" } });
    const r = calcInheritanceTax(i);
    expect(r.deductionDetail.familyBusinessDetail!.deduction).toBe(50 * E); // detail에는 남는다
    expect(buildBesshi1Data(r, i.estateItems, i.deductionInput.familyBusiness, i.heirs)).toBeNull();
  });
});

describe("이월과세 불러오기 — 가업상속인이 받지 않은 자산은 후보가 아니다", () => {
  it("공장1은 A(가업상속인), 공장2는 B", () => {
    const i = input({}, { items: [factory("공장1", 100 * E, { heirAllocations: split({ A: 100 * E }) }), factory("공장2", 100 * E, { heirAllocations: split({ B: 100 * E }) }), cash] });
    const record = { id: "r", taxType: "inheritance", title: "상속", createdAt: "2026-07-01", inputData: { ...i }, resultData: { result: calcInheritanceTax(i) } };
    const { candidates } = filterFamilyBusinessInheritanceCandidates([record as never], "2027-07-01");
    expect(candidates[0].familyBusinessAssets.map((a) => a.itemId)).toEqual(["공장1"]);
    expect(candidates[0].familyBusinessAssets[0].receivedRatio).toBeUndefined();
  });
  it("일부만 받은 자산은 전체 평가액을 두고 받은 비율을 알린다", () => {
    const i = input({}, { items: [factory("공장", 100 * E, { heirAllocations: split({ A: 40 * E, B: 60 * E }) }), cash] });
    const record = { id: "r", taxType: "inheritance", title: "상속", createdAt: "2026-07-01", inputData: { ...i }, resultData: { result: calcInheritanceTax(i) } };
    const { candidates } = filterFamilyBusinessInheritanceCandidates([record as never], "2027-07-01");
    expect(candidates[0].familyBusinessAssets[0]).toMatchObject({ marketValue: 100 * E, receivedRatio: 0.4 });
  });
});

describe("연부연납 기업상속재산가액 자동값 — 가업상속인이 받은 몫", () => {
  const form = (over: Partial<FormState>): FormState => ({
    ...INITIAL_FORM, deathDate: "2026-06-01", heirs: [A, B], familyBusiness: FB(), deductionChecklistOverrides: { familyBusiness: true },
    estateItems: [factory("공장", 100 * E, { heirAllocations: split({ A: 30 * E, B: 70 * E }) })], ...over,
  });
  it("받은 몫 · 직접 입력 우선 · 가업상속인을 모르면 0", () => {
    expect(installmentFbAutoValue(form({}))).toBe(30 * E);
    expect(installmentFbAutoValue(form({ familyBusinessValue: "5000000000" }))).toBe(50 * E);
    expect(installmentFbAutoValue(form({ familyBusiness: undefined, deductionChecklistOverrides: {} }))).toBe(0);
    expect(installmentFbAutoValue(form({ familyBusiness: undefined, heirs: [A], deductionChecklistOverrides: {}, estateItems: [factory("공장", 100 * E)] }))).toBe(100 * E);
  });
});

describe("미충족 사유 문구 — 판정과 같은 시기별 기준 (N-134)", () => {
  it.each([
    ["enterprise_size_exceeded", "2022-06-01", true, "4천억원 이상"],
    ["enterprise_size_exceeded", "2020-06-01", true, "3천억원 이상"],
    ["enterprise_size_exceeded", "2012-06-01", true, "1천5백억원 이상"],
    ["enterprise_size_exceeded", "2026-06-01", false, "자산총액이 5천억원 이상"],
    ["decedent_majority_share_failed", "2022-06-01", false, "지분 50%(상장 30%)"],
    ["decedent_majority_share_failed", "2026-06-01", false, "지분 40%(상장 20%)"],
  ] as const)("%s · %s", (reason, deathDate, isMedium, text) => {
    expect(familyBusinessReasonLabel(reason, { deathDate, isMedium })).toContain(text);
  });
});
