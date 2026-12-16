/**
 * 자경농지 취득세 감면(지특법 §6①·지특령 §3) 법령 대조 anchor — 2026-12-16 감면 갭 분석 R1·R3~R5·R7
 */
import { describe, it, expect } from "vitest";
import { calcAcquisitionTax } from "../../../lib/tax-engine/acquisition-tax";
import type { AcquisitionTaxInput } from "../../../lib/tax-engine/types/acquisition.types";

const farm = (x: Partial<AcquisitionTaxInput> = {}) =>
  calcAcquisitionTax({
    propertyType: "land_farmland",
    acquisitionCause: "purchase",
    acquiredBy: "individual",
    reportedPrice: 200_000_000,
    balancePaymentDate: "2026-06-01",
    isRegulatedArea: false,
    isSelfCultivatedFarmer: true,
    farmlandOutsideUrbanArea: true,
    nonFarmIncomeBelowLimit: true,
    existingFarmlandArea: 0,
    farmingYears: 5,
    farmlandArea: 3000,
    farmlandLocationDistance: 10,
    ...x,
  } as AcquisitionTaxInput);
const reasons = (r: ReturnType<typeof calcAcquisitionTax>) =>
  (r.selfCultivationReductionDetail?.ineligibleReasons ?? []).join(" / ");

describe("R1 일몰 — §6① 「2026년 12월 31일까지 경감한다」", () => {
  it("2026-12-31 취득 → 50% 감면 3,000,000", () => {
    const r = farm({ balancePaymentDate: "2026-12-31" });
    expect(r.reductionType).toBe("self_cultivation");
    expect(r.reductionAmount).toBe(3_000_000);
  });

  it("2027-01-01 취득 → 감면 없음 + 기한 경과 사유 · 농특세 §4 10호 비과세도 없음", () => {
    const r = farm({ balancePaymentDate: "2027-01-01" });
    expect(r.reductionAmount).toBe(0);
    expect(reasons(r)).toContain("감면 기한 경과");
    expect(r.ruralSpecialTax).toBeGreaterThan(0);
  });
});

const warns = (r: ReturnType<typeof calcAcquisitionTax>) =>
  (r.selfCultivationReductionDetail?.warnings ?? []).join(" / ");

describe("R3 거주·면적 미입력 — 판정할 수 없으면 감면 없음 + 확인 필요 (지특령 §3②2·3호)", () => {
  it("거리 없음 + 동일·인접 시·군·구 거주 아님 → 0", () => {
    const r = farm({ farmlandLocationDistance: undefined });
    expect(r.reductionAmount).toBe(0);
    expect(reasons(r)).toContain("(확인 필요) 거주 요건을 판정할 수 없습니다");
  });
  it("거리 0km는 값이다 → 감면 3,000,000", () => {
    expect(farm({ farmlandLocationDistance: 0 }).reductionAmount).toBe(3_000_000);
  });
  it("동일·인접 시·군·구 거주면 거리 없이도 감면", () => {
    expect(farm({ farmlandLocationDistance: undefined, residesInSameOrAdjacentJurisdiction: true }).reductionAmount).toBe(3_000_000);
  });
  it("취득 농지 면적 없음 → 0", () => {
    const r = farm({ farmlandArea: undefined });
    expect(r.reductionAmount).toBe(0);
    expect(reasons(r)).toContain("취득 논·밭·과수원 면적이 없어");
  });
  it("거리 연혁 — 2020-12-31 취득 25km는 20km 초과로 0 · 2021-01-01 취득 25km는 30km 이내로 감면 (대통령령 제31344호 부칙 제2조)", () => {
    const before = farm({ balancePaymentDate: "2020-12-31", farmlandLocationDistance: 25 });
    expect(before.reductionAmount).toBe(0);
    expect(reasons(before)).toContain("요건 20km 이내");
    expect(farm({ balancePaymentDate: "2021-01-01", farmlandLocationDistance: 25 }).reductionAmount).toBe(3_000_000);
  });
});

describe("R4 면적 한도 — 본인·배우자 소유 농지·임야와 합계 (지특령 §3②3호)", () => {
  it("이미 20,000㎡ + 취득 15,000㎡ → 한도 30,000㎡ 초과분 5,000㎡ 제외 — 본세 6,000,000 × 10,000/15,000 × 50% = 2,000,000", () => {
    const r = farm({ existingFarmlandArea: 20_000, farmlandArea: 15_000 });
    expect(r.reductionAmount).toBe(2_000_000);
    expect(warns(r)).toContain("경감대상 면적 10,000㎡분만");
  });
  it("이미 30,000㎡ 이상 → 취득 농지 전부 초과부분 → 0", () => {
    const r = farm({ existingFarmlandArea: 30_000 });
    expect(r.reductionAmount).toBe(0);
    expect(reasons(r)).toContain("면적 한도 초과");
  });
  it("농업진흥지역 논·밭·과수원은 20만㎡ — 이미 20,000㎡ + 15,000㎡ → 전액 3,000,000", () => {
    expect(farm({ existingFarmlandArea: 20_000, farmlandArea: 15_000, isFarmlandPromotionArea: true }).reductionAmount).toBe(3_000_000);
  });
  it("기존 소유 면적 미입력 → 0 + 확인 필요", () => {
    const r = farm({ existingFarmlandArea: undefined });
    expect(r.reductionAmount).toBe(0);
    expect(reasons(r)).toContain("이미 소유한 논·밭·과수원 면적(없으면 0)이 없어");
  });
});

describe("R5 확인 요건 — 미확인은 불성립 (지특령 §3①3호·②1호, §6① 후계농업경영인)", () => {
  it("도시지역 밖 미확인 → 0", () => {
    const r = farm({ farmlandOutsideUrbanArea: false });
    expect(r.reductionAmount).toBe(0);
    expect(reasons(r)).toContain("도시지역");
  });
  it("농업 외 소득 미확인 → 0 · 2014-12-31 취득은 소득 요건 전이라 감면", () => {
    const r = farm({ nonFarmIncomeBelowLimit: false });
    expect(r.reductionAmount).toBe(0);
    expect(reasons(r)).toContain("농업 외 종합소득금액");
    const old = farm({ nonFarmIncomeBelowLimit: false, balancePaymentDate: "2014-12-31" });
    expect(old.reductionAmount).toBe(3_000_000);
    expect(warns(old)).toContain("2015.1.1. 전 취득");
  });
  it("2026-11-13 이후 취득 → 소득 기준 금액 근거 삭제 안내", () => {
    expect(warns(farm({ balancePaymentDate: "2026-11-13" }))).toContain("2026.11.13. 삭제");
    expect(warns(farm({ balancePaymentDate: "2026-11-12" }))).not.toContain("2026.11.13. 삭제");
  });
  it("후계농업경영인 → 영농 0년·소득 미확인이어도 감면 · 도시지역 요건은 그대로", () => {
    expect(farm({ isSuccessorFarmer: true, farmingYears: 0, nonFarmIncomeBelowLimit: false }).reductionAmount).toBe(3_000_000);
    expect(farm({ isSuccessorFarmer: true, farmlandOutsideUrbanArea: false }).reductionAmount).toBe(0);
  });
});

describe("R7 취득원인 — §6① 「취득하는」은 원인을 한정하지 않는다 (조심 2026방2669)", () => {
  it("증여 농지 → 감면", () => {
    const r = farm({ acquisitionCause: "gift", reportedPrice: 0, standardValue: 200_000_000 });
    expect(r.reductionType).toBe("self_cultivation");
    expect(r.reductionAmount).toBe(Math.floor(r.acquisitionTax / 2));
  });
  it("상속 농지 → 감면 + 2026방2669 안내", () => {
    const r = farm({ acquisitionCause: "inheritance", reportedPrice: 0, standardValue: 200_000_000 });
    expect(r.reductionType).toBe("self_cultivation");
    expect(r.reductionAmount).toBe(Math.floor(r.acquisitionTax / 2));
    expect(warns(r)).toContain("2026방2669");
  });
  it("상속 농지 + §15①2호 나목 세율 특례 → 0.3% 산출세액의 50% (조심 2020지0918)", () => {
    const r = farm({
      acquisitionCause: "inheritance", reportedPrice: 0, standardValue: 200_000_000,
      specialRateType: "inheritance_one_house", isSelfCultivatedFarmlandInheritance: true,
    });
    expect(r.appliedRate).toBeCloseTo(0.003, 6);
    expect(r.acquisitionTax).toBe(600_000);
    expect(r.reductionAmount).toBe(300_000);
    expect(r.localEducationTax).toBe(120_000);
    expect(r.localEducationTaxReduction).toBe(60_000);
    expect(r.ruralSpecialTax).toBe(0);
    expect(r.totalTaxAfterReduction).toBe(360_000);
    expect(warns(r)).toContain("2020지0918");
    expect(warns(r)).not.toContain("확인 필요");
  });
});
