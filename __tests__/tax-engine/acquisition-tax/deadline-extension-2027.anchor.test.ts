/**
 * 2027.1.1. 시행 개정의 기한 연장 anchor (계획: docs/00-pm/2027-amendment-gap-fix.plan.md B-1 · 부록 A1-1~A1-8)
 * 지특법 법률 제22178호(§6①②·§29①·§33의3④⑥·§36의4①②) · 지방세법 시행령 제37060호(§28의2 16·18호)
 * 기대값은 부록의 손계산 — 개인·비조정·1주택(법인 사례는 비수도권 59㎡).
 */
import { describe, it, expect } from "vitest";
import { calcAcquisitionTax } from "../../../lib/tax-engine/acquisition-tax";
import type { AcquisitionTaxInput } from "../../../lib/tax-engine/types/acquisition.types";
import { buy, vet } from "../_helpers/veteran-calamity";
import { house, unsold } from "./regional-housing-fixtures";

const calc = (x: Partial<AcquisitionTaxInput>) => calcAcquisitionTax(x as AcquisitionTaxInput);
const notes = (r: ReturnType<typeof calc>) => r.warnings.join(" / ");
const victim = (d: string) => house(300_000_000, d, { areaSqm: 59, isJeonseFraudVictim: true });

describe("A1-1 전세사기피해자 §36의4① 2029.12.31.", () => {
  it("2027-01-01 취득 3억 59㎡ → 200만원 공제 · 합계 1,300,000 + ② 추징 안내", () => {
    const r = victim("2027-01-01");
    expect(r.totalTax).toBe(3_300_000);
    expect(r.reductionType).toBe("jeonse_fraud");
    expect(r.reductionAmount).toBe(2_000_000);
    expect(r.totalTaxAfterReduction).toBe(1_300_000);
    expect(notes(r)).toContain("§36의4②");
  });
  it("2029-12-31 성립 · 2030-01-01 일몰 · 2026-12-31 취득에는 ② 추징 안내 없음", () => {
    expect(victim("2029-12-31").reductionAmount).toBe(2_000_000);
    const late = victim("2030-01-01");
    expect(late.reductionAmount).toBe(0);
    expect(notes(late)).toContain("일몰");
    expect(notes(victim("2026-12-31"))).not.toContain("§36의4②");
  });
});

const farm = (d: string) =>
  calc({
    propertyType: "land_farmland", acquisitionCause: "purchase", acquiredBy: "individual", reportedPrice: 200_000_000,
    balancePaymentDate: d, isRegulatedArea: false, isSelfCultivatedFarmer: true, farmlandOutsideUrbanArea: true,
    nonFarmIncomeBelowLimit: true, existingFarmlandArea: 0, farmingYears: 5, farmlandArea: 3000, farmlandLocationDistance: 10,
  });
const facility = (d: string) =>
  calc({
    propertyType: "building", acquisitionCause: "purchase", acquiredBy: "individual", reportedPrice: 100_000_000,
    balancePaymentDate: d, isRegulatedArea: false, isAgriFacilityReduction: true, agriFacilityKind: "greenhouse",
    farmerResidesNearOwnFarmland: true, farmingYears: 5, nonFarmIncomeBelowLimit: true, farmlandOutsideUrbanArea: true,
    farmlandLocationDistance: 10,
  });

describe("A1-2·A1-3 자경농민 농지·농업용 시설 §6①② 2029.12.31.", () => {
  it("A1-2 농지 2억 2027-01-01 → 감면 3,000,000 · 합계 3,200,000", () => {
    const r = farm("2027-01-01");
    // 감면 대상이면 6호 농특세 비과세(§4 10호) — 종전 6,800,000(농특세 400,000 포함)
    expect(r.totalTax).toBe(6_400_000);
    expect(r.ruralSpecialTax).toBe(0);
    expect(r.reductionAmount).toBe(3_000_000);
    expect(r.totalTaxAfterReduction).toBe(3_200_000);
    expect(farm("2029-12-31").reductionAmount).toBe(3_000_000);
    expect(farm("2030-01-01").reductionAmount).toBe(0);
  });
  it("A1-3 온실 1억 2027-01-01 → 감면 2,000,000 · 합계 2,300,000", () => {
    const r = facility("2027-01-01");
    expect(r.totalTax).toBe(4_600_000);
    expect(r.reductionAmount).toBe(2_000_000);
    expect(r.totalTaxAfterReduction).toBe(2_300_000);
    expect(facility("2029-12-31").reductionAmount).toBe(2_000_000);
    expect(facility("2030-01-01").reductionAmount).toBe(0);
  });
});

describe("A1-4 국가유공자 대부금 §29① 2029.12.31.", () => {
  const vetAt = (d: string) =>
    buy("housing", 300_000_000, { ...vet, veteranLoanAmount: 100_000_000, areaSqm: 59, balancePaymentDate: d, veteranLoanReceiptDate: d });
  it("2027-01-01 → 전액 면제 0", () => {
    const r = vetAt("2027-01-01");
    expect(r.totalTax).toBe(3_300_000);
    expect(r.reductionAmount).toBe(3_000_000);
    expect(r.totalTaxAfterReduction).toBe(0);
    expect(vetAt("2029-12-31").reductionAmount).toBe(3_000_000);
    expect(vetAt("2030-01-01").reductionAmount).toBe(0);
  });
});

describe("A1-5·A1-6 지방 미분양 §33의3④ 2027.12.31. · ⑥ 추징", () => {
  const apt = (d: string) => house(400_000_000, d, unsold());
  it("2027-01-01 / 2027-12-31 → 감면 1,000,000 · 합계 3,300,000 + ⑥ 3년 추징", () => {
    for (const d of ["2027-01-01", "2027-12-31"]) {
      const r = apt(d);
      expect(r.totalTax).toBe(4_400_000);
      expect(r.reductionAmount).toBe(1_000_000);
      expect(r.totalTaxAfterReduction).toBe(3_300_000);
      expect(notes(r)).toContain("§33의3⑥");
      expect(notes(r)).not.toContain("추징 규정이 없습니다");
    }
  });
  it("2026-12-31 취득에는 ⑥이 없다", () => {
    expect(notes(apt("2026-12-31"))).not.toContain("§33의3⑥");
  });
  it("A1-6 2028-01-01 → 감면 0 · 합계 4,400,000 · 기한 경과", () => {
    const r = apt("2028-01-01");
    expect(r.reductionAmount).toBe(0);
    expect(r.totalTax).toBe(4_400_000);
    expect(r.unsoldAptDetail?.ineligibleReasons.join(" ")).toContain("감면 기한 경과");
  });
});

describe("A1-7·A1-8 시행령 §28의2 16·18호 2027.12.31.", () => {
  const corp = (d: string, acquiredHouseExclusion: string) =>
    calc({
      propertyType: "housing", acquisitionCause: "purchase", acquiredBy: "corporation", houseCountAfter: 1,
      isRegulatedArea: false, areaSqm: 59, isMetropolitanRegion: false, reportedPrice: 500_000_000,
      standardValue: 500_000_000, wholeHouseStandardValue: 500_000_000, contractDate: d, balancePaymentDate: d,
      acquiredHouseExclusion,
    } as Partial<AcquisitionTaxInput>);
  it("A1-7 16호 — 2027-01-01 / 2027-12-31 → 5,000,000 · 2028-01-01 → 60,000,000", () => {
    expect(corp("2027-01-01", "16").acquisitionTax).toBe(5_000_000);
    expect(corp("2027-12-31", "16").acquisitionTax).toBe(5_000_000);
    expect(corp("2028-01-01", "16").acquisitionTax).toBe(60_000_000);
  });
  it("A1-8 18호 — 2027-06-01 → 본세 5,000,000 · 합계 5,500,000 · 2028-01-01 12%", () => {
    const r = corp("2027-06-01", "18");
    expect(r.acquisitionTax).toBe(5_000_000);
    expect(r.totalTax).toBe(5_500_000);
    expect(corp("2028-01-01", "18").acquisitionTax).toBe(60_000_000);
  });
});
