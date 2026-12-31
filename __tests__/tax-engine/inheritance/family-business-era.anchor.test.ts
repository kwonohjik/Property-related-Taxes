/**
 * 가업상속공제 상속개시일 시기 게이트 — 조세포탈(2020.1.1.)·기회발전특구(2024.2.29.)·
 * 개인가업 담보채무 차감(2017.2.7.)·중견 매출 판정 연도(2017.1.1.)
 */
import { describe, expect, it } from "vitest";

import { buildBesshi1Data } from "@/lib/calc/deduction-besshi-data";
import { familyBusinessReasonLabel } from "@/lib/calc/family-business-reason-label";
import { validateFamilyBusinessEnterpriseSize } from "@/lib/calc/inheritance-validate-items";
import { deductFromFamilyBusinessAsset } from "@/lib/tax-engine/deductions/family-business-value";
import { calcInheritanceTax } from "@/lib/tax-engine/inheritance-tax";
import type { DebtItem, EstateItem, FamilyBusinessInheritanceInput, Heir, InheritanceTaxInput } from "@/lib/tax-engine/types/inheritance-gift.types";
import { inheritanceTaxInputSchema } from "@/lib/validators/property-valuation-input";

const E = 100_000_000;
const A: Heir = { id: "A", relation: "child", name: "A", birthDate: "1980-01-01", isHeir: true };

const FB = (over: Partial<FamilyBusinessInheritanceInput> = {}): FamilyBusinessInheritanceInput => ({
  businessType: "corporate", operatingYears: 25, enterpriseSize: "sme", totalAssets: 1000 * E, isEligibleIndustry: true,
  decedentMajorShareholdingMet: true, decedentCEORequirementMet: true, heirIsAdult: true, heirTwoYearEngagement: true,
  heirOfficerByFilingDeadline: true, heirCEOWithinTwoYears: true, unrelatedAssetsAcknowledged: true, postManagementAcknowledged: true,
  heirId: "A", ...over,
});
const stock = (value: number): EstateItem =>
  ({ id: "주식", category: "unlisted_stock", name: "가업주식", marketValue: value, familyBusinessCategory: "corporate_stock" }) as EstateItem;
const cash = (value: number): EstateItem => ({ id: "현금", category: "cash", name: "현금", marketValue: value }) as EstateItem;

function input(death: string, items: EstateItem[], fb: FamilyBusinessInheritanceInput, debtItems: DebtItem[] = []): InheritanceTaxInput {
  return {
    decedentType: "resident", deathDate: death, estateItems: items, heirs: [A], funeralExpense: 0, funeralIncludesBongan: false,
    debts: 0, debtItems, preGiftsWithin10Years: [],
    deductionInput: { heirs: [A], familyBusiness: fb },
    creditInput: { isFiledOnTime: true, priorGifts: [] },
  } as InheritanceTaxInput;
}
const run = (...args: Parameters<typeof input>) => calcInheritanceTax(input(...args));
const pair = (r: ReturnType<typeof run>) => [r.deductionDetail.familyBusinessDeduction, r.finalTax];
const detail = (r: ReturnType<typeof run>) => r.deductionDetail.familyBusinessDetail!;

describe("N-64 조세포탈·기회발전특구 시기", () => {
  const items = [stock(100 * E), cash(100 * E)];
  const fraud = FB({ hasTaxFraudConviction: true });

  it("조세포탈 배제는 2020.1.1. 이후 상속부터 (법률 제16846호 부칙 §4)", () => {
    expect(pair(run("2019-12-31", items, fraud))).toEqual([100 * E, 4_158_875_000]);
    const on = run("2020-01-01", items, fraud);
    expect(pair(on)).toEqual([0, 9_008_875_000]);
    expect(detail(on).ineligibleReasons).toEqual(["tax_fraud_conviction"]);
  });

  it("기회발전특구 면제는 2024.2.29. 이후 상속부터 (대통령령 제34267호 부칙 §2)", () => {
    const ofz = FB({ heirCEOWithinTwoYears: false, isInOpportunityDevelopmentZone: true, ofzWorkforceRatio50PlusMet: true });
    const before = run("2024-02-28", items, ofz);
    expect(pair(before)).toEqual([0, 9_008_875_000]);
    expect(detail(before).ineligibleReasons).toEqual(["heir_ceo_not_scheduled"]);
    expect(detail(before).ofzExemptionActive).toBeUndefined();
    const on = run("2024-02-29", items, ofz);
    expect(pair(on)).toEqual([100 * E, 4_158_875_000]);
    expect(detail(on).ofzExemptionActive).toBe(true);
  });
});

describe("N-66 개인가업 담보채무 차감은 2017.2.7. 이후 상속부터 (대통령령 제27835호)", () => {
  const factory = { id: "공장", category: "real_estate_building", name: "공장", marketValue: 100 * E, mortgageAmount: 40 * E, familyBusinessCategory: "business_real_estate" } as EstateItem;
  const debt = [{ id: "d", name: "차입금", amount: 40 * E, category: "financial" }] as DebtItem[];
  const at = (death: string) => run(death, [factory, cash(100 * E)], FB({ businessType: "individual" }), debt);

  it("결정세액까지", () => {
    expect(pair(at("2016-06-01"))).toEqual([100 * E, 2_058_750_000]);
    expect(pair(at("2017-02-06"))).toEqual([100 * E, 2_127_375_000]);
    expect(pair(at("2017-02-07"))).toEqual([60 * E, 3_987_375_000]);
  });

  it("자산 1건 — 법인 주식의 사업무관자산 차감은 시기와 무관", () => {
    const own = { ...factory, mortgageAmount: 3 * E } as EstateItem;
    expect(deductFromFamilyBusinessAsset(own, 10 * E, "2017-02-06")).toBe(10 * E);
    expect(deductFromFamilyBusinessAsset(own, 10 * E, "2017-02-07")).toBe(7 * E);
    expect(deductFromFamilyBusinessAsset(own, 10 * E)).toBe(7 * E);
    const corp = { ...stock(10 * E), corporateTotalAssets: 100 * E, corporateNonBusinessAssets: { nonBusinessLand: 40 * E } } as EstateItem;
    for (const d of ["2017-02-06", "2017-02-07", undefined]) expect(deductFromFamilyBusinessAsset(corp, 10 * E, d)).toBe(6 * E);
  });
});

describe("N-78 중견 매출 — 2016.12.31.까지 직전 사업연도, 2017.1.1.부터 3개년 평균", () => {
  const items = [stock(100 * E), cash(50 * E)];
  const medium = (over: Partial<FamilyBusinessInheritanceInput>) =>
    FB({ enterpriseSize: "medium", totalAssets: undefined, ...over });
  const at = (death: string, over: Partial<FamilyBusinessInheritanceInput>) => run(death, items, medium(over));
  const notice = "2017.1.1.~2.6. 상속";

  it("2016년 — 직전 사업연도 매출액", () => {
    // 2016년 중견은 「규모의 확대 등」 확인이 있어야 한다 (family-business-2016-scale-up.anchor.test.ts)
    const at2016 = (death: string, over: Partial<FamilyBusinessInheritanceInput>) =>
      at(death, { scaleUpFromSmeConfirmed: true, ...over });
    const over = at2016("2016-06-01", { priorYearRevenue: 4000 * E, averageRevenue3Y: 2333 * E });
    expect(pair(over)).toEqual([0, 6_108_750_000]);
    expect(detail(over).ineligibleReasons).toEqual(["enterprise_size_exceeded"]);
    expect(pair(at2016("2016-06-01", { priorYearRevenue: 2999 * E, averageRevenue3Y: 4000 * E }))).toEqual([100 * E, 1_608_750_000]);
    expect(at2016("2016-12-31", { priorYearRevenue: 3000 * E }).deductionDetail.familyBusinessDeduction).toBe(0);
    expect(at2016("2016-12-31", { priorYearRevenue: 2999 * E }).deductionDetail.familyBusinessDeduction).toBe(100 * E);
  });

  it("2017.1.1.부터 — 3개년 평균 (법률 제14388호 부칙 §2)", () => {
    expect(at("2017-01-01", { averageRevenue3Y: 2999 * E, priorYearRevenue: 4000 * E }).deductionDetail.familyBusinessDeduction).toBe(100 * E);
    expect(at("2017-01-01", { averageRevenue3Y: 3000 * E, priorYearRevenue: 2000 * E }).deductionDetail.familyBusinessDeduction).toBe(0);
  });

  it("2017.1.1.~2.6.은 법과 영의 문언이 달라 「확인 필요」를 적는다", () => {
    const w = (death: string, over: Partial<FamilyBusinessInheritanceInput> = {}) =>
      run(death, items, medium({ averageRevenue3Y: 2000 * E, priorYearRevenue: 2000 * E, ...over })).warnings.join();
    expect(w("2016-12-31")).not.toContain(notice);
    expect(w("2017-01-01")).toContain(notice);
    expect(w("2017-01-01")).toContain("확인 필요");
    expect(w("2017-02-06", { averageRevenue3Y: 3000 * E })).toContain(notice);
    expect(w("2017-02-07")).not.toContain(notice);
    expect(run("2017-01-01", items, FB()).warnings.join()).not.toContain(notice);
  });

  it("⑧ — 시기에 맞는 칸을 요구한다", () => {
    const avg = { enterpriseSize: "medium" as const, averageRevenue3Y: 0 };
    const prior = { enterpriseSize: "medium" as const, priorYearRevenue: 0 };
    expect(validateFamilyBusinessEnterpriseSize(avg, "2016-12-31")).toContain("직전 사업연도 매출액");
    expect(validateFamilyBusinessEnterpriseSize(avg, "2016-12-31")).toContain("구 상증법 §18②1호·구 상증령 §15③");
    expect(validateFamilyBusinessEnterpriseSize(prior, "2016-12-31")).toBeNull();
    expect(validateFamilyBusinessEnterpriseSize(prior, "2017-01-01")).toContain("직전 3년 평균 매출액");
    expect(validateFamilyBusinessEnterpriseSize(avg, "2017-01-01")).toBeNull();
    expect(validateFamilyBusinessEnterpriseSize(avg)).toBeNull();
  });

  it("⑫ — 새 칸이 살아남고, 같은 누락 안내는 한 번만", () => {
    // ⑫는 비상장주식 평가 입력도 요구하므로 규모 요건만 보는 여기서는 현금만 넣는다
    const assets = [cash(150 * E)];
    const parse = (death: string, fb: FamilyBusinessInheritanceInput) => inheritanceTaxInputSchema.safeParse(input(death, assets, fb));
    const ok = parse("2016-06-01", medium({ priorYearRevenue: 2000 * E }));
    expect(ok.error?.issues ?? []).toEqual([]);
    expect(ok.data!.deductionInput.familyBusiness!.priorYearRevenue).toBe(2000 * E);
    const paths = (r: ReturnType<typeof parse>) => (r.success ? [] : r.error.issues.map((i) => i.path.join(".")));
    expect(paths(parse("2016-12-31", medium({ averageRevenue3Y: 2000 * E })))).toEqual(["deductionInput.familyBusiness.priorYearRevenue"]);
    expect(paths(parse("2017-01-01", medium({ priorYearRevenue: 2000 * E })))).toEqual(["deductionInput.familyBusiness.averageRevenue3Y"]);
    // 공제액 직접 입력 방식에서도 요구한다 (⑧과 같다)
    const direct = input("2016-06-01", assets, medium({}));
    direct.deductionInput.familyBusinessDirectAmount = 10 * E;
    expect(paths(inheritanceTaxInputSchema.safeParse(direct))).toContain("deductionInput.familyBusiness.priorYearRevenue");
  });

  it("사유 문구", () => {
    const label = (deathDate: string) => familyBusinessReasonLabel("enterprise_size_exceeded", { deathDate, isMedium: true });
    expect(label("2016-12-31")).toBe("직전 사업연도 매출액이 3천억원 이상 (구 상증법 §18②1호·구 상증령 §15③)");
    expect(label("2017-01-01")).toContain("직전 3개 사업연도 평균 매출액");
  });

  it("부표 1 — 2016년 상속은 3개 사업연도 평균 칸을 비우고 주석을 단다", () => {
    const sheet = (death: string) => {
      const fb = medium({ priorYearRevenue: 2000 * E, averageRevenue3Y: 2500 * E, scaleUpFromSmeConfirmed: true });
      return buildBesshi1Data(run(death, items, fb), items, fb, [A], undefined, undefined, death)!;
    };
    expect(sheet("2016-12-31").avgRevenue3Y).toBeUndefined();
    expect((sheet("2016-12-31").notes ?? []).join()).toContain("직전 사업연도 매출액으로 판정");
    expect(sheet("2017-01-01").avgRevenue3Y).toBe(2500 * E);
    expect((sheet("2017-01-01").notes ?? []).join()).not.toContain("직전 사업연도 매출액으로 판정");
  });

  it("중견 여부를 결과에 남긴다 — 200% 판정이 없는 시기에도", () => {
    expect(detail(at("2018-06-01", { averageRevenue3Y: 3000 * E })).enterpriseSize).toBe("medium");
  });
});
