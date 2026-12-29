/**
 * 2016년 상속의 가업상속공제 — 중견기업은 「규모의 확대 등으로 중소기업에 해당하지 아니하게 된 기업」이어야 한다
 * (상증법 §18②1, 2016.1.1. 시행본. 2017.1.1. 시행본은 「중견기업」). 확인하지 않은 기업만 공제에서 뺀다.
 */
import { describe, expect, it } from "vitest";

import { buildBesshi1Data } from "@/lib/calc/deduction-besshi-data";
import { filterFamilyBusinessInheritanceCandidates } from "@/lib/calc/family-business-inheritance-lookup";
import { validateInheritanceTaxInput } from "@/lib/calc/inheritance-validate";
import { calcInheritanceTax } from "@/lib/tax-engine/inheritance-tax";
import type { EstateItem, FamilyBusinessInheritanceInput, Heir, InheritanceTaxInput } from "@/lib/tax-engine/types/inheritance-gift.types";
import { inheritanceTaxInputSchema } from "@/lib/validators/property-valuation-input";
import type { CalculationRecord } from "@/lib/storage/types";
import { FB_ADDITIONAL_MET } from "@/__tests__/_helpers/fb-additional-met";

const E = 100_000_000;
const A: Heir = { id: "A", relation: "child", name: "A", birthDate: "1980-01-01", isHeir: true };
const REASON = "scale_up_from_sme_unconfirmed";

type Additional = NonNullable<FamilyBusinessInheritanceInput["additionalFamilyBusinesses"]>[number];

const FB = (over: Partial<FamilyBusinessInheritanceInput> = {}): FamilyBusinessInheritanceInput => ({
  businessType: "corporate", operatingYears: 25, enterpriseSize: "medium", isEligibleIndustry: true,
  priorYearRevenue: 2000 * E, averageRevenue3Y: 2000 * E, totalAssets: 1000 * E,
  decedentMajorShareholdingMet: true, decedentCEORequirementMet: true, heirIsAdult: true, heirTwoYearEngagement: true,
  heirOfficerByFilingDeadline: true, heirCEOWithinTwoYears: true, unrelatedAssetsAcknowledged: true, postManagementAcknowledged: true,
  heirId: "A", ...over,
});
const stock = (id: string, value: number): EstateItem =>
  ({ id, category: "unlisted_stock", name: id, marketValue: value, familyBusinessCategory: "corporate_stock" }) as EstateItem;
const cash = (value: number): EstateItem => ({ id: "현금", category: "cash", name: "현금", marketValue: value }) as EstateItem;

function input(death: string, items: EstateItem[], fb: FamilyBusinessInheritanceInput): InheritanceTaxInput {
  return {
    decedentType: "resident", deathDate: death, estateItems: items, heirs: [A], funeralExpense: 0, funeralIncludesBongan: false,
    debts: 0, debtItems: [], preGiftsWithin10Years: [],
    deductionInput: { heirs: [A], familyBusiness: fb },
    creditInput: { isFiledOnTime: true, priorGifts: [] },
  } as InheritanceTaxInput;
}
const run = (...args: Parameters<typeof input>) => calcInheritanceTax(input(...args));
const pair = (r: ReturnType<typeof run>) => [r.deductionDetail.familyBusinessDeduction, r.finalTax];
const detail = (r: ReturnType<typeof run>) => r.deductionDetail.familyBusinessDetail!;

const single = [stock("주식", 100 * E), cash(50 * E)];
const two = [stock("주식", 100 * E), stock("주식2", 300 * E), cash(50 * E)];
const extra = (over: Partial<Additional> = {}): Additional =>
  ({ ...FB_ADDITIONAL_MET, operatingYears: 25, businessValue: 0, estateItemIds: ["주식2"], enterpriseSize: "medium", priorYearRevenue: 2000 * E, averageRevenue3Y: 2000 * E, totalAssets: 1000 * E, ...over });
/** 주 가업 12년 100억 + 추가 가업 25년 300억 */
const multi = (main: Partial<FamilyBusinessInheritanceInput>, add: Partial<Additional>) =>
  FB({ operatingYears: 12, additionalFamilyBusinesses: [extra(add)], ...main });

describe("단일 가업", () => {
  it("2016년 — 확인하지 않으면 0원과 이유, 확인하면 공제", () => {
    for (const death of ["2016-01-01", "2016-12-31"]) {
      const off = run(death, single, FB());
      expect(pair(off)).toEqual([0, 6_108_750_000]);
      expect(detail(off).ineligibleReasons).toEqual([REASON]);
      expect(pair(run(death, single, FB({ scaleUpFromSmeConfirmed: false })))).toEqual([0, 6_108_750_000]);
      expect(pair(run(death, single, FB({ scaleUpFromSmeConfirmed: true })))).toEqual([100 * E, 1_608_750_000]);
    }
  });

  it("2017.1.1.부터 — 새 칸은 값과 무관", () => {
    for (const v of [undefined, false, true]) {
      const r = run("2017-01-01", single, FB({ scaleUpFromSmeConfirmed: v }));
      expect(pair(r)).toEqual([100 * E, 1_662_375_000]);
      expect(detail(r).excludedBusinesses).toBeUndefined();
    }
  });

  it("2016년 중소기업은 영향 없음", () => {
    expect(pair(run("2016-06-01", single, FB({ enterpriseSize: "sme" })))).toEqual([100 * E, 1_608_750_000]);
  });

  it("다른 사유와 함께면 함께 적는다", () => {
    const r = run("2016-06-01", single, FB({ isEligibleIndustry: false }));
    expect(detail(r).ineligibleReasons).toEqual(["industry_not_eligible", REASON]);
  });

  it("2017년 — 추가 가업의 새 칸도 무관", () => {
    const off = run("2017-01-01", two, multi({}, {}));
    const bare = run("2017-01-01", two, multi({}, { enterpriseSize: undefined }));
    expect(pair(off)).toEqual(pair(bare));
    expect(off.deductionDetail.familyBusinessDeduction).toBe(400 * E);
  });
});

describe("복수 가업 — 기업마다 판정", () => {
  const at = (main: Partial<FamilyBusinessInheritanceInput>, add: Partial<Additional>) => run("2016-06-01", two, multi(main, add));

  it("주 가업만 제외 — 총한도도 남은 가업 기준", () => {
    const r = at({}, { enterpriseSize: "sme" });
    expect(pair(r)).toEqual([300 * E, 6_108_750_000]);
    expect(detail(r).eligible).toBe(true);
    expect(detail(r).ineligibleReasons).toBeUndefined();
    expect(detail(r).appliedCap).toBe(500 * E);
    expect(detail(r).finalValue).toBe(300 * E);
    expect(detail(r).appliedRate).toBe(1);
    expect(detail(r).operatingYears).toBe(25);
    expect(detail(r).excludedBusinesses).toEqual([{ label: "주 가업", reason: REASON }]);
    expect(detail(r).excludedEstateItemIds).toEqual(["주식"]);
    expect(detail(r).heirShare!.grossValue).toBe(300 * E);
  });

  it("추가 가업만 제외", () => {
    const r = at({ enterpriseSize: "sme" }, { label: "B법인" });
    expect(pair(r)).toEqual([100 * E, 15_108_750_000]);
    expect(detail(r).appliedCap).toBe(200 * E);
    expect(detail(r).appliedRate).toBe(1);
    expect(detail(r).excludedBusinesses).toEqual([{ label: "B법인", reason: REASON }]);
    expect(detail(r).excludedEstateItemIds).toEqual(["주식2"]);
    expect(detail(r).multipleBusinessDetail!.lineItems).toHaveLength(1);
  });

  it("전부 제외 / 전부 확인", () => {
    const none = at({}, {});
    expect(none.deductionDetail.familyBusinessDeduction).toBe(0);
    expect(detail(none).ineligibleReasons).toEqual([REASON]);
    const all = at({ scaleUpFromSmeConfirmed: true }, { scaleUpFromSmeConfirmed: true });
    expect(pair(all)).toEqual([400 * E, 1_608_750_000]);
    expect(detail(all).excludedBusinesses).toBeUndefined();
  });

  it("주 가업 제외 + 공제 전체에 걸리는 사유(상속인 18세 미만)면 0원", () => {
    const r = at({ heirIsAdult: false, heirIsAdultOverride: false }, { enterpriseSize: "sme" });
    expect(r.deductionDetail.familyBusinessDeduction).toBe(0);
    expect(detail(r).ineligibleReasons).toEqual([REASON, "heir_not_adult"]);
  });

  it("부표 1·이력 후보 — 뺀 가업의 재산과 상호를 쓰지 않는다", () => {
    for (const [main, add, kept, years] of [
      [{}, { enterpriseSize: "sme" }, "주식2", 25],
      [{ enterpriseSize: "sme" }, {}, "주식", 12],
    ] as const) {
      const fb = multi({ industryName: "주가업업종", ...main }, add);
      const result = run("2016-06-01", two, fb);
      const sheet = buildBesshi1Data(result, two, fb, [A], undefined, undefined, "2016-06-01")!;
      expect(sheet.assetRows.map((x) => x.note)).toEqual([kept]);
      expect(sheet.businessName).toBe(kept);
      expect(sheet.operatingYears).toBe(years);
      expect(sheet.isSme).toBe(true);
      // 주 가업을 빼면 주 가업의 식별정보를 다른 가업 칸에 적지 않는다
      expect(sheet.industry).toBe(kept === "주식2" ? undefined : "주가업업종");

      const record = { id: "r", title: "t", taxType: "inheritance", createdAt: "2016-07-01", inputData: { deathDate: "2016-06-01", stockItems: two }, resultData: result } as unknown as CalculationRecord;
      const { candidates } = filterFamilyBusinessInheritanceCandidates([record], "2026-01-01", "stock");
      expect(candidates[0].familyBusinessAssets.map((a) => a.itemId)).toEqual([kept]);
    }
  });
});

describe("⑧·⑫", () => {
  const building = (id: string): EstateItem =>
    ({ id, category: "real_estate_building", name: id, marketValue: 100 * E, familyBusinessCategory: "business_real_estate" }) as EstateItem;
  const assets = [building("공장"), building("공장2"), cash(50 * E)];
  const fb = (main: Partial<FamilyBusinessInheritanceInput>, add: Partial<Additional>) =>
    multi({ businessType: "individual", ...main }, { estateItemIds: ["공장2"], ...add });
  const parse = (death: string, f: FamilyBusinessInheritanceInput) => inheritanceTaxInputSchema.safeParse(input(death, assets, f));
  const paths = (r: ReturnType<typeof parse>) => (r.success ? [] : r.error.issues.map((i) => i.path.join(".")));
  const SIZE_PATH = "deductionInput.familyBusiness.additionalFamilyBusinesses.0.enterpriseSize";

  it("⑫ — 새 칸 3개가 살아남는다", () => {
    const ok = parse("2016-06-01", fb({ scaleUpFromSmeConfirmed: true }, { scaleUpFromSmeConfirmed: true }));
    expect(ok.error?.issues ?? []).toEqual([]);
    const got = ok.data!.deductionInput.familyBusiness!;
    expect(got.scaleUpFromSmeConfirmed).toBe(true);
    expect(got.additionalFamilyBusinesses![0]).toMatchObject({ enterpriseSize: "medium", scaleUpFromSmeConfirmed: true });
  });

  it("2016년 — 추가 가업의 규모 미선택은 막고, 확인 칸이 꺼진 것은 막지 않는다", () => {
    const missing = fb({}, { enterpriseSize: undefined });
    expect(paths(parse("2016-06-01", missing))).toEqual([SIZE_PATH]);
    expect(validateInheritanceTaxInput(input("2016-06-01", assets, missing))).toContain("추가 가업 1 — 기업 규모");
    const off = fb({}, {});
    expect(paths(parse("2016-06-01", off))).toEqual([]);
    expect(validateInheritanceTaxInput(input("2016-06-01", assets, off))).toBeNull();
  });

  it("2017년도 기업마다 규모를 묻는다 — 공제액 직접 입력은 묻지 않는다", () => {
    const missing = fb({}, { enterpriseSize: undefined });
    expect(paths(parse("2017-01-01", missing))).toEqual([SIZE_PATH]);
    expect(validateInheritanceTaxInput(input("2017-01-01", assets, missing))).toContain("추가 가업 1 — 기업 규모");
    const direct = input("2016-06-01", assets, missing);
    direct.deductionInput.familyBusinessDirectAmount = 10 * E;
    expect(paths(inheritanceTaxInputSchema.safeParse(direct))).toEqual([]);
    expect(validateInheritanceTaxInput(direct)).toBeNull();
  });
});

describe("반박 검토에서 나온 경계", () => {
  const B: Heir = { id: "B", relation: "child", name: "B", birthDate: "1982-01-01", isHeir: true };
  const notesOf = (death: string, items: EstateItem[], fb: FamilyBusinessInheritanceInput, manual: number) => {
    const i = input(death, items, fb);
    i.deductionInput.familyBusinessValue = manual;
    return buildBesshi1Data(calcInheritanceTax(i), items, fb, [A], undefined, undefined, death)!.notes!.join("\n");
  };
  const typedRow = (name: string) => `${name} 7,000,000,000원은 금액만 입력해 행이 없습니다`;

  it("부표 1 — 분류를 해제한 옛 자산 id가 남은 금액 입력 가업도 주석을 적는다", () => {
    const fb = FB({
      enterpriseSize: "sme", businessType: "individual",
      additionalFamilyBusinesses: [extra({ label: "B법인", businessValue: 70 * E, estateItemIds: ["옛자산"], enterpriseSize: "sme" })],
    });
    const unclassified = { ...stock("옛자산", 1 * E), familyBusinessCategory: undefined } as EstateItem;
    expect(notesOf("2020-06-01", [unclassified, cash(50 * E)], fb, 100 * E)).toContain(typedRow("B법인"));
  });

  it("부표 1 — 상호가 같은 가업 중 확인되지 않은 것만 뺀다", () => {
    const fb = FB({
      enterpriseSize: "sme",
      additionalFamilyBusinesses: [
        extra({ label: "한국", businessValue: 70 * E, estateItemIds: [], enterpriseSize: "sme" }),
        extra({ label: "한국", businessValue: 50 * E, estateItemIds: [] }),
      ],
    });
    expect(notesOf("2016-06-01", [cash(500 * E)], fb, 100 * E)).toContain(typedRow("한국"));
  });

  it("2016.2.4. 이전 — 버리는 직접 입력값은 「1명 전부」 판정을 건너뛰지 않는다", () => {
    const shared = { ...stock("주식2", 300 * E), heirAllocations: [{ heirId: "A", amount: 150 * E }, { heirId: "B", amount: 150 * E }] } as EstateItem;
    const items = [{ ...stock("주식", 100 * E), heirAllocations: [{ heirId: "A", amount: 100 * E }] } as EstateItem, shared, cash(50 * E)];
    for (const manual of [undefined, 100 * E]) {
      const i = input("2016-01-15", items, multi({}, { enterpriseSize: "sme" }));
      i.heirs = [A, B];
      i.deductionInput.heirs = [A, B];
      i.deductionInput.familyBusinessValue = manual;
      const r = calcInheritanceTax(i);
      expect(r.deductionDetail.familyBusinessDeduction).toBe(0);
      expect(detail(r).ineligibleReasons).toContain("heir_not_sole_successor");
    }
  });
});
