/**
 * 공동명의 1주택 두 방식 비교 anchor — 종합부동산세법 §10의2② (법률 제22153호, 2027 귀속부터).
 *
 * 기대값은 엔진과 따로 짠 스크립트로 계산했다(계획서 §3.6·T-11·T-12 — 재산세 비율 60%, 공정시장가액비율 70%).
 */
import { describe, it, expect } from "vitest";
import { calculateComprehensiveTax } from "@/lib/tax-engine/comprehensive-tax";
import type { ComprehensiveProperty, ComprehensiveTaxInput } from "@/lib/tax-engine/types/comprehensive.types";

const EOK = 100_000_000;
const AGE_70 = new Date("1955-03-01");
const run = (eok: number, over: Partial<ComprehensiveTaxInput> = {}, house: Partial<ComprehensiveProperty> = {}) =>
  calculateComprehensiveTax({
    assessmentYear: 2027,
    isOneHouseOwner: false,
    isJointOwnershipSpecialCase: true,
    jointApplicantRatio: 0.5,
    oneHouseResidenceYears: 0,
    properties: [{ propertyId: "a", assessedValue: Math.round(eok * EOK), residenceStatus: "non_resident", ...house }],
    ...over,
  });

describe("적은 금액이 결정세액 (24억·비거주·50:50)", () => {
  it("공제율 40%: 각각 2,381,760 < 특례 2,822,400 → 합계 2,858,112", () => {
    const r = run(24, { birthDate: AGE_70 });
    expect(r.jointComparison).toEqual({
      applicantRatio: 0.5,
      applicantTax: 1_190_880,
      spouseTax: 1_190_880,
      separateTax: 2_381_760,
      specialTax: 2_822_400,
      applied: "separate",
    });
    expect(r.determinedHousingTax).toBe(2_381_760);
    expect(r.housingRuralSpecialTax).toBe(476_352);
    expect(r.totalHousingTax).toBe(2_858_112);
  });
  it("공제율 80%(고령자 40% + 거주 10년 40%): 특례 940,800 → 1,128,960", () => {
    const r = run(24, { birthDate: AGE_70, oneHouseResidenceYears: 10 });
    expect(r.jointComparison).toMatchObject({ separateTax: 2_381_760, specialTax: 940_800, applied: "special" });
    expect(r.totalHousingTax).toBe(1_128_960);
  });
  it("거주·세액공제 없음: 각각 공제 9억 → 1,141,056", () => {
    const r = run(24, {}, { residenceStatus: "resident" });
    expect(r.jointComparison).toMatchObject({ separateTax: 950_880, specialTax: 3_220_000 });
    expect(r.totalHousingTax).toBe(1_141_056);
  });
});

describe("지분율에 따라 갈린다", () => {
  it("70:30이면 24억은 배우자 몫 7.2억이 기준 이하(0원)지만 신청인 세액이 커 특례 3,386,880", () => {
    const r = run(24, { birthDate: AGE_70, jointApplicantRatio: 0.7 });
    expect(r.jointComparison).toMatchObject({ applicantTax: 3_712_800, spouseTax: 0, applied: "special" });
    expect(r.totalHousingTax).toBe(3_386_880);
  });
  it("신청인이 30%여도 합계는 같다", () => {
    const r = run(24, { birthDate: AGE_70, jointApplicantRatio: 0.3 });
    expect(r.jointComparison).toMatchObject({ applicantTax: 0, spouseTax: 3_712_800, separateTax: 3_712_800 });
  });
});

describe("납세의무 기준 9억 — 부부 각각", () => {
  it("13억·18억은 각각 0원이라 결정세액 0, 18억 200만은 1,065,292", () => {
    for (const v of [13, 18]) {
      const r = run(v);
      expect(r.jointComparison?.specialTax).toBeGreaterThan(0);
      expect(r.totalHousingTax).toBe(0);
    }
    expect(run(18.02).totalHousingTax).toBe(1_065_292);
  });
});

describe("세부담 상한 — 각각의 직전연도로 따로 계산", () => {
  it("2028년 40억 ← 2027년 24억(비거주): 각각 1,148,820 × 2 = 2,297,640 < 특례 5,781,000", () => {
    // 화면은 주택별 지분율 배열을 항상 보내고, API를 직접 부르면 없을 수도 있다
    for (const priorHouseOwnershipRatios of [[1], undefined]) {
      const r = run(40, {
        assessmentYear: 2028,
        previousYearAuto: { assessedValue: 24 * EOK, priorHouseValues: [24 * EOK], priorHouseOwnershipRatios, isOneHouseOwner: true, priorHouseResident: [false], residenceYears: 0 },
      });
      expect(r.jointComparison).toMatchObject({ applicantTax: 1_148_820, spouseTax: 1_148_820, specialTax: 5_781_000 });
      expect(r.totalHousingTax).toBe(2_757_168);
    }
  });
  it("2027년 40억 ← 2026년 24억: 직전연도 재산세는 부부 각각도 1세대1주택 비율 45%", () => {
    const r = run(40, { previousYearAuto: { assessedValue: 24 * EOK, priorHouseValues: [24 * EOK], isOneHouseOwner: true } });
    expect(r.jointComparison).toMatchObject({ specialTax: 1_821_000, separateTax: 0 });
    const each = calculateComprehensiveTax({
      assessmentYear: 2027,
      isOneHouseOwner: false,
      isSpouseJointSeparate: true,
      properties: [{ propertyId: "a", assessedValue: 40 * EOK, residenceStatus: "non_resident", ownershipRatio: 0.5 }],
      previousYearAuto: { assessedValue: 24 * EOK, priorHouseValues: [24 * EOK], priorHouseOwnershipRatios: [0.5], isOneHouseOwner: false },
    });
    // 재산세 24억 × 45% × 0.4% − 63만 = 369만 → 50%, 종부세 (12억 − 9억) × 60% × 0.5% − 재산세 공제
    expect(each.previousYearEquivalent).toMatchObject({ propertyTaxEquiv: 1_845_000, comprehensiveTaxEquiv: 509_294 });
  });
});

describe("고지서 재산세 직접입력은 지분만큼 나눈다", () => {
  it("엔진이 계산한 재산세와 같은 금액을 넣으면 결과가 같다", () => {
    const auto = run(24);
    const direct = run(24, {}, { propertyTaxAmount: auto.propertyTaxCredit.totalPropertyTax });
    expect(direct.jointComparison).toEqual(auto.jointComparison);
  });
});

describe("비교하지 않는 경우 — 특례 세액 그대로, 사유 고지", () => {
  const special = (r: ReturnType<typeof run>) => {
    expect(r.jointComparison).toBeUndefined();
    return r.warnings.join("\n");
  };
  it("지분율 미입력", () => {
    expect(special(run(24, { jointApplicantRatio: undefined }))).toContain("지분율을 입력하지 않아 특례 세액만");
  });
  it("다른 주택이 함께 있음", () => {
    const r = run(24, {
      properties: [
        { propertyId: "a", assessedValue: 24 * EOK, residenceStatus: "non_resident" },
        { propertyId: "b", assessedValue: 3 * EOK, residenceStatus: "non_resident", section8para4Type: "inherited_house" },
      ],
    });
    expect(special(r)).toContain("누구의 소유인지 알 수 없어 특례 세액만");
  });
  it("2026 귀속은 비교도 고지도 없다", () => {
    const base = { assessmentYear: 2026, birthDate: AGE_70, acquisitionDate: new Date("2010-01-01") };
    const r = run(24, base);
    expect(special(r)).not.toContain("§10의2②");
    expect(run(24, { ...base, jointApplicantRatio: undefined })).toEqual(r);
  });
  it("특례를 신청하지 않으면 지분율이 있어도 비교하지 않는다", () => {
    expect(run(24, { isJointOwnershipSpecialCase: false }).jointComparison).toBeUndefined();
  });
});
