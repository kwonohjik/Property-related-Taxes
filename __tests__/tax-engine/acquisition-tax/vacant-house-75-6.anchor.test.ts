/**
 * 빈집 정비 감면(지특법 §75의6) anchor — 계획 §8 E-1~E-6
 * 취득세 25% 경감(75만원 한도) · 조례 추가(합산 150만원) · 철거일 ≥ 2026.1.1. · 철거일부터 3년 이내 · 일몰 2028.12.31.
 */
import { describe, it, expect } from "vitest";
import { built, vacant } from "./regional-housing-fixtures";

describe("§75의6① — 금액·부가세 (E-1~E-3)", () => {
  it("E-1 주택 신축 100㎡ 2억 · 철거 2026-03-10 · 취득 2027-06-01 → 750,000 · 교육세 80,000 · 6호 75,000 · 감면분 농특세 +150,000 → 5,565,000", () => {
    const base = built(200_000_000, "2027-06-01", { areaSqm: 100 });
    expect(base.totalTax).toBe(6_320_000);
    const r = built(200_000_000, "2027-06-01", { areaSqm: 100, ...vacant() });
    expect(r.reductionType).toBe("vacant_house");
    expect(r.reductionAmount).toBe(750_000);
    expect(r.localEducationTaxReduction).toBe(80_000);
    expect(r.ruralSpecialTaxReduction).toBe(75_000);
    expect(r.ruralSpecialTaxOnReduction).toBe(150_000);
    expect(r.totalTaxAfterReduction).toBe(5_565_000);
  });
  it("E-2 건물 신축 2억 → 감면분 농특세 과세 → E-1과 같은 5,565,000", () => {
    const r = built(200_000_000, "2027-06-01", { propertyType: "building", areaSqm: 100, ...vacant() });
    expect(r.reductionAmount).toBe(750_000);
    expect(r.ruralSpecialTaxOnReduction).toBe(150_000);
    expect(r.totalTaxAfterReduction).toBe(5_565_000);
  });
  it("E-3 신축 85㎡ 이하 주택 → 감면분 농특세 비과세", () => {
    const r = built(200_000_000, "2027-06-01", { areaSqm: 84, ...vacant() });
    expect(r.reductionAmount).toBe(750_000);
    expect(r.ruralSpecialTaxOnReduction ?? 0).toBe(0);
  });
  it("조례 25% → 합산 150만원 한도", () => {
    const r = built(200_000_000, "2027-06-01", { areaSqm: 84, ...vacant({ vacantHouseOrdinanceRate: 0.25 }) });
    expect(r.reductionAmount).toBe(1_500_000); // 세액 5,600,000 → 법률분 min(1,400,000, 750,000) + 조례 1,400,000 = 2,150,000 → 합산 한도 1,500,000
  });
});

describe("§75의6① — 시점 (E-4~E-6)", () => {
  it("E-4 철거 2026-03-10 · 취득 2028-12-31 성립 / 2029-01-01 불성립(일몰이 3년 끝 2029-03-10보다 먼저)", () => {
    expect(built(200_000_000, "2028-12-31", vacant()).vacantHouseDetail?.isEligible).toBe(true);
    const late = built(200_000_000, "2029-01-01", vacant());
    expect(late.vacantHouseDetail?.isEligible).toBe(false);
    expect(late.vacantHouseDetail?.ineligibleReasons.join(" ")).toContain("기한 경과");
  });
  it("E-5 철거 2025-12-31 → 불성립(부칙: 시행 이후 철거분부터)", () => {
    const r = built(200_000_000, "2027-06-01", vacant({ vacantHouseDemolishDate: "2025-12-31" }));
    expect(r.vacantHouseDetail?.isEligible).toBe(false);
    expect(built(200_000_000, "2027-06-01", vacant({ vacantHouseDemolishDate: "2026-01-01" })).vacantHouseDetail?.isEligible).toBe(true);
  });
  it("E-6 공동주택 일부 세대만 빈집 → 불성립 · 빈집 미확인 · 철거일 미입력은 입력 필요 · 취득이 철거보다 앞서면 불성립", () => {
    expect(built(200_000_000, "2027-06-01", vacant({ vacantHouseMultiUnit: true, vacantHouseAllUnitsVacant: false })).vacantHouseDetail?.isEligible).toBe(false);
    expect(built(200_000_000, "2027-06-01", vacant({ vacantHouseConfirmed: false })).vacantHouseDetail?.isEligible).toBe(false);
    expect(built(200_000_000, "2027-06-01", vacant({ vacantHouseDemolishDate: undefined })).vacantHouseDetail?.ineligibleReasons.join(" ")).toContain("확인 필요");
    expect(built(200_000_000, "2026-02-01", vacant({ vacantHouseDemolishDate: "2026-03-10" })).vacantHouseDetail?.isEligible).toBe(false);
  });
  it("M-1 공동주택·오피스텔 여부 — 미입력이면 입력 필요 불성립 · 공동주택인데 모든 세대 빈집 미입력도 불성립 · 모두 빈집이면 성립 · 단독이면 모든 세대 질문 무시", () => {
    const multiMissing = built(200_000_000, "2027-06-01", vacant({ vacantHouseMultiUnit: undefined })).vacantHouseDetail;
    expect(multiMissing?.isEligible).toBe(false);
    expect(multiMissing?.ineligibleReasons.join(" ")).toContain("공동주택·오피스텔인지 입력되지 않았습니다");
    const allMissing = built(200_000_000, "2027-06-01", vacant({ vacantHouseMultiUnit: true })).vacantHouseDetail;
    expect(allMissing?.isEligible).toBe(false);
    expect(allMissing?.ineligibleReasons.join(" ")).toContain("모든 세대가 빈집이었는지 입력되지 않았습니다");
    expect(built(200_000_000, "2027-06-01", vacant({ vacantHouseMultiUnit: true, vacantHouseAllUnitsVacant: true })).reductionAmount).toBe(750_000);
    expect(built(200_000_000, "2027-06-01", vacant({ vacantHouseMultiUnit: false, vacantHouseAllUnitsVacant: false })).vacantHouseDetail?.isEligible).toBe(true);
  });
  it("개인 아닌 법인도 대상 · 신축이 아니면 불성립", () => {
    expect(built(200_000_000, "2027-06-01", { acquiredBy: "corporation", ...vacant() }).vacantHouseDetail?.isEligible).toBe(true);
    expect(built(200_000_000, "2027-06-01", { acquisitionCause: "extension", ...vacant() }).vacantHouseDetail?.isEligible).toBe(false);
  });
});
