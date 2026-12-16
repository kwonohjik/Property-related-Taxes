/**
 * 자경농민 감면 — 지목별 면적 한도(지특령 §3②3호) · 농지 조성용 임야(지특법 §6①)
 *
 * 「논, 밭, 과수원은 3만제곱미터(농업진흥지역 … 20만제곱미터), 목장용지는 25만제곱미터, 임야는 30만제곱미터 이내일 것.
 *  이 경우 초과부분이 있을 때에는 그 초과부분만을 경감대상에서 제외한다」 — 2011.1.1. 시행본부터 같은 숫자.
 * 목장용지(축산용)는 지방세법 시행령 §21 2호 농지(land_farmland), 임야는 §6① 「농지를 조성하기 위하여 취득하는 임야」(land).
 */
import { describe, it, expect } from "vitest";
import { calcAcquisitionTax } from "../../../lib/tax-engine/acquisition-tax";
import type { AcquisitionTaxInput } from "../../../lib/tax-engine/types/acquisition.types";

const base = (x: Partial<AcquisitionTaxInput> = {}) =>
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
const forest = (x: Partial<AcquisitionTaxInput> = {}) =>
  base({ propertyType: "land", selfCultivationLandKind: "forest", ...x });
const reasons = (r: ReturnType<typeof calcAcquisitionTax>) =>
  (r.selfCultivationReductionDetail?.ineligibleReasons ?? []).join(" / ");
const warns = (r: ReturnType<typeof calcAcquisitionTax>) =>
  (r.selfCultivationReductionDetail?.warnings ?? []).join(" / ");

describe("목장용지 — 25만㎡ 한도 (농지 land_farmland · 본세 6,000,000)", () => {
  it("이미 30,000㎡ + 3,000㎡ → 논·밭·과수원 한도(3만)가 아니라 25만 — 전액 50% 3,000,000", () => {
    const r = base({ selfCultivationLandKind: "pasture", existingFarmlandArea: 30_000 });
    expect(r.acquisitionTax).toBe(6_000_000);
    expect(r.reductionAmount).toBe(3_000_000);
  });
  it("같은 조건을 논·밭·과수원으로 → 전부 초과부분 · 0 (대조)", () => {
    const r = base({ selfCultivationLandKind: "field", existingFarmlandArea: 30_000 });
    expect(r.reductionAmount).toBe(0);
    expect(reasons(r)).toContain("논·밭·과수원 한도 30,000㎡ 이상");
  });
  it("이미 240,000㎡ + 20,000㎡ → 경감대상 10,000㎡ — 본세 6,000,000 × 10,000/20,000 × 50% = 1,500,000", () => {
    const r = base({ selfCultivationLandKind: "pasture", existingFarmlandArea: 240_000, farmlandArea: 20_000 });
    expect(r.reductionAmount).toBe(1_500_000);
    expect(warns(r)).toContain("목장용지 한도 250,000㎡ 초과");
  });
  it("농업진흥지역 토글은 목장용지에 쓰지 않는다 — 여전히 25만", () => {
    const r = base({ selfCultivationLandKind: "pasture", existingFarmlandArea: 240_000, farmlandArea: 20_000, isFarmlandPromotionArea: true });
    expect(r.reductionAmount).toBe(1_500_000);
  });
  it("이미 250,000㎡ 이상 → 0 + 목장용지 문구", () => {
    const r = base({ selfCultivationLandKind: "pasture", existingFarmlandArea: 250_000 });
    expect(r.reductionAmount).toBe(0);
    expect(reasons(r)).toContain("이미 소유한 목장용지 250,000㎡");
  });
});

describe("임야 — 농지 조성용(§6①) · 30만㎡ 한도 (토지 4% · 본세 8,000,000)", () => {
  it("3,000㎡ → 50% 4,000,000 · 농특세 §4 10호 비과세 0 · 추징 고지는 농지 조성", () => {
    const r = forest();
    expect(r.acquisitionTax).toBe(8_000_000);
    expect(r.reductionType).toBe("self_cultivation");
    expect(r.reductionAmount).toBe(4_000_000);
    expect(r.ruralSpecialTax).toBe(0);
    expect(warns(r)).toContain("농지 조성을 시작하지 않거나");
  });
  it("이미 290,000㎡ + 20,000㎡ → 경감대상 10,000㎡ — 8,000,000 × 1/2 × 50% = 2,000,000", () => {
    const r = forest({ existingFarmlandArea: 290_000, farmlandArea: 20_000 });
    expect(r.reductionAmount).toBe(2_000_000);
    expect(warns(r)).toContain("임야 한도 300,000㎡ 초과");
  });
  it("이미 300,000㎡ → 0", () => {
    expect(forest({ existingFarmlandArea: 300_000 }).reductionAmount).toBe(0);
  });
  it("상속 임야 → 감면은 적용 · §15①2호 나목 세율 특례(농지)는 없다는 고지", () => {
    const r = forest({ acquisitionCause: "inheritance", reportedPrice: 0, standardValue: 200_000_000 });
    // 상속 농지 외 2.8%(지방세법 §11①1호 나목) — 2억 × 2.8% = 5,600,000 → 50% 2,800,000
    expect(r.acquisitionTax).toBe(5_600_000);
    expect(r.reductionAmount).toBe(2_800_000);
    expect(warns(r)).toContain("상속 임야");
    expect(warns(r)).not.toContain("2020지0918");
  });
});

describe("물건 유형 ↔ 지목 정합", () => {
  it("토지 + 지목 없음 → 농지 아님 · 0", () => {
    const r = base({ propertyType: "land" });
    expect(r.reductionAmount).toBe(0);
    expect(reasons(r)).toContain("취득 물건이 농지가 아님");
  });
  it("농지 + 임야 → 0 (임야는 「토지」)", () => {
    const r = base({ selfCultivationLandKind: "forest" });
    expect(r.reductionAmount).toBe(0);
    expect(reasons(r)).toContain("임야는 물건 유형 「토지」로 계산합니다");
  });
  it("토지 + 목장용지 → 0 (목장용지는 「농지」)", () => {
    const r = base({ propertyType: "land", selfCultivationLandKind: "pasture" });
    expect(reasons(r)).toContain("취득 물건이 농지가 아님");
  });
});
