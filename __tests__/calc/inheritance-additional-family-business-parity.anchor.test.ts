/**
 * 추가 가업 행의 입력 검사 — 화면(⑧)과 서버(⑫)가 같은 결과를 낸다.
 * 공제액을 직접 입력하면 추가 가업의 연수만 쓴다(한도) — 가액·재산은 묻지 않는다.
 */
import { describe, expect, it } from "vitest";

import { validateInheritanceTaxInput } from "@/lib/calc/inheritance-validate";
import type { EstateItem, FamilyBusinessInheritanceInput, Heir, InheritanceDeductionInput, InheritanceTaxInput } from "@/lib/tax-engine/types/inheritance-gift.types";
import { inheritanceTaxInputSchema } from "@/lib/validators/property-valuation-input";

const E = 100_000_000;
const heirs: Heir[] = ["A", "B"].map((id) => ({ id, relation: "child", name: id, birthDate: "1980-01-01", isHeir: true }));
const factory = (id: string): EstateItem =>
  ({ id, category: "real_estate_building", name: id, marketValue: 100 * E, areaSqm: 1000, familyBusinessCategory: "business_real_estate" }) as EstateItem;
const FB: FamilyBusinessInheritanceInput = {
  businessType: "individual", operatingYears: 25, enterpriseSize: "sme", totalAssets: 1000 * E, isEligibleIndustry: true,
  decedentCEORequirementMet: true, heirIsAdult: true, heirTwoYearEngagement: true, heirOfficerByFilingDeadline: true,
  heirCEOWithinTwoYears: true, unrelatedAssetsAcknowledged: true, postManagementAcknowledged: true, heirId: "A",
};

type Row = NonNullable<FamilyBusinessInheritanceInput["additionalFamilyBusinesses"]>[number];

function run(di: Partial<InheritanceDeductionInput>, row: Row) {
  const input = {
    decedentType: "resident", deathDate: "2026-06-01", estateItems: [factory("공장"), factory("창고")], heirs, funeralExpense: 0,
    funeralIncludesBongan: false, debts: 0, debtItems: [], preGiftsWithin10Years: [],
    deductionInput: { heirs, familyBusiness: { ...FB, additionalFamilyBusinesses: [row] }, ...di }, creditInput: { isFiledOnTime: true },
  } as InheritanceTaxInput;
  const parsed = inheritanceTaxInputSchema.safeParse(input);
  return {
    screen: validateInheritanceTaxInput(input),
    server: parsed.success ? [] : parsed.error.issues.map((x) => x.message),
  };
}

const MODES: [string, Partial<InheritanceDeductionInput>][] = [
  ["자산 자동", {}],
  ["가액 직접", { familyBusinessValue: 100 * E }],
  ["공제액 직접", { familyBusinessDirectAmount: 5 * E }],
  ["가액+공제액 직접", { familyBusinessValue: 100 * E, familyBusinessDirectAmount: 5 * E }],
];
const ROWS: [string, Row][] = [0, 9, 10, 20].flatMap((operatingYears) =>
  [0, 50 * E].flatMap((businessValue) =>
    ([undefined, [], ["창고"], ["없는자산"]] as const).map((ids): [string, Row] => [
      `${operatingYears}년 · 가액 ${businessValue / E}억 · 연결 ${ids === undefined ? "없음" : JSON.stringify(ids)}`,
      { operatingYears, businessValue, ...(ids ? { estateItemIds: [...ids] } : {}) },
    ]),
  ),
);

describe.each(MODES)("%s — ⑧과 ⑫가 같다", (_mode, di) => {
  it.each(ROWS)("%s", (_name, row) => {
    const { screen, server } = run(di, row);
    if (screen === null) expect(server).toEqual([]);
    else expect(server).toContain(screen);
  });
});

describe("규칙", () => {
  const yearsOnly: Row = { operatingYears: 20, businessValue: 0 };
  const underTenWithValue: Row = { operatingYears: 9, businessValue: 50 * E };

  it.each(MODES.slice(2))("%s — 연수만 있는 행과 10년 미만 + 가액은 막지 않는다", (_mode, di) => {
    for (const row of [yearsOnly, underTenWithValue]) expect(run(di, row)).toEqual({ screen: null, server: [] });
  });

  it.each(MODES.slice(0, 2))("%s — 연수만 있는 행은 재산을 고르라고 막는다", (_mode, di) => {
    expect(run(di, yearsOnly).screen).toContain("이 가업의 재산을 고르세요");
  });

  it.each(MODES.slice(0, 2))("%s — 10년 미만 + 가액은 가업이 아니다", (_mode, di) => {
    const { screen, server } = run(di, underTenWithValue);
    expect(screen).toContain("영위 10년 미만은 가업이 아닙니다");
    expect(server).toContain(screen);
  });
});
