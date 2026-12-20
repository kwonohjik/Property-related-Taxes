/**
 * 취득세 감면 코드 리뷰 2026-12 — 「확인 필요」 고지(계산 유지)
 * Q-4: 자경농지 면적 한도 초과분 6호 농특세 — 농어촌특별세법 §4 10호 「적용대상이 되는 농지」로 보아 비과세 유지 + 고지
 * AR-09: 면적 한도 안분 정수화 · AR-10: 생애최초 미성년자 단서 고지 · AR-11: §151①1호 라목 고지
 */
import { describe, it, expect } from "vitest";
import { calcAcquisitionTax } from "../../../lib/tax-engine/acquisition-tax";
import type { AcquisitionTaxInput } from "../../../lib/tax-engine/types/acquisition.types";
import { rentalBuy } from "../_helpers/private-rental";

const farmland = (farmlandArea: number) => calcAcquisitionTax({
  propertyType: "land_farmland", acquiredBy: "individual", acquisitionCause: "purchase", reportedPrice: 300_000_000,
  balancePaymentDate: "2024-03-01", isSelfCultivatedFarmer: true, farmlandOutsideUrbanArea: true, nonFarmIncomeBelowLimit: true,
  existingFarmlandArea: 0, farmingYears: 5, farmlandArea, farmlandLocationDistance: 10, residesInSameOrAdjacentJurisdiction: true,
} as unknown as AcquisitionTaxInput);

describe("Q-4 자경농지 면적 한도 초과분 농특세", () => {
  it("60,000㎡(한도 30,000㎡) — 농특세 0 유지 · 초과 부분 300,000원 확인 필요 고지", () => {
    const r = farmland(60_000);
    expect(r.ruralSpecialTax).toBe(0);
    expect(r.reductionAmount).toBe(2_250_000);
    const w = r.warnings.join(" ");
    expect(w).toContain("농어촌특별세법 §4 10호");
    expect(w).toContain("약 300,000원");
  });
  it("형제 — 한도 안(20,000㎡)은 고지 없음", () => {
    const r = farmland(20_000);
    expect(r.ruralSpecialTax).toBe(0);
    expect(r.warnings.join(" ")).not.toContain("면적 한도를 넘는 부분도");
  });
});

describe("AR-09 면적 한도 안분 — 0.01㎡ 정수로(부동소수 곱 뒤 floor 1원 과소 방지)", () => {
  // 4천만 × 3% = 1,200,000 · 취득 10,099.2㎡ · 기존 25,644.72㎡ → 경감대상 4,355.28㎡
  // 1,200,000 × 435,528 ÷ 1,009,920 = 517,500(나누어떨어짐) → 50% = 258,750
  it("§6④ 귀농인 258,750", () => {
    const r = calcAcquisitionTax({
      propertyType: "land_farmland", acquisitionCause: "purchase", acquiredBy: "individual", reportedPrice: 40_000_000,
      balancePaymentDate: "2026-06-01", isRegulatedArea: false, farmlandArea: 10099.2, existingFarmlandArea: 25644.72,
      farmlandOutsideUrbanArea: true, farmlandLocationDistance: 10, isReturnFarmerReduction: true, returnFarmDate: "2024-06-01",
      returnFarmerPriorResidence: true, returnFarmerNoFarming1yr: true, returnFarmerRuralResidence: true,
    } as unknown as AcquisitionTaxInput);
    expect(r.acquisitionTax).toBe(1_200_000);
    expect(r.returnFarmerDetail?.amount).toBe(258_750);
  });
  it("§6① 자경농지 258,750", () => {
    const r = calcAcquisitionTax({
      propertyType: "land_farmland", acquiredBy: "individual", acquisitionCause: "purchase", reportedPrice: 40_000_000,
      balancePaymentDate: "2024-03-01", isSelfCultivatedFarmer: true, farmlandOutsideUrbanArea: true, nonFarmIncomeBelowLimit: true,
      existingFarmlandArea: 25644.72, farmingYears: 5, farmlandArea: 10099.2, farmlandLocationDistance: 10, residesInSameOrAdjacentJurisdiction: true,
    } as unknown as AcquisitionTaxInput);
    expect(r.acquisitionTax).toBe(1_200_000);
    expect(r.reductionAmount).toBe(258_750);
  });
});


describe("AR-10 생애최초 미성년자 단서 고지", () => {
  const buyFirst = (date: string) => calcAcquisitionTax({
    propertyType: "housing", acquisitionCause: "purchase", acquiredBy: "individual", reportedPrice: 300_000_000,
    balancePaymentDate: date, houseCountAfter: 1, isRegulatedArea: false, areaSqm: 84, isMetropolitanRegion: false,
    isFirstHome: true, firstHomeIncomeWithin70M: true,
  } as AcquisitionTaxInput);
  it("2025 취득(성립) — 「미성년자」 고지 · 2021 취득 — 「20세 미만」", () => {
    const now = buyFirst("2025-06-10");
    expect(now.reductionType).toBe("first_home");
    expect(now.warnings.join(" ")).toContain("취득자가 미성년자인 경우 제외");
    const old = buyFirst("2021-06-10");
    expect(old.reductionType).toBe("first_home");
    expect(old.warnings.join(" ")).toContain("20세 미만");
  });
});

describe("AR-11 §151①1호 라목 — 나목 중과 + 감면율 확인 필요 고지(계산 유지)", () => {
  it("개인 2주택 조정(8%) + 민간임대 — 고지 · 교육세 180,000 남음(계산 유지)", () => {
    const r = rentalBuy(300_000_000, "2025-06-10", { houseCountAfter: 2, isRegulatedArea: true } as Partial<AcquisitionTaxInput>);
    expect(r.localEducationTax - (r.localEducationTaxReduction ?? 0)).toBe(180_000);
    expect(r.warnings.join(" ")).toContain("지방세법 §151①1호 라목");
  });
  it("형제 — 중과 없는 민간임대는 고지 없음", () => {
    expect(rentalBuy(300_000_000, "2025-06-10").warnings.join(" ")).not.toContain("§151①1호 라목");
  });
});
