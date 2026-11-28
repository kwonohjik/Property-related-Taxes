/**
 * Q-1 (계획: docs/00-pm/acquisition-residual-values.plan.md) — 별장을 골랐는데 §20 취득일을 정할
 * 날짜가 하나도 없으면 ⑧이 막는다. 화면에 보이는 칸만 센다(다른 원인에서 남은 숨은 칸은 세지 않는다).
 */
import { describe, it, expect } from "vitest";
import { INITIAL_FORM, validateStep, type FormState } from "@/components/calc/acquisition/shared";

const VILLA_MSG = /별장은 취득일이 2023년 3월 14일 전인지/;

function villa(p: Partial<FormState>): FormState {
  return {
    ...INITIAL_FORM,
    propertyType: "building",
    acquiredBy: "individual",
    isLuxuryProperty: true,
    luxuryType: "villa",
    standardValue: "300000000", // 과세표준 원천(V-4) — 이 파일은 날짜 규칙만 본다
    ...p,
  };
}

describe("별장 + 취득일 날짜 없음 → ⑧ 차단", () => {
  it("매매, 잔금·등기 모두 비움 → 막힘", () => {
    expect(validateStep(1, villa({ acquisitionCause: "purchase", reportedPrice: "300000000" }))).toMatch(VILLA_MSG);
  });

  it("매매, 등기접수일만 → 통과", () => {
    expect(validateStep(1, villa({ acquisitionCause: "purchase", reportedPrice: "300000000", registrationDate: "2024-01-01" }))).toBeNull();
  });

  it("증여, 증여계약일 → 통과", () => {
    expect(validateStep(1, villa({ acquisitionCause: "gift", contractDate: "2024-01-01" }))).toBeNull();
  });

  it("증여, 매매에서 남은 잔금일만 있음(숨은 칸) → 막힘", () => {
    expect(validateStep(1, villa({ acquisitionCause: "gift", balancePaymentDate: "2022-01-01" }))).toMatch(VILLA_MSG);
  });

  it("신축, 사용승인일 → 통과 / 비움 → 막힘", () => {
    expect(validateStep(1, villa({ acquisitionCause: "new_construction", usageApprovalDate: "2024-01-01" }))).toBeNull();
    expect(validateStep(1, villa({ acquisitionCause: "new_construction" }))).toMatch(VILLA_MSG);
  });

  it("상속, 상속개시일 → 통과", () => {
    expect(validateStep(1, villa({ acquisitionCause: "inheritance", balancePaymentDate: "2024-01-01" }))).toBeNull();
  });

  it("지목변경(간주), 변경 완료일 → 통과 / 비움 → 막힘", () => {
    const base = villa({
      acquisitionCause: "deemed_land_category", propertyType: "land",
      deemedLandPrevCategory: "전", deemedLandNewCategory: "대",
      deemedLandPrevStandardValue: "100000000", deemedLandNewStandardValue: "300000000",
    });
    expect(validateStep(1, { ...base, deemedLandChangeDate: "2024-05-01" })).toBeNull();
    expect(validateStep(1, base)).toMatch(VILLA_MSG);
  });

  it("골프장은 날짜가 없어도 이 규칙으로 막지 않는다", () => {
    expect(validateStep(1, villa({ acquisitionCause: "purchase", reportedPrice: "300000000", luxuryType: "golf_course" }))).toBeNull();
  });

  it("과점주주 물건별 구분 — 별장 행 + 도달일 없음 → 막힘 / 도달일 → 통과", () => {
    const base: FormState = {
      ...INITIAL_FORM, propertyType: "building", acquiredBy: "individual",
      acquisitionCause: "deemed_major_shareholder", deemedMajorUseBuckets: true,
      deemedMajorPrevShareRatio: "0", deemedMajorNewShareRatio: "60",
      deemedMajorAssetBuckets: [{ id: "1", label: "A", bookValue: "1000000000", proviso: "luxury", luxuryType: "villa" }] as never,
    };
    expect(validateStep(1, base)).toMatch(VILLA_MSG);
    expect(validateStep(1, { ...base, deemedMajorShareholderDate: "2024-05-01" })).toBeNull();
  });
});
