/**
 * 농업용 시설 취득세 감면(지특법 §6②·영 §3④) anchor — 계획 acquisition-agri-seomin-6-33.plan.md §8 F-1~F-9
 * Pre-Do anchor(F-1)는 구현 전에 먼저 작성해 실패를 확인한 뒤 구현했다.
 * 기대값은 계획서 손계산 — 개인·비조정 · 시설 = 건물(4%).
 */
import { describe, it, expect } from "vitest";
import { calcAcquisitionTax } from "../../../lib/tax-engine/acquisition-tax";
import type { AcquisitionTaxInput } from "../../../lib/tax-engine/types/acquisition.types";

const facility = (x: Partial<AcquisitionTaxInput> = {}) =>
  calcAcquisitionTax({
    propertyType: "building",
    acquisitionCause: "purchase",
    acquiredBy: "individual",
    reportedPrice: 100_000_000,
    balancePaymentDate: "2026-06-01",
    isRegulatedArea: false,
    isAgriFacilityReduction: true,
    agriFacilityKind: "greenhouse",
    farmerResidesNearOwnFarmland: true,
    farmingYears: 5,
    nonFarmIncomeBelowLimit: true,
    farmlandOutsideUrbanArea: true,
    farmlandLocationDistance: 10,
    ...x,
  } as AcquisitionTaxInput);
const reasons = (r: ReturnType<typeof calcAcquisitionTax>) => (r.agriFacilityDetail?.ineligibleReasons ?? []).join(" / ");
const notes = (r: ReturnType<typeof calcAcquisitionTax>) => r.warnings.join(" / ");
/** 본세 / 6호 / 교육세 / 합계 */
const base4 = (r: ReturnType<typeof calcAcquisitionTax>) => [r.acquisitionTax, r.ruralSpecialTax, r.localEducationTax, r.totalTax];

describe("F-1 온실 매매 1억 · 자경농민 · 요건 충족 (Pre-Do)", () => {
  const r = facility();
  it("baseline 4,000,000 / 200,000 / 400,000 = 4,600,000", () => expect(base4(r)).toEqual([4_000_000, 200_000, 400_000, 4_600_000]));
  it("감면 2,000,000 · 교육세 200,000 · 6호 100,000 · 감면분 농특세 0 · 합계 2,300,000", () => {
    expect(r.reductionType).toBe("agri_facility");
    expect(r.reductionAmount).toBe(2_000_000);
    expect(r.localEducationTaxReduction).toBe(200_000);
    expect(r.ruralSpecialTaxReduction).toBe(100_000);
    expect(r.ruralSpecialTaxOnReduction ?? 0).toBe(0);
    expect(r.totalTaxAfterReduction).toBe(2_300_000);
    expect(r.legalBasis.join()).toContain("지방세특례제한법 §6②");
    expect(r.legalBasis.join()).toContain("농어촌특별세법 시행령 §4①3호");
  });
});

describe("F-2 축산 시설 상속 1억(2.8%) — Q-3 (직접 사용 목적 확인 필요 고지)", () => {
  const r = facility({ agriFacilityKind: "livestock", acquisitionCause: "inheritance", reportedPrice: undefined, standardValue: 100_000_000 });
  it("baseline 2,800,000 / 200,000 / 160,000 = 3,160,000", () => expect(base4(r)).toEqual([2_800_000, 200_000, 160_000, 3_160_000]));
  it("감면 1,400,000 / 6호 100,000 / 교육세 80,000 → 1,580,000", () => {
    expect(r.reductionAmount).toBe(1_400_000);
    expect(r.ruralSpecialTaxReduction).toBe(100_000);
    expect(r.localEducationTaxReduction).toBe(80_000);
    expect(r.totalTaxAfterReduction).toBe(1_580_000);
    expect(notes(r)).toContain("직접 사용할 목적인지는 확인 필요");
  });
});

describe("F-3·F-4·F-5·F-6 주소지 거리 연혁 (영 §3④2호)", () => {
  it("F-3 2026-06 창고 · 주소지 35km → 0 (30km 초과)", () => {
    const r = facility({ agriFacilityKind: "warehouse", farmlandLocationDistance: 35 });
    expect(r.reductionAmount).toBe(0);
    expect(r.totalTaxAfterReduction).toBe(4_600_000);
    expect(reasons(r)).toContain("요건 30km 이내");
  });
  it("F-3b 연접 시·군·구 거주면 거리와 무관하게 감면", () => {
    const r = facility({ agriFacilityKind: "warehouse", farmlandLocationDistance: 35, residesInSameOrAdjacentJurisdiction: true });
    expect(r.reductionAmount).toBe(2_000_000);
  });
  it("F-4 2020-06 창고 25km → 0 (당시 20km)", () => {
    const r = facility({ agriFacilityKind: "warehouse", balancePaymentDate: "2020-06-01", farmlandLocationDistance: 25 });
    expect(r.reductionAmount).toBe(0);
    expect(reasons(r)).toContain("요건 20km 이내");
    expect(r.totalTaxAfterReduction).toBe(4_600_000);
  });
  it("F-5 2021-06 같은 조건 25km → 감면 2,300,000", () => {
    const r = facility({ agriFacilityKind: "warehouse", balancePaymentDate: "2021-06-01", farmlandLocationDistance: 25 });
    expect(r.reductionAmount).toBe(2_000_000);
    expect(r.totalTaxAfterReduction).toBe(2_300_000);
  });
  it("F-5b 경계 — 2020-12-31 25km 0 · 2021-01-01 25km 감면", () => {
    expect(facility({ agriFacilityKind: "warehouse", balancePaymentDate: "2020-12-31", farmlandLocationDistance: 25 }).reductionAmount).toBe(0);
    expect(facility({ agriFacilityKind: "warehouse", balancePaymentDate: "2021-01-01", farmlandLocationDistance: 25 }).reductionAmount).toBe(2_000_000);
  });
  it("F-5c 거리 경계 — 30km 감면 · 30.1km 0", () => {
    expect(facility({ agriFacilityKind: "warehouse", farmlandLocationDistance: 30 }).reductionAmount).toBe(2_000_000);
    expect(facility({ agriFacilityKind: "warehouse", farmlandLocationDistance: 30.1 }).reductionAmount).toBe(0);
  });
  it("F-6 2018-06 창고 · 위치 칸 없음 → 시설 기준 없음 · 감면", () => {
    const r = facility({
      agriFacilityKind: "warehouse", balancePaymentDate: "2018-06-01", farmlandOutsideUrbanArea: undefined, farmlandLocationDistance: undefined,
    });
    expect(r.reductionAmount).toBe(2_000_000);
    expect(r.totalTaxAfterReduction).toBe(2_300_000);
    expect(notes(r)).toContain("2019.1.1. 전 취득");
  });
  it("F-6b 2019-01-01부터는 위치 칸이 필요하다 — 미입력은 불성립 + 확인 필요", () => {
    const r = facility({
      agriFacilityKind: "warehouse", balancePaymentDate: "2019-01-01", farmlandOutsideUrbanArea: undefined, farmlandLocationDistance: undefined,
    });
    expect(r.reductionAmount).toBe(0);
    expect(reasons(r)).toContain("(확인 필요) 시설이 도시지역");
    expect(reasons(r)).toContain("(확인 필요) 거주 요건을 판정할 수 없습니다");
  });
});

describe("F-7 온실·축산 단서 — Q-2 (가): 주소지 거리(2호)만 면제 · 도시지역 밖(1호)은 요구 + 확인 필요 고지", () => {
  it("온실 · 도시지역 안 → 0 · 4,600,000", () => {
    const r = facility({ farmlandOutsideUrbanArea: false });
    expect(r.reductionAmount).toBe(0);
    expect(r.totalTaxAfterReduction).toBe(4_600_000);
    expect(reasons(r)).toContain("도시지역(개발제한구역·녹지지역 제외) 밖에 있는지 확인되지 않았습니다");
  });
  it("온실 · 주소지 100km → 거리 면제로 감면 + 단서 해석 확인 필요 고지", () => {
    const r = facility({ farmlandLocationDistance: 100 });
    expect(r.reductionAmount).toBe(2_000_000);
    expect(notes(r)).toContain("해석례를 찾지 못했습니다(확인 필요)");
  });
  it("축산 시설 · 주소지 100km → 면제 / 양잠·버섯재배용 건축물은 면제 아님", () => {
    expect(facility({ agriFacilityKind: "livestock", farmlandLocationDistance: 100 }).reductionAmount).toBe(2_000_000);
    expect(facility({ agriFacilityKind: "sericulture_mushroom", farmlandLocationDistance: 100 }).reductionAmount).toBe(0);
  });
});

describe("F-8 미입력·자격 미충족", () => {
  it("시설 종류 미선택 → 0 + 사유 (⑧ 차단은 PR-B)", () => {
    const r = facility({ agriFacilityKind: undefined });
    expect(r.reductionAmount).toBe(0);
    expect(reasons(r)).toContain("시설 종류가 선택되지 않았습니다");
  });
  it("영농 1년 → 0 · 4,600,000", () => {
    const r = facility({ farmingYears: 1 });
    expect(r.reductionAmount).toBe(0);
    expect(r.totalTaxAfterReduction).toBe(4_600_000);
    expect(reasons(r)).toContain("영농 종사 연수 부족");
  });
  it("후계농업경영인이면 영농 연수 없이 자격 충족", () => {
    expect(facility({ farmingYears: 0, isSuccessorFarmer: true }).reductionAmount).toBe(2_000_000);
  });
  it("farmerResidesNearOwnFarmland false/미입력 → 0 + (확인 필요)", () => {
    expect(facility({ farmerResidesNearOwnFarmland: false }).reductionAmount).toBe(0);
    const r = facility({ farmerResidesNearOwnFarmland: undefined });
    expect(r.reductionAmount).toBe(0);
    expect(reasons(r)).toContain("(확인 필요) 본인이 경작하는 농지");
  });
  it("농업 외 소득 미확인 → 0 (2015.1.1. 이후)", () => {
    expect(facility({ nonFarmIncomeBelowLimit: undefined }).reductionAmount).toBe(0);
  });
});

describe("F-9 일몰 — 2026.12.31.", () => {
  it("2026-12-31 → 감면 2,300,000", () => {
    const r = facility({ balancePaymentDate: "2026-12-31" });
    expect(r.reductionAmount).toBe(2_000_000);
    expect(r.totalTaxAfterReduction).toBe(2_300_000);
  });
  it("2027-01-01 → 0(일몰) · 4,600,000", () => {
    const r = facility({ balancePaymentDate: "2027-01-01" });
    expect(r.reductionAmount).toBe(0);
    expect(r.totalTaxAfterReduction).toBe(4_600_000);
    expect(reasons(r)).toContain("감면 기한 경과");
  });
});

describe("대상 물건·원인·취득자", () => {
  it("D-5 시설 부지(토지)는 대상 아님", () => {
    const r = facility({ propertyType: "land" });
    expect(r.reductionAmount).toBe(0);
    expect(reasons(r)).toContain("건축물인 시설이 대상");
  });
  it("법인은 대상 아님(개인만 · D-16)", () => {
    expect(facility({ acquiredBy: "corporation" }).agriFacilityDetail?.isEligible).toBe(false);
  });
  it("신축(원시취득)도 시설 취득 — 감면 대상(Q-3)", () => {
    // 취득일은 사용승인일 — 비우면 오늘 날짜라 감면 기한(2026.12.31.)이 지난 뒤 실패한다
    const r = facility({ acquisitionCause: "new_construction", reportedPrice: undefined, constructionCost: 100_000_000, usageApprovalDate: "2026-06-01" } as Partial<AcquisitionTaxInput>);
    expect(r.agriFacilityDetail?.ineligibleReasons).toEqual([]);
    expect(r.agriFacilityDetail?.isEligible).toBe(true);
  });
  it("토글 OFF면 판정 자체를 하지 않는다", () => {
    const r = facility({ isAgriFacilityReduction: false });
    expect(r.agriFacilityDetail).toBeUndefined();
    expect(r.reductionAmount).toBe(0);
  });
});

