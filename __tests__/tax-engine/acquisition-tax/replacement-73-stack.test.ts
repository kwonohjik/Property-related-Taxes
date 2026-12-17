/**
 * §73 토지수용 대체취득 면제 × 다른 감면 — 지특법 §180 단서 순차 적용 (계획서 §8 #20~#25 · D-14 · Q-6 · 사용자 결정 2026-12-17)
 * 기대값은 손계산(주석)이며 엔진 실측과 대조한다. §73 면제를 먼저 적용하고 남은 초과액 세액에 다른 감면 1건.
 */
import { describe, it, expect } from "vitest";
import { replBuy } from "../_helpers/replacement";
import type { AcquisitionTaxInput } from "../../../lib/tax-engine/types/acquisition.types";

const D = "2025-06-10";
const STACK_WARNING = "순서·계산 방식은 해석례를 찾지 못했습니다(확인 필요)";

describe("#20 주택 5억(1%) · 보상금 3억 · 생애최초", () => {
  // 본세 5,000,000 · 교육세 500,000 · 6호 1,000,000(2%×10%) · 합계 6,500,000
  // §73: 초과액 2억 × 1% = 2,000,000 부과 → 면제 3,000,000 · 교육세 면제 300,000 · 6호 면제 600,000
  // 생애최초: 남은 2,000,000 ≤ 한도 200만 → 면제 2,000,000 · 교육세 남은 200,000 × 100% · 6호(초과액 2% 치환 4,000,000에서 한도 공제 2,000,000 → 2,000,000×10% = 200,000) → 400,000 − 200,000 = 200,000 감면
  // 감면분 농특세(100㎡ > 85㎡) 2,000,000 × 20% = 400,000
  // 합계 6,500,000 − (3,000,000+2,000,000) − (300,000+200,000) − (600,000+200,000) + 400,000 = 600,000
  const r = replBuy(500_000_000, 300_000_000, D, { isFirstHome: true });
  it("합계·부가세", () => {
    expect(r.totalTax).toBe(6_500_000);
    expect(r.reductionType).toBe("replacement");
    expect(r.reductionAmount).toBe(5_000_000);
    expect(r.localEducationTaxReduction).toBe(500_000);
    expect(r.ruralSpecialTaxReduction).toBe(800_000);
    expect(r.ruralSpecialTaxOnReduction).toBe(400_000);
    expect(r.totalTaxAfterReduction).toBe(600_000);
  });
  it("§73분과 함께 적용된 다른 감면", () => {
    expect(r.replacementDetail?.amount).toBe(3_000_000);
    expect(r.stackedReduction).toMatchObject({
      type: "first_home", amount: 2_000_000, remainingTax: 2_000_000,
      localEducationTaxReduction: 200_000, ruralSpecialTaxReduction: 200_000, ruralSpecialTaxOnReduction: 400_000,
    });
    expect(r.warnings.join(" ")).toContain(STACK_WARNING);
    expect(r.legalBasis).toContain("지방세특례제한법 §180");
  });
  it("계산 과정 — 두 감면 단계와 최종 납부세액", () => {
    const labels = r.steps.map((s) => s.label);
    expect(labels).toContain("토지수용 대체취득 감면");
    expect(labels.some((l) => l.startsWith("생애최초 감면"))).toBe(true);
    expect(r.steps[r.steps.length - 1]).toMatchObject({ label: "감면 후 최종 납부세액", amount: 600_000 });
  });
});

describe("#21 농지 1억(3%) · 자경농민 · 보상금 6천만 (#6 조건)", () => {
  // 본세 3,000,000 · 교육세 200,000 · 농특세 0(자경농지 §4 10호 비과세) · 합계 3,200,000
  // §73: 초과액 4천만 × 3% = 1,200,000 → 면제 1,800,000 · 교육세 면제 120,000
  // 자경농지: 남은 1,200,000 × 50% = 600,000 · 교육세 남은 80,000 × 50% = 40,000
  // 합계 3,200,000 − 2,400,000 − 160,000 = 640,000 (= 남은 본세 600,000 + 남은 교육세 40,000)
  const r = replBuy(100_000_000, 60_000_000, "2024-12-10", {
    propertyType: "land_farmland", replacementIsSelfFarmer: true, replacementStartDate: "2022-06-01",
    replacementBasisDate: "2023-01-10", replacementContractDate: "2024-01-01",
    isSelfCultivatedFarmer: true, farmlandOutsideUrbanArea: true, nonFarmIncomeBelowLimit: true, existingFarmlandArea: 0,
    farmingYears: 5, farmlandArea: 10_000, farmlandLocationDistance: 10, residesInSameOrAdjacentJurisdiction: true,
  } as Partial<AcquisitionTaxInput>);
  it("§73 1,800,000 + 남은 1,200,000 × 50% = 600,000", () => {
    expect(r.replacementDetail?.amount).toBe(1_800_000);
    expect(r.stackedReduction).toMatchObject({ type: "self_cultivation", amount: 600_000, remainingTax: 1_200_000, localEducationTaxReduction: 40_000 });
    expect(r.reductionAmount).toBe(2_400_000);
    expect(r.localEducationTaxReduction).toBe(160_000);
    expect(r.ruralSpecialTaxOnReduction).toBeUndefined();
    expect(r.totalTaxAfterReduction).toBe(640_000);
  });
});

describe("#22 민간임대(§31의3) 동시 — §177의2 85% 최소납부는 남은 세액 기준", () => {
  // 3억(아파트 외 공동주택 3억 이하 요건) · 55㎡ · 보상금 5천만 → 본세 3,000,000 · 교육세 300,000(농특세 0) · 합계 3,300,000
  // §73: 초과액 2.5억 × 1% = 2,500,000 → 면제 500,000 · 교육세 면제 50,000
  // 민간임대: 남은 2,500,000 > 200만 → 85% = 2,125,000 · 교육세 남은 250,000 × 85% = 212,500
  // 합계 3,300,000 − 2,625,000 − 262,500 = 412,500 (= 남은 본세 375,000 + 교육세 37,500)
  const r = replBuy(300_000_000, 50_000_000, D, {
    areaSqm: 55, isPrivateRentalReduction: true, rentalRegistrationType: "public_support", rentalRegistrationDate: D,
    rentalUnitKind: "other_multi_unit", rentalFirstFromBuilder: true, minTaxSameOwnerPriorTax: 0,
  } as Partial<AcquisitionTaxInput>);
  it("85% = 2,125,000 (전체 3,000,000 기준이면 2,550,000)", () => {
    expect(r.totalTax).toBe(3_300_000);
    expect(r.replacementDetail?.amount).toBe(500_000);
    expect(r.stackedReduction).toMatchObject({ type: "private_rental", amount: 2_125_000, remainingTax: 2_500_000, localEducationTaxReduction: 212_500 });
    expect(r.reductionAmount).toBe(2_625_000);
    expect(r.totalTaxAfterReduction).toBe(412_500);
    expect(r.privateRentalDetail?.minTaxApplied).toBe(true);
  });
});

describe("#23 출산양육 정액(한도 500만) — 남은 세액이 한도보다 작으면 남은 세액까지", () => {
  // 10억(3%) 본세 30,000,000 · 보상금 9.6억 → 초과액 4천만 × 3% = 1,200,000 → §73 면제 28,800,000
  // 출산·양육: 남은 1,200,000 ≤ 500만 → 면제 1,200,000 (= min(500만, 남은 세액)) — 전체 30,000,000 기준이면 한도 공제 5,000,000
  const r = replBuy(1_000_000_000, 960_000_000, D, {
    isBirthChildcare: true, childBirthDate: "2025-03-01", birthOneHomeHousehold: true,
  });
  it("min(한도, 남은 세액) = 1,200,000", () => {
    expect(r.acquisitionTax).toBe(30_000_000);
    expect(r.replacementDetail?.amount).toBe(28_800_000);
    expect(r.stackedReduction).toMatchObject({ type: "birth_childcare", amount: 1_200_000, remainingTax: 1_200_000 });
    expect(r.reductionAmount).toBe(30_000_000);
    expect(r.acquisitionTax - r.reductionAmount).toBe(0);
  });
});

describe("#24 §73 불성립(부재부동산) + 생애최초 — 생애최초 단독과 같다", () => {
  const stacked = replBuy(500_000_000, 300_000_000, D, { isFirstHome: true, replacementAbsentee: "yes" });
  const single = replBuy(500_000_000, 300_000_000, D, { isFirstHome: true, isReplacementReduction: false });
  it("감면·부가세·최종 세액 동일", () => {
    expect(stacked.stackedReduction).toBeUndefined();
    for (const k of ["reductionType", "reductionAmount", "localEducationTaxReduction", "ruralSpecialTaxReduction", "ruralSpecialTaxOnReduction", "totalTaxAfterReduction"] as const) {
      expect(stacked[k]).toEqual(single[k]);
    }
    expect(stacked.reductionType).toBe("first_home");
  });
});

describe("#25 환매권(전액 면제) + 생애최초 — 다른 감면 0", () => {
  const r = replBuy(500_000_000, 0, D, {
    replacementPath: "repurchase", isFirstHome: true,
    replacementStartKind: undefined, replacementStartDate: undefined, replacementCompensationTotal: undefined, replacementCompensationUsed: undefined,
    replacementBasisKind: undefined, replacementBasisDate: undefined, replacementContractDate: undefined, replacementRegion: undefined, replacementAbsentee: undefined,
  });
  it("합계 = 전액 면제", () => {
    expect(r.reductionType).toBe("replacement");
    expect(r.stackedReduction).toBeUndefined();
    expect(r.reductionAmount).toBe(5_000_000);
    expect(r.totalTaxAfterReduction).toBe(0);
  });
});

describe("초과액 0(보상금 ≥ 가액) + 생애최초 — 남은 세액 0이라 다른 감면 0", () => {
  const r = replBuy(500_000_000, 500_000_000, D, { isFirstHome: true });
  it("전액 면제 · 함께 적용된 감면 없음", () => {
    expect(r.reductionAmount).toBe(5_000_000);
    expect(r.stackedReduction).toBeUndefined();
    expect(r.totalTaxAfterReduction).toBe(0);
    expect(r.warnings.join(" ")).not.toContain(STACK_WARNING);
  });
});
