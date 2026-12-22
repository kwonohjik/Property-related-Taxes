/**
 * 공장 지방 이전 감면(지특법 §80) anchor — 계획 §8 C1~C4 · N4 · V-3 (a)
 * 순서: 면제 → 초과액(규칙 §8③④) → §177의2 최소납부 85%. 교육세·6호는 85% 감면율 · 초과액이 있으면 초과액 재계산 차이에 감면율
 */
import { describe, it, expect } from "vitest";
import { bought, fr } from "./business-fixtures";

const excessInput = (old: number, land: number, bld: number) => ({
  factoryRelocValueBasis: "actual_price" as const, factoryRelocOldTotal: old, factoryRelocNewLandTotal: land, factoryRelocNewBuildingTotal: bld,
});

describe("§80 초과액 없음 (C1·C2·C4)", () => {
  it("C1 토지 12억 → 85% 40,800,000 · 교육세 4,080,000 · 6호 2,040,000 → 8,280,000", () => {
    expect(bought("land", 1_200_000_000).totalTax).toBe(55_200_000);
    const r = bought("land", 1_200_000_000, fr());
    expect(r.reductionType).toBe("factory_relocation");
    expect(r.factoryRelocDetail?.minTaxApplied).toBe(true);
    expect(r.reductionAmount).toBe(40_800_000);
    expect(r.localEducationTaxReduction).toBe(4_080_000);
    expect(r.ruralSpecialTaxReduction).toBe(2_040_000);
    expect(r.ruralSpecialTaxOnReduction ?? 0).toBe(0);
    expect(r.totalTaxAfterReduction).toBe(8_280_000);
  });
  it("C2 건축물 8억 → 85% 27,200,000 · 2,720,000 · 1,360,000 → 5,520,000", () => {
    const r = bought("building", 800_000_000, fr());
    expect(r.reductionAmount).toBe(27_200_000);
    expect(r.localEducationTaxReduction).toBe(2_720_000);
    expect(r.ruralSpecialTaxReduction).toBe(1_360_000);
    expect(r.totalTaxAfterReduction).toBe(5_520_000);
  });
  it("C4 산출세액 1,600,000(≤200만원) → 면제 유지 · 총액 0", () => {
    const r = bought("land", 40_000_000, fr());
    expect(r.factoryRelocDetail?.minTaxApplied).toBe(false);
    expect(r.reductionAmount).toBe(1_600_000);
    expect(r.localEducationTaxReduction).toBe(160_000);
    expect(r.ruralSpecialTaxReduction).toBe(80_000);
    expect(r.totalTaxAfterReduction).toBe(0);
  });
});

describe("§80 초과액 (C3 · 규칙 §8③④ · V-3 (a))", () => {
  it("C3 이전 전 18억 · 이전 후 토지 12억 + 건축물 8억 → 초과 2억 × 12/20 = 1.2억 · 초과 세액 4,800,000 · 면제 대상 43,200,000 × 85% = 36,720,000 → 12,972,000", () => {
    const r = bought("land", 1_200_000_000, fr(excessInput(1_800_000_000, 1_200_000_000, 800_000_000)));
    const d = r.factoryRelocDetail;
    expect(d?.excess).toBe(120_000_000);
    expect(d?.excessTax).toBe(4_800_000);
    expect(r.reductionAmount).toBe(36_720_000);
    expect(r.localEducationTaxReduction).toBe(3_672_000);
    expect(r.ruralSpecialTaxReduction).toBe(1_836_000);
    expect(r.totalTaxAfterReduction).toBe(12_972_000);
    // 검산: 취득세 48,000,000 − 36,720,000 = 11,280,000 = 초과 세액 4,800,000 + 면제 대상의 15% 6,480,000
    expect(48_000_000 - r.reductionAmount).toBe(4_800_000 + 6_480_000);
  });
  it("건축물 취득이면 건축물 몫 — 이전 전 15억 · 후 토지 12억 + 건축물 8억 → 초과 5억 × 8/20 = 2억 · 초과 세액 8,000,000 · (32,000,000 − 8,000,000) × 85% = 20,400,000", () => {
    const r = bought("building", 800_000_000, fr(excessInput(1_500_000_000, 1_200_000_000, 800_000_000)));
    expect(r.factoryRelocDetail?.excess).toBe(200_000_000);
    expect(r.reductionAmount).toBe(20_400_000);
  });
  it("이전 후 합계가 이전 전 이하면 초과액 0 · 이번 몫은 과세표준을 넘지 않는다", () => {
    const none = bought("land", 1_200_000_000, fr(excessInput(2_100_000_000, 1_200_000_000, 800_000_000)));
    expect(none.factoryRelocDetail?.excess).toBe(0);
    expect(none.reductionAmount).toBe(40_800_000);
    const cap = bought("land", 100_000_000, fr(excessInput(0, 1_200_000_000, 800_000_000)));
    expect(cap.factoryRelocDetail?.excess).toBe(100_000_000);
  });
  it("초과액 칸 부분 입력 · 가액 기준 미선택 · 합계 0 → 불성립 입력 필요 / 모두 비면 초과액 없음 + 확인 필요 고지", () => {
    const part = bought("land", 1_200_000_000, fr({ factoryRelocValueBasis: "actual_price", factoryRelocOldTotal: 1_800_000_000 }));
    expect(part.factoryRelocDetail?.isEligible).toBe(false);
    expect(part.factoryRelocDetail?.ineligibleReasons.join(" ")).toContain("입력 필요");
    expect(bought("land", 1_200_000_000, fr({ ...excessInput(1, 1, 1), factoryRelocValueBasis: undefined })).factoryRelocDetail?.isEligible).toBe(false);
    expect(bought("land", 1_200_000_000, fr(excessInput(1, 0, 0))).factoryRelocDetail?.isEligible).toBe(false);
    expect(bought("land", 1_200_000_000, fr()).factoryRelocDetail?.warnings.join(" ")).toContain("초과액 없음으로 계산");
  });
});

describe("§80 최소납부 §177의2 (200만원 · 1년 합산 · 중과분 제외)", () => {
  it("산출세액 2,000,000 → 면제 유지 · 2,004,000 → 85%", () => {
    expect(bought("land", 50_000_000, fr()).factoryRelocDetail?.minTaxApplied).toBe(false);
    const r = bought("land", 50_100_000, fr());
    expect(r.factoryRelocDetail?.minTaxApplied).toBe(true);
    expect(r.reductionAmount).toBe(1_703_400);
  });
  it("1년 합산분 — 이번 1,600,000 + 합산 500,000 > 200만원 → 85% · 합산 0이면 면제 유지", () => {
    expect(bought("land", 40_000_000, fr({ minTaxSameOwnerPriorTax: 500_000 })).reductionAmount).toBe(1_360_000);
    expect(bought("land", 40_000_000, fr({ minTaxSameOwnerPriorTax: 0 })).reductionAmount).toBe(1_600_000);
  });
  it("산출세액 ≤200만원 + 합산분 미입력 → 불성립 입력 필요 · 200만원 초과면 합산분 없어도 성립", () => {
    const miss = bought("land", 40_000_000, fr({ minTaxSameOwnerPriorTax: undefined }));
    expect(miss.factoryRelocDetail?.isEligible).toBe(false);
    expect(miss.factoryRelocDetail?.ineligibleReasons.join(" ")).toContain("입력 필요");
    expect(bought("land", 1_200_000_000, fr({ minTaxSameOwnerPriorTax: undefined })).factoryRelocDetail?.isEligible).toBe(true);
  });
  it("법인 과밀억제권역 공장 신설 중과(8%) — 취득 부동산이 과밀억제권역 안이라 §80 불성립(후속 리뷰 Q-2 · 중과분을 빼고 85%를 거는 D-4.4 경로는 §80에서 닿지 않는다)", () => {
    const r = bought("land", 500_000_000, { ...fr(), isMetropolitanCongestion: true, isNonUrbanFactory: true, factoryComponent: "land" });
    expect(r.appliedRate).toBe(0.08);
    expect(r.acquisitionTax).toBe(40_000_000);
    expect(r.reductionAmount).toBe(0);
    expect(r.factoryRelocDetail?.isEligible).toBe(false);
    expect(r.factoryRelocDetail?.ineligibleReasons.join(" ")).toContain("과밀억제권역 안");
  });
});

describe("§80 불성립 (N4 · 확인 칸)", () => {
  it("N4 이전지 과밀억제권역(아니오) → 불성립 · 미응답 입력 필요", () => {
    const no = bought("land", 1_200_000_000, fr({ factoryRelocToOutsideCongestion: "no" }));
    expect(no.factoryRelocDetail?.isEligible).toBe(false);
    expect(no.reductionAmount).toBe(0);
    expect(bought("land", 1_200_000_000, fr({ factoryRelocToOutsideCongestion: "" })).factoryRelocDetail?.ineligibleReasons.join(" ")).toContain("입력 필요");
  });
  it("확인 칸 — 대도시 공장 · 2022 이후 이전 · 업종 200㎡ · 사치성 · 상속", () => {
    const bad = (x: object) => bought("land", 1_200_000_000, fr(x)).factoryRelocDetail?.isEligible;
    expect(bad({ factoryRelocFromMajorCity: false })).toBe(false);
    expect(bad({ factoryRelocFromMajorCity: undefined })).toBe(false);
    expect(bad({ factoryRelocMovedAfter2022: false })).toBe(false);
    expect(bad({ factoryRelocIndustryScale: false })).toBe(false);
    expect(bad({ isLuxuryProperty: true })).toBe(false);
    expect(bad({ acquisitionCause: "gift" })).toBe(false);
  });
});
