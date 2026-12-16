/**
 * 민간임대사업자 취득세 감면 — §177의2 최소납부(200만원 · 85%) anchor (계획서 §8 #1·#2·#3·#17·#23)
 *
 * 지특법 §177의2① — 면제(감면율 100%)는 2018.1.1. 이후 취득부터(제15295호 부칙 §7 3호) 취득세 산출액이 200만원을 넘으면
 * 100분의 85 감면율로 바꾼다. 2022.1.1. 이후 취득은 1년 내 동일 소유자·연접 부동산 산출세액을 합산해 판정한다.
 * 지방교육세는 감면율을 따라가고(취득세 감면분의 20%), 감면분 농특세는 비과세(농특세령 §4⑦5호).
 */
import { describe, it, expect } from "vitest";
import { rentalBuy } from "../_helpers/private-rental";
import { calcAcquisitionTax } from "../../../lib/tax-engine/acquisition-tax";
import type { AcquisitionTaxInput } from "../../../lib/tax-engine/types/acquisition.types";

describe("최소납부 200만원 경계 (면제 → 85%)", () => {
  it("#1 V=1.5억 → 취득세 1,500,000 ≤ 200만원 → 면제 · 지방교육세 150,000 전액 연동", () => {
    const r = rentalBuy(150_000_000, "2025-06-10");
    expect(r.acquisitionTax).toBe(1_500_000);
    expect(r.reductionType).toBe("private_rental");
    expect(r.reductionAmount).toBe(1_500_000);
    expect(r.localEducationTaxReduction).toBe(150_000);
    expect(r.totalTaxAfterReduction).toBe(0);
  });

  it("#2 V=2억 → 정확히 200만원 → 면제 유지(이하)", () => {
    const r = rentalBuy(200_000_000, "2025-06-10");
    expect(r.acquisitionTax).toBe(2_000_000);
    expect(r.reductionAmount).toBe(2_000_000);
    expect(r.localEducationTaxReduction).toBe(200_000);
    expect(r.totalTaxAfterReduction).toBe(0);
  });

  it("#3 V=200,001,000 → 취득세 2,000,010 > 200만원 → 85% = floor(2,000,010×0.85) = 1,700,008", () => {
    const r = rentalBuy(200_001_000, "2025-06-10");
    expect(r.acquisitionTax).toBe(2_000_010);
    expect(r.reductionAmount).toBe(1_700_008);
    // 지방교육세 200,001 × 85% = floor(170,000.85) = 170,000 (감면율 연동)
    expect(r.localEducationTaxReduction).toBe(170_000);
    // 납부 = (2,000,010−1,700,008) + (200,001−170,000) = 300,002 + 30,001
    expect(r.totalTaxAfterReduction).toBe(330_003);
    expect(r.privateRentalDetail?.minTaxApplied).toBe(true);
  });

  it("#23 2023-06 V=1.5억 + 1년 내 같은 건축주 취득세 합계 100만원 → 합산 250만원 > 200만원 → 85% = 1,275,000", () => {
    const r = rentalBuy(150_000_000, "2023-06-10", { minTaxSameOwnerPriorTax: 1_000_000 });
    expect(r.acquisitionTax).toBe(1_500_000);
    expect(r.reductionAmount).toBe(1_275_000);
    expect(r.localEducationTaxReduction).toBe(127_500);
    expect(r.privateRentalDetail?.minTaxJudgedTax).toBe(2_500_000);
  });

  it("#23′ 합산 100만원 + 이번 100만원 = 200만원 → 이하 → 면제 유지 (경계)", () => {
    const r = rentalBuy(100_000_000, "2023-06-10", { minTaxSameOwnerPriorTax: 1_000_000 });
    expect(r.reductionAmount).toBe(1_000_000);
  });

  it("2018.1.1. 전 취득(2017-12-31)은 §177의2 대상 아님 — 200만원 초과여도 면제 전액", () => {
    const r = rentalBuy(500_000_000, "2017-12-31", { isMetropolitanRegion: true, rentalInHousingTradeReportArea: false });
    expect(r.reductionAmount).toBe(r.acquisitionTax);
  });

  it("2018.1.1. 취득은 §177의2 대상 — 85%", () => {
    const r = rentalBuy(500_000_000, "2018-01-01", { isMetropolitanRegion: true });
    expect(r.reductionAmount).toBe(4_250_000);
  });

  it("2022.1.1. 전(2021-12-31) 취득은 합산 없이 이번 산출세액만으로 판정 — 합산 칸 무시", () => {
    const r = rentalBuy(150_000_000, "2021-12-31", { minTaxSameOwnerPriorTax: 1_000_000, rentalInHousingTradeReportArea: false });
    expect(r.reductionAmount).toBe(1_500_000);
  });

  it("2022.1.1. 이후 취득 + 산출세액 200만원 이하인데 합산 칸 미입력 → 감면 불성립 + 사유 (차단은 ⑧ 몫)", () => {
    const r = rentalBuy(150_000_000, "2023-06-10", { minTaxSameOwnerPriorTax: undefined });
    expect(r.reductionAmount).toBe(0);
    expect(r.privateRentalDetail?.ineligibleReasons.join(" ")).toContain("합계");
  });

  it("산출세액이 이미 200만원 초과면 합산 칸이 없어도 85% (합산할수록 커질 뿐)", () => {
    const r = rentalBuy(250_000_000, "2023-06-10", { minTaxSameOwnerPriorTax: undefined });
    expect(r.reductionAmount).toBe(2_125_000);
  });

  it("#17 ① 신축 공동주택 55㎡ 2025-06 — 원시취득 2.8% · 한도 없음 · 85%", () => {
    // 건축비 2억 → 취득세 2.8% = 5,600,000 → 85% = 4,760,000 (§177의2 · ① 경로는 가액 한도 없음)
    const r = calcAcquisitionTax({
      propertyType: "housing", acquisitionCause: "new_construction", acquiredBy: "individual",
      constructionCost: 200_000_000, usageApprovalDate: "2025-06-10", houseCountAfter: 1, isRegulatedArea: false, areaSqm: 55,
      isPrivateRentalReduction: true, rentalRegistrationType: "public_support", rentalRegistrationDate: "2025-06-10",
      rentalUnitKind: "other_multi_unit", minTaxSameOwnerPriorTax: 0,
    } as AcquisitionTaxInput);
    expect(r.acquisitionTax).toBe(5_600_000);
    expect(r.privateRentalDetail?.path).toBe("build");
    expect(r.reductionAmount).toBe(4_760_000);
  });
});
