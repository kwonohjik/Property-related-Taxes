/**
 * 조특법 1세대 1주택 의제 2종 anchor — §71의2② 인구감소지역 · §98의9② 준공후미분양 (계획서 Q-8·T-13)
 *
 * 세액 기대값은 엔진과 별개의 손계산(과표 만원 미만 절사 · 재산세 2채 60% · 재산세공제 반올림).
 * 취득일·가액 경계는 조특령 §68의2①·§98의8①과 부칙(제20617호 §8·§15, 제21223호 §14, 제35877호 §3, 제36127호 §21) 원문.
 */
import { describe, it, expect } from "vitest";
import { calculateComprehensiveTax } from "@/lib/tax-engine/comprehensive-tax";
import {
  creditApportionApplies,
  specialActCombinationIssue,
  specialActHouseIssue,
  type SpecialActHouseInput,
} from "@/lib/tax-engine/comprehensive-special-act-house";
import type { ComprehensiveProperty, ComprehensiveTaxInput, Section8Para4Type } from "@/lib/tax-engine/types/comprehensive.types";

const EOK = 100_000_000;
const d = (s: string) => new Date(s);
const run = (
  year: number,
  mainEok: number,
  type: Section8Para4Type,
  over: Partial<ComprehensiveTaxInput> = {},
  main: Partial<ComprehensiveProperty> = {},
  specialActAcquisitionDate = "2024-03-01",
) =>
  calculateComprehensiveTax({
    assessmentYear: year,
    isOneHouseOwner: false,
    properties: [
      { propertyId: "main", assessedValue: mainEok * EOK, residenceStatus: "resident", ...main },
      { propertyId: "sp", assessedValue: 3 * EOK, residenceStatus: "non_resident", section8para4Type: type, specialActAcquisitionDate },
    ],
    ...over,
  });
/** 2024~2027 모두 만 70세 이상 · 보유 10년 이상 */
const SENIOR = { birthDate: d("1950-01-01"), acquisitionDate: d("2008-01-01") };
const BOTH = ["population_decline_71_2", "unsold_98_9"] as const;

describe("2024~2026 귀속 — 12억 공제·세액공제, 안분 없음 (20억 + 3억 · 80%)", () => {
  it.each(BOTH.flatMap((t) => [2024, 2025, 2026].map((y) => [t, y] as const)))("%s %i → 662,824", (type, year) => {
    const r = run(year, 20, type, SENIOR);
    expect(r.basicDeduction).toBe(12 * EOK);
    expect(r.oneHouseDeduction?.apportionmentRatio).toBeUndefined();
    expect(r.totalHousingTax).toBe(662_824);
  });
  it("§8④ 의제(지방 저가)는 종전대로 안분 1,008,645 · 의제 없음 5,003,425", () => {
    expect(run(2026, 20, "regional_low_price", SENIOR).totalHousingTax).toBe(1_008_645);
    expect(run(2026, 20, "none", SENIOR).totalHousingTax).toBe(5_003_425);
  });
  it("2024 귀속에만 「2025.1.1. 이후 결정·경정」 고지", () => {
    const has = (y: number, t: Section8Para4Type) => run(y, 20, t, SENIOR).warnings.filter((w) => w.includes("결정하거나 경정하는 경우부터"));
    expect(has(2024, "population_decline_71_2")[0]).toContain("부칙 제8조");
    expect(has(2024, "unsold_98_9")[0]).toContain("부칙 제15조");
    expect(has(2025, "unsold_98_9")).toEqual([]);
  });
});

describe("2027 귀속부터 — 거주별 공제, §9⑦5·6호 안분", () => {
  it.each(BOTH)("T-13 12억(거주) + 3억, 세액공제 없음: %s 248,946 / 의제 없음 2,198,618", (type) => {
    const r = run(2027, 12, type);
    expect(r.basicDeduction).toBe(14 * EOK);
    expect(r.totalHousingTax).toBe(248_946);
    expect(run(2027, 12, "none").totalHousingTax).toBe(2_198_618);
  });
  it.each(BOTH)("20억(거주) + 3억 · 고령 40%% + 거주 5년 20%%: %s 안분 후 1,502,012", (type) => {
    const r = run(2027, 20, type, { ...SENIOR, acquisitionDate: d("2020-01-01"), oneHouseResidenceYears: 5 });
    expect(r.oneHouseDeduction?.combinedRate).toBeCloseTo(0.6);
    expect(r.oneHouseDeduction?.apportionmentRatio).toEqual({ mainHouseAssessedValue: 20 * EOK, totalAssessedValue: 23 * EOK });
    expect(r.totalHousingTax).toBe(1_502_012);
  });
  it("특례주택에 거주하면 비거주 공제 12억", () => {
    const r = calculateComprehensiveTax({
      assessmentYear: 2027,
      isOneHouseOwner: false,
      properties: [
        { propertyId: "main", assessedValue: 12 * EOK, residenceStatus: "non_resident" },
        { propertyId: "sp", assessedValue: 3 * EOK, residenceStatus: "resident", section8para4Type: "population_decline_71_2", specialActAcquisitionDate: "2025-03-01" },
      ],
    });
    expect(r.basicDeduction).toBe(12 * EOK);
    expect(r.totalHousingTax).toBe(746_836);
  });
});

describe("납세의무 기준(§7①) — 10억 비거주 + 3억 = 13억", () => {
  const over13 = (type: Section8Para4Type, acq: string) => run(2027, 10, type, {}, { residenceStatus: "non_resident" }, acq);
  it("2026.12.31.까지 취득한 인구감소지역주택(종전 문언 §8①1호): 9억 기준 254,833, 14억이면 0원 병기", () => {
    const r = over13("population_decline_71_2", "2026-12-31");
    expect(r.housingDeduction2027?.threshold).toBe(9 * EOK);
    expect(r.totalHousingTax).toBe(254_833);
    expect(r.alternativeHousingOutcomes).toEqual([{ id: "deemed_one_house_threshold", totalHousingTax: 0 }]);
  });
  it.each([
    ["population_decline_71_2", "2027-01-01"],
    ["unsold_98_9", "2024-03-01"],
  ] as const)("개정 문언(§7①1호) %s %s: 14억 기준 → 0원, 병기 없음", (type, acq) => {
    const r = over13(type, acq);
    expect(r.housingDeduction2027?.threshold).toBe(14 * EOK);
    expect(r.totalHousingTax).toBe(0);
    expect(r.alternativeHousingOutcomes ?? []).toEqual([]);
  });
});

describe("직전연도 상당액(2028 귀속) — 직전 2027의 기준·안분", () => {
  const prior = (type: Section8Para4Type, acq: string) =>
    run(
      2028,
      10,
      type,
      {
        previousYearAuto: {
          assessedValue: 13 * EOK,
          priorHouseValues: [10 * EOK, 3 * EOK],
          priorHouseResident: [false, false],
          priorSection8Para4Value: 3 * EOK,
          isOneHouseOwner: true,
        },
      },
      { residenceStatus: "non_resident" },
      acq,
    ).previousYearEquivalent?.comprehensiveTaxEquiv;
  it("9억 기준이면 과세, 14억 기준이면 0원", () => {
    expect(prior("population_decline_71_2", "2026-12-31")).toBe(212_361);
    expect(prior("population_decline_71_2", "2027-01-01")).toBe(0);
    expect(prior("unsold_98_9", "2024-03-01")).toBe(0);
  });
  it("안분 규칙은 직전연도 법을 따른다", () => {
    expect(BOTH.map((t) => [creditApportionApplies(t, 2026), creditApportionApplies(t, 2027)])).toEqual([[false, true], [false, true]]);
    expect(creditApportionApplies("regional_low_price", 2022)).toBe(true);
    expect(creditApportionApplies("none", 2027)).toBe(false);
  });
});

describe("요건 — 인구감소지역 주택 (조특령 §68의2①)", () => {
  const ok: SpecialActHouseInput = {
    section8para4Type: "population_decline_71_2",
    assessedValue: 3 * EOK,
    location: "non_metro",
    specialActAcquisitionDate: "2024-03-01",
    specialActAcquisitionStdPrice: 3 * EOK,
    specialActRegion: "decline",
    specialActDeclared: true,
  };
  const issue = (over: Partial<SpecialActHouseInput>, year = 2027) => specialActHouseIssue({ ...ok, ...over }, year, `${year}-06-01`);
  it("취득기간 경계 2024.1.4.~2029.12.31.", () => {
    expect(issue({ specialActAcquisitionDate: "2024-01-03" })).toContain("2024.1.4.~2029.12.31.");
    expect(issue({ specialActAcquisitionDate: "2024-01-04" })).toBeNull();
    expect(issue({ specialActAcquisitionDate: "2029-12-31" }, 2030)).toBeNull();
    expect(issue({ specialActAcquisitionDate: "2030-01-01" }, 2030)).toContain("2029.12.31.");
  });
  it("2023 귀속은 대상이 아니고 2024 귀속부터 된다 · 과세기준일 뒤 취득은 안 된다", () => {
    expect(issue({}, 2023)).toContain("2024 귀속부터");
    expect(issue({}, 2024)).toBeNull();
    expect(issue({ specialActAcquisitionDate: "2024-06-02" }, 2024)).toContain("과세기준일");
  });
  it("비수도권 9억은 2025.8.14. 이후 취득분, 그 전은 4억 — 취득일·과세기준일 둘 다", () => {
    const nine = { specialActAcquisitionStdPrice: 9 * EOK, assessedValue: 9 * EOK };
    expect(issue({ ...nine, specialActAcquisitionDate: "2025-08-14" })).toBeNull();
    expect(issue({ ...nine, specialActAcquisitionDate: "2025-08-13" })).toContain("4억원 이하");
    expect(issue({ ...nine, specialActAcquisitionStdPrice: 9 * EOK + 1, specialActAcquisitionDate: "2025-08-14" })).toContain("취득일 현재 기준시가");
    expect(issue({ ...nine, assessedValue: 9 * EOK + 1, specialActAcquisitionDate: "2025-08-14" })).toContain("과세기준일 현재 공시가격");
  });
  it("수도권(접경지역)은 취득일과 관계없이 4억", () => {
    const metro = { location: "metro" as const, specialActAcquisitionDate: "2026-03-01" };
    expect(issue({ ...metro, assessedValue: 4 * EOK, specialActAcquisitionStdPrice: 4 * EOK })).toBeNull();
    expect(issue({ ...metro, specialActAcquisitionStdPrice: 4 * EOK + 1 })).toContain("4억원 이하");
  });
  it("관심지역 — 수도권 밖 · 4억 · 2025.11.28. 전 불가 · 지정 고시(2026.1.1.) 전 취득은 확인 필요", () => {
    const interest = (date: string, over: Partial<SpecialActHouseInput> = {}) => issue({ specialActRegion: "interest", specialActAcquisitionDate: date, ...over });
    expect(interest("2025-11-27")).toContain("부칙 제14조");
    expect(interest("2025-12-31")).toContain("확인 필요");
    expect(interest("2026-01-01")).toBeNull();
    expect(interest("2026-01-01", { location: "metro" })).toContain("수도권 밖");
    expect(interest("2026-01-01", { specialActAcquisitionStdPrice: 4 * EOK + 1 })).toContain("4억원 이하");
  });
  it("지역·취득일·기준시가·확인 칸은 비워 둘 수 없다", () => {
    expect(issue({ specialActRegion: undefined })).toContain("선택해야");
    expect(issue({ specialActAcquisitionDate: undefined })).toContain("취득일을 입력");
    expect(issue({ specialActAcquisitionStdPrice: undefined })).toContain("기준시가 합계를 입력");
    expect(issue({ specialActDeclared: false })).toContain("확인 칸");
  });
});

describe("요건 — 준공후미분양주택 (조특령 §98의8①)", () => {
  const ok: SpecialActHouseInput = {
    section8para4Type: "unsold_98_9",
    assessedValue: 3 * EOK,
    location: "non_metro",
    area: 85,
    specialActAcquisitionDate: "2024-03-01",
    specialActAcquisitionPrice: 6 * EOK,
    specialActDeclared: true,
  };
  const issue = (over: Partial<SpecialActHouseInput>, year = 2028) => specialActHouseIssue({ ...ok, ...over }, year, `${year}-06-01`);
  it("취득기간 경계 2024.1.10.~2027.12.31.", () => {
    expect(issue({ specialActAcquisitionDate: "2024-01-09" })).toContain("2024.1.10.~2027.12.31.");
    expect(issue({ specialActAcquisitionDate: "2024-01-10" })).toBeNull();
    expect(issue({ specialActAcquisitionDate: "2027-12-31" })).toBeNull();
    expect(issue({ specialActAcquisitionDate: "2028-01-01" })).toContain("2027.12.31.");
  });
  it("취득가액 7억은 2026.2.27. 이후 취득분, 그 전은 6억", () => {
    const price = (specialActAcquisitionDate: string, p: number) => issue({ specialActAcquisitionDate, specialActAcquisitionPrice: p });
    expect(price("2026-02-26", 6 * EOK)).toBeNull();
    expect(price("2026-02-26", 6 * EOK + 1)).toContain("6억원 이하");
    expect(price("2026-02-27", 7 * EOK)).toBeNull();
    expect(price("2026-02-27", 7 * EOK + 1)).toContain("7억원 이하");
  });
  it("수도권 밖 · 85㎡ 이하 · 확인 칸", () => {
    expect(issue({ location: "metro" })).toContain("수도권 밖");
    expect(issue({ area: 85.01 })).toContain("85㎡");
    expect(issue({ area: undefined })).toContain("전용면적을 입력");
    expect(issue({ specialActAcquisitionPrice: undefined })).toContain("취득가액을 입력");
    expect(issue({ specialActDeclared: undefined })).toContain("확인 칸");
  });
});

describe("특례주택끼리의 중첩", () => {
  it("인구감소지역 2채 → 「1채」 · 그 밖의 겹침 → 확인 필요 · 한 채거나 §8④끼리면 통과", () => {
    expect(specialActCombinationIssue(["none", "population_decline_71_2", "population_decline_71_2"])).toMatchObject({ index: 2, message: expect.stringContaining("1채를 취득") });
    expect(specialActCombinationIssue(["unsold_98_9", undefined, "unsold_98_9"])).toMatchObject({ index: 2, message: expect.stringContaining("확인 필요") });
    expect(specialActCombinationIssue(["inherited_house", "unsold_98_9"])).toMatchObject({ index: 1 });
    expect(specialActCombinationIssue(["none", "unsold_98_9"])).toBeNull();
    expect(specialActCombinationIssue(["inherited_house", "temporary_two_house"])).toBeNull();
  });
});

describe("세율 주택 수 — 의제만으로는 빠지지 않고, 바목 지정은 함께 쓸 수 있다", () => {
  it("바목으로 지정하면 2채 중 1채가 빠진다", () => {
    const r = calculateComprehensiveTax({
      assessmentYear: 2026,
      isOneHouseOwner: false,
      properties: [
        { propertyId: "main", assessedValue: 20 * EOK },
        { propertyId: "sp", assessedValue: 3 * EOK, section8para4Type: "unsold_98_9", rateCountExclusionType: "unsold_after_completion" },
      ],
    });
    expect(r.warnings.some((w) => w.includes("세율 적용 주택 수에서 1채를 뺐습니다"))).toBe(true);
  });
});
