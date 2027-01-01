/**
 * 취득세 사이드바 「예상 세율」 × §13 중과 — 종전에는 §13①②⑤를 반영하지 않아 결과가 12%여도 4%로 보였다.
 */
import { describe, it, expect } from "vitest";
import { INITIAL_FORM, type FormState } from "@/components/calc/acquisition/shared";
import { computeAcquisitionSummary } from "@/components/calc/acquisition/AcquisitionSidebar";

const form = (p: Partial<FormState> = {}): FormState => ({
  ...INITIAL_FORM,
  propertyType: "land", acquisitionCause: "purchase", acquiredBy: "corporation",
  reportedPrice: "1000000000", balancePaymentDate: "2026-06-10",
  ...p,
} as FormState);
const rate = (p: Partial<FormState> = {}) => computeAcquisitionSummary(form(p)).estimatedBaseRate;
const factory = { isMetropolitanCongestion: true, isNonUrbanFactory: true, factoryComponent: "land" } as const;

describe("사이드바 예상 세율 — §13 중과", () => {
  it("중과 선택이 없으면 종전 예상값 4%", () => {
    expect(rate()).toBe("4%");
  });
  it("공장 — 법인·개인 12% · 중과제외업종 8%", () => {
    expect(rate(factory)).toBe("12% (중과)");
    expect(rate({ ...factory, acquiredBy: "individual" })).toBe("12% (중과)");
    expect(rate({ ...factory, excludedBusinessType: "high_tech" })).toBe("8% (중과)");
  });
  it("대도시 법인 5년 이내 8% · 본점 신축(건축물 원시취득) 6.8%", () => {
    expect(rate({ isMetropolitanCongestion: true, isWithin5YearsOfEstablishment: true })).toBe("8% (중과)");
    expect(rate({
      propertyType: "building", acquisitionCause: "new_construction", constructionCost: "1000000000", reportedPrice: "",
      usageApprovalDate: "2026-06-10", isMetropolitanCongestion: true, isHeadquarterNewBuild: true,
    })).toBe("6.8% (중과)");
  });
  it("사치성(고급오락장 토지) 12%", () => {
    expect(rate({ isLuxuryProperty: true, luxuryType: "luxury_entertainment" })).toBe("12% (중과)");
  });
  it("화면에 없는 남은 값(과밀억제권역을 끈 공장)은 반영하지 않는다", () => {
    expect(rate({ isNonUrbanFactory: true, factoryComponent: "land" })).toBe("4%");
  });
  it("부담부증여 — 유상분·증여분 세율을 함께 보인다", () => {
    expect(rate({
      ...factory, acquisitionCause: "burdened_gift", acquiredBy: "individual",
      standardValue: "1000000000", encumbrance: "400000000", reportedPrice: "",
    })).toBe("유상 12% · 증여 10.5% (중과)");
  });
});
