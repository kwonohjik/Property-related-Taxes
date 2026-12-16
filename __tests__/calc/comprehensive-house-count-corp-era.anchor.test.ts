/**
 * 집행기준 9-4의3-7(세율 적용 주택 수 제외)·9-4의4-1(일반 누진세율 법인) — anchor
 *
 * G-1 법인 연도: 2021·2022 귀속 목록 법인은 구 법 §9② 괄호로 §9① 각호(주택 수·조정 2주택 중과) → corporate_public,
 *     목록 밖은 단일세율. 2021 목록=1~5호, 2022=+6호·7호, 5의2호는 2023.2.28.~.
 *     수정 전 실측: 2021 종중 1주택 10억 3,603,600(법령상 단일세율 33,234,000) · 2022 주택조합 3주택 15,240,000(중과 30,240,000).
 * G-2 바목1)~4) · G-3 다목 — `rateCountExcludedCount` + `rateCountExclusionIssue`.
 *     수정 전 실측(대리값): 2026 3주택 15억+12억+3억 15,417,715(중과) → 3억 제외 시 14,913,715.
 * G-4 2021 상속 — 의제 없음, 구 영 §4의2③1호 단서(공동상속 지분 20% 이하 · 지분 공시 3억 이하) 세율 주택 수 제외만.
 */
import { describe, it, expect, vi } from "vitest";
import {
  resolveCorporateHousingClass,
  requiredCorporateReqKey,
} from "@/lib/tax-engine/comprehensive-corporate-class";
import {
  rateCountExclusionIssue,
  rateCountExcludedCount,
  type RateCountRequirementInput,
} from "@/lib/tax-engine/comprehensive-rate-count-requirements";
import {
  countsAsNormalHouse,
  section8para4RequirementIssue,
} from "@/lib/tax-engine/comprehensive-s84-requirements";
import { calculateComprehensiveTax } from "@/lib/tax-engine/comprehensive-tax";
import type { ComprehensiveTaxInput } from "@/lib/tax-engine/types/comprehensive.types";
import { comprehensiveTaxInputSchema } from "@/lib/validators/comprehensive-input";
import { callComprehensiveApi, validateOneHouseConsistency } from "@/lib/calc/comprehensive-api";
import { validateRateCountExclusions } from "@/lib/calc/comprehensive-rate-count";
import { defaultFormData, makeProperty } from "@/lib/stores/comprehensive-wizard-store";
import type { ComprehensiveFormData, PropertyEntry } from "@/lib/stores/comprehensive-wizard-store";
import type { CorporateHousingType } from "@/lib/tax-engine/types/comprehensive-corporate.types";

const run = (input: Partial<ComprehensiveTaxInput>) =>
  calculateComprehensiveTax({ isOneHouseOwner: false, ...input } as ComprehensiveTaxInput);
const house = (id: string, v: number, extra: Record<string, unknown> = {}) => ({
  propertyId: id, assessedValue: v, location: "metro" as const, exclusionType: "none" as const, ...extra,
});

// ── G-1 ──────────────────────────────────────────────────────────────────────

describe("G-1 법인 class — 연도별 목록 (구 영 §4의3·현행 §4의4)", () => {
  const T = true;
  it.each<[CorporateHousingType, number, boolean | undefined, string]>([
    ["clan", 2021, undefined, "corporate_special"],
    ["clan", 2022, undefined, "corporate_public"],
    ["clan", 2023, undefined, "corporate_general"],
    ["social_enterprise", 2021, T, "corporate_special"],
    ["social_enterprise", 2022, T, "corporate_public"],
    ["social_enterprise", 2022, false, "corporate_special"],
    ["urban_dev_operator", 2022, T, "corporate_special"],
    ["urban_dev_operator", 2023, T, "corporate_general"],
    ["private_rental_operator", 2021, T, "corporate_public"],
    ["private_rental_operator", 2021, false, "corporate_special"],
    ["public_interest_corp", 2021, false, "corporate_public"],
    ["public_interest_corp", 2022, T, "corporate_public"],
    ["housing_association", 2022, undefined, "corporate_public"],
    ["housing_association", 2026, undefined, "corporate_general"],
    ["general_corp", 2021, undefined, "corporate_special"],
  ])("%s · %i · 요건 %s → %s", (type, year, flag, expected) => {
    const reqs = {
      corpHoldsOnlyPublicPurposeHousing: flag,
      corpHoldsQualifyingRentalHousingOnly: flag,
      corpMeetsSocialEnterpriseRequirements: flag,
    };
    expect(resolveCorporateHousingClass(type, reqs, year)).toBe(expected);
  });

  it("연도 미전달은 현행 규칙 (하위 호환)", () => {
    expect(resolveCorporateHousingClass("clan")).toBe("corporate_general");
  });

  it("요건 질문 — 2022 이하 공익법인·도시개발·2021 사회적기업은 묻지 않는다", () => {
    expect(requiredCorporateReqKey("public_interest_corp", 2022)).toBeNull();
    expect(requiredCorporateReqKey("public_interest_corp", 2026)).toBe("corpHoldsOnlyPublicPurposeHousing");
    expect(requiredCorporateReqKey("urban_dev_operator", 2022)).toBeNull();
    expect(requiredCorporateReqKey("social_enterprise", 2021)).toBeNull();
    expect(requiredCorporateReqKey("social_enterprise", 2022)).toBe("corpMeetsSocialEnterpriseRequirements");
    expect(requiredCorporateReqKey("private_rental_operator", 2021)).toBe("corpHoldsQualifyingRentalHousingOnly");
  });
});

describe("G-1 엔진 세액 — 수정 전 실측 사례", () => {
  const corp = (year: number, type: CorporateHousingType, props: ReturnType<typeof house>[]) =>
    run({ assessmentYear: year, taxpayerType: "corporate", corporateHousingType: type, properties: props } as Partial<ComprehensiveTaxInput>);

  it("2021 종중 1주택 10억 = 일반법인과 같은 단일세율 + 안내", () => {
    const clan = corp(2021, "clan", [house("a", 1_000_000_000)]);
    const general = corp(2021, "general_corp", [house("a", 1_000_000_000)]);
    expect(clan.corporateHousingClass).toBe("corporate_special");
    expect(clan.grandTotal).toBe(general.grandTotal);
    expect(clan.grandTotal).toBe(33_234_000);
    expect(clan.warnings.join(" ")).toMatch(/2022\.2\.15\. 개정/);
  });

  it("2022 주택조합 3주택(각 10억) → §9① 2호 중과 30,240,000", () => {
    const r = corp(2022, "housing_association", [house("a", 1e9), house("b", 1e9), house("c", 1e9)]);
    expect(r.corporateHousingClass).toBe("corporate_public");
    expect(r.isMultiHouseRateApplied).toBe(true);
    expect(r.calculatedTax).toBe(30_240_000);
  });

  it("2026 주택조합 3주택 — 현행 §9②1호 일반세율 그대로 10,380,000", () => {
    const r = corp(2026, "housing_association", [house("a", 1e9), house("b", 1e9), house("c", 1e9)]);
    expect(r.corporateHousingClass).toBe("corporate_general");
    expect(r.calculatedTax).toBe(10_380_000);
  });

  it("2022 도시개발 사업시행자 → 단일세율 + 확인 필요 안내", () => {
    const r = run({ assessmentYear: 2022, taxpayerType: "corporate", corporateHousingType: "urban_dev_operator", corpHoldsQualifyingRentalHousingOnly: true, properties: [house("a", 1e9)] } as Partial<ComprehensiveTaxInput>);
    expect(r.corporateHousingClass).toBe("corporate_special");
    expect(r.warnings.join(" ")).toMatch(/2023\.2\.28\. 개정.*확인 필요/);
  });
});

// ── G-2·G-3 ──────────────────────────────────────────────────────────────────

describe("G-2·G-3 요건 판정 — rateCountExclusionIssue", () => {
  const base = (p: Partial<RateCountRequirementInput>): RateCountRequirementInput => ({
    assessedValue: 300_000_000, location: "non_metro", declared: true, ...p,
  });
  const small = (p: Partial<RateCountRequirementInput> = {}) => base({
    rateCountExclusionType: "small_new_build", location: "metro", area: 59.9, acquisitionDate: "2024-03-01",
    acquisitionPrice: 600_000_000, completionDate: "2024-02-01", ...p,
  });
  const issue = (p: RateCountRequirementInput, y = 2026) => rateCountExclusionIssue(p, y, `${y}-06-01`);

  it("소형 신축 — 연도·면적·가액·준공·취득 기간·확인 칸", () => {
    expect(issue(small())).toBeNull();
    expect(issue(small(), 2023)).toMatch(/2024 귀속부터/);
    expect(issue(small({ area: 60 }))).toBeNull();
    expect(issue(small({ area: 60.01 }))).toMatch(/60㎡ 이하/);
    expect(issue(small({ area: undefined }))).toMatch(/전용면적을 입력/);
    expect(issue(small({ acquisitionPrice: 600_000_001 }))).toMatch(/6억원/);
    expect(issue(small({ location: "non_metro", acquisitionPrice: 300_000_001 }))).toMatch(/3억원/);
    expect(issue(small({ completionDate: "2024-01-09" }))).toMatch(/준공된 주택만/);
    expect(issue(small({ acquisitionDate: "2024-01-09" }))).toMatch(/취득한 주택만/);
    expect(issue(small({ acquisitionDate: "2026-06-02" }))).toMatch(/과세기준일\(2026-06-01\) 뒤/);
    expect(issue(small({ declared: false }))).toMatch(/요건 확인 칸/);
  });

  it("준공 후 미분양 — 85㎡ · 6억(2026.2.27. 이후 취득 7억) · 수도권 밖", () => {
    const u = (p: Partial<RateCountRequirementInput>) => base({ rateCountExclusionType: "unsold_after_completion", area: 84, acquisitionDate: "2025-12-01", acquisitionPrice: 600_000_000, ...p });
    expect(issue(u({}))).toBeNull();
    expect(issue(u({ acquisitionPrice: 600_000_001 }))).toMatch(/6억원 이하/);
    expect(issue(u({ acquisitionDate: "2026-02-27", acquisitionPrice: 700_000_000 }))).toBeNull();
    expect(issue(u({ acquisitionDate: "2026-02-26", acquisitionPrice: 700_000_000 }))).toMatch(/6억원 이하/);
    expect(issue(u({ area: 85.01 }))).toMatch(/85㎡ 이하/);
    expect(issue(u({ location: "metro" }))).toMatch(/수도권 밖/);
  });

  it("인구감소지역 — 2026 귀속 · 2026.1.1. 이후 취득 · 4억(수도권 밖 9억) 기준시가·공시가격", () => {
    const d = (p: Partial<RateCountRequirementInput>) => base({ rateCountExclusionType: "population_decline", acquisitionDate: "2026-01-01", acquisitionStdPrice: 900_000_000, assessedValue: 900_000_000, ...p });
    expect(issue(d({}))).toBeNull();
    expect(issue(d({}), 2025)).toMatch(/2026 귀속부터/);
    expect(issue(d({ acquisitionDate: "2025-12-31" }))).toMatch(/2026\.1\.1\. 이후/);
    expect(issue(d({ acquisitionStdPrice: 900_000_001 }))).toMatch(/기준시가 합계가 9억원/);
    expect(issue(d({ assessedValue: 900_000_001 }))).toMatch(/공시가격이 9억원/);
    expect(issue(d({ location: "metro" }))).toMatch(/4억원/);
    expect(issue(d({ acquisitionStdPrice: undefined }))).toMatch(/기준시가 합계를 입력/);
  });

  it("인구감소관심지역 — 수도권 밖 · 4억", () => {
    const d = (p: Partial<RateCountRequirementInput>) => base({ rateCountExclusionType: "population_interest", acquisitionDate: "2026-02-01", acquisitionStdPrice: 400_000_000, assessedValue: 400_000_000, ...p });
    expect(issue(d({}))).toBeNull();
    expect(issue(d({ location: "metro" }))).toMatch(/수도권 밖/);
    expect(issue(d({ assessedValue: 400_000_001 }))).toMatch(/4억원/);
  });

  it("무허가 부속토지 — 2022 귀속부터 · 확인 칸만", () => {
    expect(issue(base({ rateCountExclusionType: "unlicensed_land" }), 2022)).toBeNull();
    expect(issue(base({ rateCountExclusionType: "unlicensed_land" }), 2021)).toMatch(/2022 귀속부터/);
    expect(issue(base({ rateCountExclusionType: "unlicensed_land", declared: false }), 2022)).toMatch(/요건 확인 칸/);
  });

  it("§8④2~4호 지정과는 함께 못 고른다 · 1호 부속토지와 다목은 함께 된다", () => {
    expect(issue(small({ section8para4Type: "inherited_house" }))).toMatch(/함께 고를 수 없습니다/);
    expect(issue(base({ rateCountExclusionType: "unlicensed_land", section8para4Type: "appurtenant_land_only" }))).toBeNull();
  });
});

describe("G-2·G-3 엔진 — 세율 주택 수", () => {
  const three = (third: Record<string, unknown>, extra: Partial<ComprehensiveTaxInput> = {}) =>
    run({ assessmentYear: 2026, properties: [house("a", 1_500_000_000), house("b", 1_200_000_000), house("c", 300_000_000, { location: "non_metro", ...third })], ...extra });

  it("2026 3주택 — 세 번째를 소형 신축으로 빼면 중과가 풀린다 (15,417,715 → 14,913,715)", () => {
    const counted = three({});
    const excluded = three({ rateCountExclusionType: "small_new_build" });
    expect(counted.isMultiHouseRateApplied).toBe(true);
    expect(excluded.isMultiHouseRateApplied).toBe(false);
    expect(counted.grandTotal).toBe(15_417_715);
    expect(excluded.grandTotal).toBe(14_913_715);
    expect(excluded.warnings.join(" ")).toMatch(/1채를 뺐습니다/);
  });

  it("법인에도 적용 — 일반법인 3주택 5% → 2주택 2.7%", () => {
    const corp = { taxpayerType: "corporate", corporateHousingType: "general_corp" } as Partial<ComprehensiveTaxInput>;
    expect(three({}, corp).appliedRate).toBe(0.05);
    expect(three({ rateCountExclusionType: "population_decline" }, corp).appliedRate).toBe(0.027);
  });

  it("rateCountExcludedCount — 합산배제 성립 주택·§8④2~4호 지정 주택은 세지 않는다", () => {
    const props = [
      { propertyId: "a", rateCountExclusionType: "small_new_build" },
      { propertyId: "b", rateCountExclusionType: "small_new_build" },
      { propertyId: "c", rateCountExclusionType: "small_new_build", section8para4Type: "inherited_house" },
      { propertyId: "d", rateCountExclusionType: "unlicensed_land", section8para4Type: "appurtenant_land_only" },
      { propertyId: "e" },
    ];
    expect(rateCountExcludedCount(props, new Set(["b"]))).toBe(2);
  });
});

// ── G-4 ──────────────────────────────────────────────────────────────────────

describe("G-4 2021 상속 — 구 §4의2③1호 단서 (지분 20% 이하 · 지분 공시 3억 이하 모두)", () => {
  const inh = (ratio: number | undefined, value: number) =>
    section8para4RequirementIssue({ section8para4Type: "inherited_house", assessedValue: value, location: "metro", inheritanceShareRatio: ratio }, 2021, "2021-06-01");

  it("요건 경계", () => {
    expect(inh(20, 1_500_000_000)).toBeNull();          // 지분 공시 3억
    expect(inh(20, 1_500_000_005)).toMatch(/20% 이하이면서/);
    expect(inh(20.01, 1_000_000_000)).toMatch(/20% 이하이면서/);
    expect(inh(undefined, 1_000_000_000)).toMatch(/지분율을 입력/);
  });

  it("엔진 — 의제 없이 세율 주택 수에서만 뺀다 (2021 3주택 → 2주택 일반세율, 기본공제 6억)", () => {
    const props = [house("a", 1_000_000_000), house("b", 900_000_000), house("c", 1_000_000_000, { section8para4Type: "inherited_house" })];
    const r = run({ assessmentYear: 2021, properties: props });
    const none = run({ assessmentYear: 2021, properties: props.map((p) => ({ ...p, section8para4Type: "none" as const })) });
    expect(none.isMultiHouseRateApplied).toBe(true);
    expect(r.isMultiHouseRateApplied).toBe(false);
    expect(r.basicDeduction).toBe(none.basicDeduction); // 의제(1세대 1주택 공제) 없음
    expect(r.section8para4Detail).toBeUndefined();
  });

  it("엔진 — 일반 1채 + 상속 지정 1채: 2021은 의제 없음(기본공제 6억) · 2022는 의제(11억)", () => {
    const props = [house("a", 1_000_000_000), house("b", 1_000_000_000, { section8para4Type: "inherited_house" })];
    const y2021 = run({ assessmentYear: 2021, properties: props });
    const y2022 = run({ assessmentYear: 2022, properties: props });
    expect(y2021.basicDeduction).toBe(600_000_000);
    expect(y2021.section8para4Detail).toBeUndefined();
    expect(y2022.basicDeduction).toBe(1_100_000_000);
  });

  it("1세대 1주택 정합 — 2021 상속 지정은 일반주택으로 센다 · 2022부터는 뺀다", () => {
    expect(countsAsNormalHouse("inherited_house", 2021)).toBe(true);
    expect(countsAsNormalHouse("inherited_house", 2022)).toBe(false);
    expect(countsAsNormalHouse("appurtenant_land_only", 2021)).toBe(false);
    const form = (year: string) => ({
      ...defaultFormData, assessmentYear: year, isOneHouseOwner: true,
      properties: [
        { ...makeProperty(), id: "a", assessedValue: "1,000,000,000" },
        { ...makeProperty(), id: "b", assessedValue: "1,000,000,000", section8para4Type: "inherited_house", inheritanceShareRatio: "20" },
      ],
    }) as ComprehensiveFormData;
    expect(validateOneHouseConsistency(form("2021"))).toMatch(/일반주택이 2채/);
    expect(validateOneHouseConsistency(form("2022"))).toBeNull();
  });
});

// ── ⑧ 화면 ↔ Zod 정합 (다목·바목) ─────────────────────────────────────────────

async function bodyOf(form: ComprehensiveFormData): Promise<Record<string, unknown>> {
  let body: Record<string, unknown> = {};
  vi.stubGlobal("fetch", vi.fn(async (_u: string, init: { body: string }) => {
    body = JSON.parse(init.body);
    return new Response(JSON.stringify({ data: {} }), { status: 200 });
  }));
  try {
    await callComprehensiveApi(form).catch(() => undefined);
  } finally {
    vi.unstubAllGlobals();
  }
  return body;
}

function formOf(year: string, special: Partial<PropertyEntry>, corporate = false): ComprehensiveFormData {
  return {
    ...defaultFormData,
    assessmentYear: year,
    taxpayerType: corporate ? "corporate" : "individual",
    properties: [
      { ...makeProperty(), id: "a", assessedValue: "1,500,000,000", location: "metro" },
      { ...makeProperty(), id: "b", assessedValue: "300,000,000", location: "non_metro", area: "59", ...special },
    ],
  } as ComprehensiveFormData;
}

const SMALL: Partial<PropertyEntry> = {
  rateCountExclusionType: "small_new_build", location: "metro", rateCountAcquisitionDate: "2024-05-01",
  rateCountAcquisitionPrice: "500,000,000", rateCountCompletionDate: "2024-04-01", rateCountDeclared: true,
};
const GRID: [string, string, Partial<PropertyEntry>, boolean, boolean][] = [
  ["2026 소형 신축 충족", "2026", SMALL, false, false],
  ["2026 소형 신축 확인 칸 미체크", "2026", { ...SMALL, rateCountDeclared: false }, false, true],
  ["2023 소형 신축", "2023", SMALL, false, true],
  ["2026 소형 신축 면적 70", "2026", { ...SMALL, area: "70" }, false, true],
  ["2026 미분양 수도권", "2026", { ...SMALL, rateCountExclusionType: "unsold_after_completion" }, false, true],
  ["2026 인구감소 충족", "2026", { rateCountExclusionType: "population_decline", rateCountAcquisitionDate: "2026-02-01", rateCountAcquisitionStdPrice: "300,000,000", rateCountDeclared: true }, false, false],
  ["2026 인구감소 기준시가 미입력", "2026", { rateCountExclusionType: "population_decline", rateCountAcquisitionDate: "2026-02-01", rateCountDeclared: true }, false, true],
  ["2022 무허가 부속토지", "2022", { rateCountExclusionType: "unlicensed_land", rateCountDeclared: true }, false, false],
  ["법인 2026 소형 신축 2023 준공", "2026", { ...SMALL, rateCountCompletionDate: "2023-12-01" }, true, true],
  ["합산배제 신청 주택에 남은 값 — 보내지 않음", "2026", { ...SMALL, rateCountDeclared: false, exclusionType: "employee_housing" }, false, false],
];

describe("⑧ 화면 검증 ↔ Zod — 같은 본문에 같은 판정", () => {
  it.each(GRID)("%s", async (_label, year, special, corporate, blocked) => {
    const form = formOf(year, special, corporate);
    const clientIssue = validateRateCountExclusions(form);
    const body = await bodyOf(form);
    const parsed = comprehensiveTaxInputSchema.safeParse(body);
    const rc = parsed.success ? [] : parsed.error.issues.filter((i) => i.path.join(".") === "properties.1.rateCountExclusionType");
    expect(clientIssue !== null).toBe(blocked);
    expect(rc.length > 0).toBe(blocked);
    if (clientIssue) expect(clientIssue).toContain(rc[0].message);
  });

  it("④ — 합산배제 신청 주택은 유형을 보내지 않는다", async () => {
    const body = await bodyOf(formOf("2026", { ...SMALL, exclusionType: "employee_housing" }));
    expect((body.properties as Record<string, unknown>[])[1].rateCountExclusionType).toBeUndefined();
  });
});
