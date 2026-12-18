/**
 * 농업용 시설·귀농인·서민주택 — 취득일 연혁 단일 소스(era) · §73 순차 경로 · Zod ⑫ 왕복 anchor
 * (계획: docs/00-pm/acquisition-agri-seomin-6-33.plan.md §2·§3 D-7·D-8·D-13·D-18)
 */
import { describe, it, expect } from "vitest";
import { replBuy } from "../_helpers/replacement";
import { calcAcquisitionTax } from "../../../lib/tax-engine/acquisition-tax";
import { resolveAgriFacilityRegime, resolveReturnFarmerRegime, resolveReturnFarmPeriod } from "../../../lib/tax-engine/acquisition-agri-era";
import { resolveSeominRegime } from "../../../lib/tax-engine/acquisition-seomin-era";
import { ACQUISITION_REDUCTION_NAMES } from "../../../lib/tax-engine/acquisition-reduction-names";
import { acquisitionTaxInputSchema } from "@/lib/validators/acquisition-input";
import type { AcquisitionTaxInput } from "../../../lib/tax-engine/types/acquisition.types";

describe("§6② 시점 게이트", () => {
  it("2011-01-01 전 범위 밖 / 일몰 2026-12-31 · 2027-01-01", () => {
    expect(resolveAgriFacilityRegime("2010-12-31").outOfRange).toBe("before_2011");
    expect(resolveAgriFacilityRegime("2011-01-01").outOfRange).toBeUndefined();
    expect(resolveAgriFacilityRegime("2026-12-31").outOfRange).toBeUndefined();
    expect(resolveAgriFacilityRegime("2027-01-01").outOfRange).toBe("sunset");
  });
  it("영 §3④ 시설 기준 2019-01-01 · 20km → 30km 2021-01-01 · 축산 목록 2021-01-01", () => {
    expect(resolveAgriFacilityRegime("2018-12-31").criteriaApplies).toBe(false);
    expect(resolveAgriFacilityRegime("2019-01-01")).toMatchObject({ criteriaApplies: true, maxKm: 20, livestockListed: false });
    expect(resolveAgriFacilityRegime("2020-12-31")).toMatchObject({ maxKm: 20, livestockListed: false });
    expect(resolveAgriFacilityRegime("2021-01-01")).toMatchObject({ maxKm: 30, livestockListed: true });
  });
});

describe("§6④ 시점 게이트", () => {
  it("일몰 2027-12-31 · 2028-01-01", () => {
    expect(resolveReturnFarmerRegime("2027-12-31").outOfRange).toBeUndefined();
    expect(resolveReturnFarmerRegime("2028-01-01").outOfRange).toBe("sunset");
    expect(resolveReturnFarmerRegime("2010-12-31").outOfRange).toBe("before_2011");
  });
  it("시설·영 §3② 기준·60일 괄호는 취득일 2022-01-01부터 · 귀농일이 2022 이후면 괄호만(V-3)", () => {
    expect(resolveReturnFarmerRegime("2021-12-31")).toMatchObject({ facilityAllowed: false, criteriaApplies: false, parenthesisApplies: false });
    expect(resolveReturnFarmerRegime("2022-01-01")).toMatchObject({ facilityAllowed: true, criteriaApplies: true, parenthesisApplies: true });
    expect(resolveReturnFarmerRegime("2021-12-31", "2022-01-05")).toMatchObject({ facilityAllowed: false, criteriaApplies: false, parenthesisApplies: true });
  });
  it("기간 — 3년 응당일 · 60일 · 윤일 · 달력 밖", () => {
    expect(resolveReturnFarmPeriod("2027-06-01", "2024-06-01", true)).toMatchObject({ kind: "within_3y", threeYearEnd: "2027-06-01" });
    expect(resolveReturnFarmPeriod("2027-06-02", "2024-06-01", true).kind).toBe("outside");
    expect(resolveReturnFarmPeriod("2027-02-28", "2024-02-29", true).kind).toBe("within_3y");
    expect(resolveReturnFarmPeriod("2027-03-01", "2024-02-29", true).kind).toBe("outside");
    expect(resolveReturnFarmPeriod("2026-06-01", "2026-07-31", true)).toMatchObject({ kind: "within_60d", days: 60 });
    expect(resolveReturnFarmPeriod("2026-06-01", "2026-08-01", true).kind).toBe("outside");
    expect(resolveReturnFarmPeriod("2021-06-01", "2021-06-11", false).kind).toBe("outside");
    expect(resolveReturnFarmPeriod("2026-06-01", "2026-02-30", true).kind).toBe("invalid_date");
  });
});

describe("§33② 시점 게이트", () => {
  it("증여 제외·상시거주 목적은 2019-01-01부터 · 일몰 2027-12-31", () => {
    expect(resolveSeominRegime("2018-12-31")).toMatchObject({ giftExcluded: false, resideIntentRequired: false });
    expect(resolveSeominRegime("2019-01-01")).toMatchObject({ giftExcluded: true, resideIntentRequired: true });
    expect(resolveSeominRegime("2027-12-31").outOfRange).toBeUndefined();
    expect(resolveSeominRegime("2028-01-01").outOfRange).toBe("sunset");
    expect(resolveSeominRegime("2010-12-31").outOfRange).toBe("before_2011");
  });
});

describe("화면 이름 — 키 누락은 컴파일 오류 · 문구", () => {
  it("세 감면 이름", () => {
    expect(ACQUISITION_REDUCTION_NAMES.agri_facility).toBe("농업용 시설");
    expect(ACQUISITION_REDUCTION_NAMES.return_farmer).toBe("귀농인");
    expect(ACQUISITION_REDUCTION_NAMES.seomin_house).toBe("서민주택");
  });
});

describe("§73 순차 경로(§180 단서) — 새 감면이 남은 세액에 걸린다", () => {
  it("농지 1억(3%) · 보상금 6천만 · 귀농인 — §73 면제 1,800,000 + 남은 1,200,000 × 50% = 600,000", () => {
    const r = replBuy(100_000_000, 60_000_000, "2024-12-10", {
      propertyType: "land_farmland", replacementIsSelfFarmer: true, replacementStartDate: "2022-06-01",
      replacementBasisDate: "2023-01-10", replacementContractDate: "2024-01-01",
      isReturnFarmerReduction: true, returnFarmDate: "2023-06-01", returnFarmerPriorResidence: true, returnFarmerNoFarming1yr: true, returnFarmerRuralResidence: true,
      farmlandOutsideUrbanArea: true, existingFarmlandArea: 0, farmlandArea: 10_000, farmlandLocationDistance: 10, residesInSameOrAdjacentJurisdiction: true,
    } as Partial<AcquisitionTaxInput>);
    expect(r.replacementDetail?.amount).toBe(1_800_000);
    expect(r.stackedReduction).toMatchObject({ type: "return_farmer", amount: 600_000, remainingTax: 1_200_000, localEducationTaxReduction: 40_000, ruralSpecialTaxReduction: 40_000 });
    expect(r.reductionAmount).toBe(2_400_000);
    expect(r.localEducationTaxReduction).toBe(160_000);
    expect(r.ruralSpecialTaxReduction).toBe(160_000);
    expect(r.ruralSpecialTaxOnReduction).toBeUndefined();
    expect(r.totalTaxAfterReduction).toBe(680_000);
    expect(r.legalBasis.join()).toContain("지방세특례제한법 §6④");
  });
  it("주택 9천만(1%) 35㎡ · 보상금 3천만 · 서민주택 — §73 300,000 + 남은 600,000 전액 → 합계 0", () => {
    const r = replBuy(90_000_000, 30_000_000, "2025-06-10", {
      areaSqm: 35, isSeominHouseReduction: true, seominHousehold: "one_house", seominResideIntent: true,
    } as Partial<AcquisitionTaxInput>);
    expect(r.replacementDetail?.amount).toBe(300_000);
    expect(r.stackedReduction).toMatchObject({ type: "seomin_house", amount: 600_000, remainingTax: 600_000, localEducationTaxReduction: 60_000 });
    expect(r.reductionAmount).toBe(900_000);
    expect(r.totalTaxAfterReduction).toBe(0);
  });
});

describe("Zod ⑫ 왕복 — 신규 12칸이 스키마를 통과해 엔진 감면까지 도달 (침묵 stripping 방지)", () => {
  const body = {
    propertyType: "land_farmland", acquisitionCause: "purchase", acquiredBy: "individual", reportedPrice: 200_000_000,
    balancePaymentDate: "2026-06-01", isRegulatedArea: false, farmlandArea: 3000, existingFarmlandArea: 0, farmlandOutsideUrbanArea: true,
    farmlandLocationDistance: 10, isReturnFarmerReduction: true, returnFarmDate: "2024-06-01",
    returnFarmerPriorResidence: true, returnFarmerNoFarming1yr: true, returnFarmerRuralResidence: true,
    isAgriFacilityReduction: false, agriFacilityKind: "warehouse", farmerResidesNearOwnFarmland: true,
    isSeominHouseReduction: false, seominHousehold: "sell_prior_within_60d", seominPriorSaleDate: "", seominResideIntent: true,
  };
  it("12칸이 strip되지 않는다", () => {
    const p = acquisitionTaxInputSchema.parse(body);
    expect(p).toMatchObject({
      isAgriFacilityReduction: false, agriFacilityKind: "warehouse", farmerResidesNearOwnFarmland: true, isReturnFarmerReduction: true,
      returnFarmDate: "2024-06-01", returnFarmerPriorResidence: true, returnFarmerNoFarming1yr: true, returnFarmerRuralResidence: true,
      isSeominHouseReduction: false, seominHousehold: "sell_prior_within_60d", seominResideIntent: true,
    });
    expect(p.seominPriorSaleDate).toBeUndefined(); // 빈 날짜 → undefined
  });
  it("귀농인: 스키마 통과 body → 엔진 감면 3,000,000", () => {
    const r = calcAcquisitionTax(acquisitionTaxInputSchema.parse(body) as never);
    expect(r.reductionType).toBe("return_farmer");
    expect(r.reductionAmount).toBe(3_000_000);
  });
  it("서민주택·시설 body도 도달", () => {
    const s = acquisitionTaxInputSchema.parse({
      propertyType: "housing", acquisitionCause: "purchase", acquiredBy: "individual", reportedPrice: 90_000_000, balancePaymentDate: "2026-06-01",
      houseCountAfter: 1, isRegulatedArea: false, areaSqm: 35, isSeominHouseReduction: true, seominHousehold: "one_house", seominResideIntent: true,
    });
    expect(calcAcquisitionTax(s as never).reductionType).toBe("seomin_house");
    const f = acquisitionTaxInputSchema.parse({
      propertyType: "building", acquisitionCause: "purchase", acquiredBy: "individual", reportedPrice: 100_000_000, balancePaymentDate: "2026-06-01",
      isRegulatedArea: false, isAgriFacilityReduction: true, agriFacilityKind: "greenhouse", farmerResidesNearOwnFarmland: true, farmingYears: 5,
      nonFarmIncomeBelowLimit: true, farmlandOutsideUrbanArea: true,
    });
    expect(calcAcquisitionTax(f as never).reductionType).toBe("agri_facility");
  });
  it("enum 밖 값·형식 틀린 날짜는 거부", () => {
    expect(acquisitionTaxInputSchema.safeParse({ ...body, agriFacilityKind: "barn" }).success).toBe(false);
    expect(acquisitionTaxInputSchema.safeParse({ ...body, seominHousehold: "two_house" }).success).toBe(false);
    expect(acquisitionTaxInputSchema.safeParse({ ...body, returnFarmDate: "2024/06/01" }).success).toBe(false);
  });
});
