/**
 * 귀농인 취득세 감면(지특법 §6④·영 §3⑥⑦) anchor — 계획 acquisition-agri-seomin-6-33.plan.md §8 R-1~R-11
 * Pre-Do anchor(R-1·R-7)는 구현 전에 먼저 작성해 실패를 확인한 뒤 구현했다. 기대값은 계획서 손계산 — 개인·비조정.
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
    farmlandArea: 3000,
    existingFarmlandArea: 0,
    farmlandOutsideUrbanArea: true,
    farmlandLocationDistance: 10,
    isReturnFarmerReduction: true,
    returnFarmDate: "2024-06-01",
    returnFarmerPriorResidence: true,
    returnFarmerNoFarming1yr: true,
    returnFarmerRuralResidence: true,
    ...x,
  } as AcquisitionTaxInput);
const reasons = (r: ReturnType<typeof calcAcquisitionTax>) => (r.returnFarmerDetail?.ineligibleReasons ?? []).join(" / ");
const notes = (r: ReturnType<typeof calcAcquisitionTax>) => r.warnings.join(" / ");
const base4 = (r: ReturnType<typeof calcAcquisitionTax>) => [r.acquisitionTax, r.ruralSpecialTax, r.localEducationTax, r.totalTax];
/** §6② 시설 — 귀농인 시설 경로(2022~) */
const facility = (x: Partial<AcquisitionTaxInput> = {}) =>
  farm({ propertyType: "building", reportedPrice: 100_000_000, agriFacilityKind: "greenhouse", farmlandArea: undefined, existingFarmlandArea: undefined, ...x });

describe("R-1 농지 매매 2억 · 귀농일 2024-06-01 · 요건 3개 · 영 §3② 충족 (Pre-Do)", () => {
  const r = farm();
  it("baseline 6,000,000 / 400,000 / 400,000 = 6,800,000", () => expect(base4(r)).toEqual([6_000_000, 400_000, 400_000, 6_800_000]));
  it("감면 3,000,000 · 교육세 200,000 · 6호 200,000 · 감면분 농특세 0 → 3,400,000", () => {
    expect(r.reductionType).toBe("return_farmer");
    expect(r.reductionAmount).toBe(3_000_000);
    expect(r.localEducationTaxReduction).toBe(200_000);
    expect(r.ruralSpecialTaxReduction).toBe(200_000);
    expect(r.ruralSpecialTaxOnReduction ?? 0).toBe(0);
    expect(r.totalTaxAfterReduction).toBe(3_400_000);
    expect(r.legalBasis.join()).toContain("지방세특례제한법 §6④");
  });
});

describe("R-2 같은 농지가 §6① 자경농민도 성립 — Q-4: 기존 감면(§6①) 표시 + 신규 성립 고지", () => {
  const r = farm({ isSelfCultivatedFarmer: true, farmingYears: 5, nonFarmIncomeBelowLimit: true });
  it("baseline 6,000,000 / 0(§4 10호) / 400,000 = 6,400,000 · §6① 표시 · 3,200,000", () => {
    expect(base4(r)).toEqual([6_000_000, 0, 400_000, 6_400_000]);
    expect(r.reductionType).toBe("self_cultivation");
    expect(r.reductionAmount).toBe(3_000_000);
    expect(r.localEducationTaxReduction).toBe(200_000);
    expect(r.totalTaxAfterReduction).toBe(3_200_000);
    expect(notes(r)).toContain("귀농인 감면도 요건을 충족해 감면세액이 자경농지 감면과 같습니다");
    // 리뷰 AR-08 — 진 감면 상세는 「적용 안 됨」(요건 충족 사실은 사유에 남긴다)
    expect(r.returnFarmerDetail?.isEligible).toBe(false);
    expect(r.returnFarmerDetail?.ineligibleReasons.join(" ")).toContain("요건은 충족하지만");
  });
});

describe("R-3 3년 응당일 — 귀농일 2024-06-01", () => {
  it("취득 2027-06-01 → 감면 / 2027-06-02 → 0", () => {
    expect(farm({ balancePaymentDate: "2027-06-01" }).reductionAmount).toBe(3_000_000);
    const r = farm({ balancePaymentDate: "2027-06-02" });
    expect(r.reductionAmount).toBe(0);
    expect(reasons(r)).toContain("부터 3년이 지난 뒤(2027-06-01 이후) 취득");
  });
  it("윤일 귀농일 2024-02-29 → 3년 응당일 2027-02-28(없는 날은 말일)", () => {
    expect(farm({ returnFarmDate: "2024-02-29", balancePaymentDate: "2027-02-28" }).reductionAmount).toBe(3_000_000);
    expect(farm({ returnFarmDate: "2024-02-29", balancePaymentDate: "2027-03-01" }).reductionAmount).toBe(0);
  });
  it("귀농일 당일 취득은 3년 이내", () => {
    expect(farm({ returnFarmDate: "2026-06-01" }).reductionAmount).toBe(3_000_000);
  });
});

describe("R-4 취득일부터 60일 이내 귀농 괄호 (2022.1.1. 이후)", () => {
  it("취득 2026-06-01 · 귀농일 2026-07-31(+60일) → 감면 3,400,000 + 확인 필요 고지", () => {
    const r = farm({ returnFarmDate: "2026-07-31" });
    expect(r.reductionAmount).toBe(3_000_000);
    expect(r.totalTaxAfterReduction).toBe(3_400_000);
    expect(notes(r)).toContain("취득일 60일 뒤");
  });
  it("귀농일 2026-08-01(+61일) → 0 · 6,800,000", () => {
    const r = farm({ returnFarmDate: "2026-08-01" });
    expect(r.reductionAmount).toBe(0);
    expect(r.totalTaxAfterReduction).toBe(6_800_000);
    expect(reasons(r)).toContain("60일을 넘어 늦습니다");
  });
});

describe("R-5 2022.1.1. 전 취득 — 귀농일 전 취득은 괄호 없음 (조심 2013지0463)", () => {
  it("2021-06 취득 · 귀농일이 취득 10일 뒤 → 0 · 6,800,000", () => {
    const r = farm({ balancePaymentDate: "2021-06-01", returnFarmDate: "2021-06-11" });
    expect(base4(r)).toEqual([6_000_000, 400_000, 400_000, 6_800_000]);
    expect(r.reductionAmount).toBe(0);
    expect(r.totalTaxAfterReduction).toBe(6_800_000);
    expect(reasons(r)).toContain("조세심판원 2013지0463");
  });
  it("V-3 경계: 취득 2021-12-31 · 귀농일 2022-01-10 → 부칙 제3조② 괄호 적용 + 경계 확인 필요 고지", () => {
    const r = farm({ balancePaymentDate: "2021-12-31", returnFarmDate: "2022-01-10" });
    expect(r.reductionAmount).toBe(3_000_000);
    expect(notes(r)).toContain("부칙 제3조②");
  });
});

describe("R-6·R-7 면적 한도(영 §3②3호) — 2022.1.1. 이후만", () => {
  it("R-6 2021-06 농지 4만㎡ → 면적 한도 없음 · 감면 3,000,000 · 교육세·6호 200,000 · 3,400,000", () => {
    const r = farm({ balancePaymentDate: "2021-06-01", returnFarmDate: "2020-06-01", farmlandArea: 40_000 });
    expect(base4(r)).toEqual([6_000_000, 400_000, 400_000, 6_800_000]);
    expect(r.reductionAmount).toBe(3_000_000);
    expect(r.localEducationTaxReduction).toBe(200_000);
    expect(r.ruralSpecialTaxReduction).toBe(200_000);
    expect(r.totalTaxAfterReduction).toBe(3_400_000);
    expect(r.returnFarmerDetail?.eligibleAreaShare).toBeUndefined();
  });
  it("R-6b 2021-06은 도시지역·거리 칸도 보지 않는다", () => {
    const r = farm({ balancePaymentDate: "2021-06-01", returnFarmDate: "2020-06-01", farmlandOutsideUrbanArea: undefined, farmlandLocationDistance: undefined, farmlandArea: undefined, existingFarmlandArea: undefined });
    expect(r.reductionAmount).toBe(3_000_000);
    expect(notes(r)).toContain("2022.1.1. 전 취득");
  });
  it("R-7 2026-06 같은 4만㎡ → 비율 3/4 · 감면 2,250,000 · 교육세 150,000 · 6호 150,000 · 4,250,000", () => {
    const r = farm({ farmlandArea: 40_000 });
    expect(r.reductionAmount).toBe(2_250_000);
    expect(r.localEducationTaxReduction).toBe(150_000);
    expect(r.ruralSpecialTaxReduction).toBe(150_000);
    expect(r.ruralSpecialTaxOnReduction ?? 0).toBe(0);
    expect(r.totalTaxAfterReduction).toBe(4_250_000);
    expect(r.returnFarmerDetail?.eligibleAreaShare).toEqual({ eligibleArea: 30_000, totalArea: 40_000 });
  });
  it("R-7b 농업진흥지역 20만㎡ 한도 · 목장용지 25만㎡ · 이미 한도 이상 소유면 불성립", () => {
    expect(farm({ farmlandArea: 40_000, isFarmlandPromotionArea: true }).reductionAmount).toBe(3_000_000);
    expect(farm({ farmlandArea: 100_000, selfCultivationLandKind: "pasture" }).reductionAmount).toBe(3_000_000);
    const r = farm({ existingFarmlandArea: 30_000 });
    expect(r.reductionAmount).toBe(0);
    expect(reasons(r)).toContain("면적 한도 초과");
  });
  it("R-7c 2022 이후 도시지역 안·거리 초과·면적 미입력 → 0 + (확인 필요)", () => {
    expect(farm({ farmlandOutsideUrbanArea: false }).reductionAmount).toBe(0);
    expect(farm({ farmlandLocationDistance: 31 }).reductionAmount).toBe(0);
    const r = farm({ farmlandArea: undefined });
    expect(r.reductionAmount).toBe(0);
    expect(reasons(r)).toContain("(확인 필요) 취득 논·밭·과수원 면적이 없어");
  });
});

describe("R-8 시설(2022.1.1. 이후 대상)", () => {
  it("2021-06 건물 · 귀농인 → 0 (대상 아님)", () => {
    const r = facility({ balancePaymentDate: "2021-06-01", returnFarmDate: "2021-01-01" });
    expect(r.reductionAmount).toBe(0);
    expect(reasons(r)).toContain("2022.1.1. 이후 취득분부터");
  });
  it("2022-06 온실 · 귀농인(자경농민 자격 없이) → F-1과 같은 구조 2,000,000 · 2,300,000", () => {
    const r = facility({ balancePaymentDate: "2022-06-01", returnFarmDate: "2022-01-01" });
    expect(base4(r)).toEqual([4_000_000, 200_000, 400_000, 4_600_000]);
    expect(r.reductionType).toBe("return_farmer");
    expect(r.reductionAmount).toBe(2_000_000);
    expect(r.localEducationTaxReduction).toBe(200_000);
    expect(r.ruralSpecialTaxReduction).toBe(100_000);
    expect(r.totalTaxAfterReduction).toBe(2_300_000);
  });
  it("2026-06 창고 35km → 0 / 시설 종류 미선택 → 0", () => {
    expect(facility({ agriFacilityKind: "warehouse", farmlandLocationDistance: 35 }).reductionAmount).toBe(0);
    const r = facility({ agriFacilityKind: undefined });
    expect(r.reductionAmount).toBe(0);
    expect(reasons(r)).toContain("시설 종류가 선택되지 않았습니다");
  });
});

describe("R-9·R-10 일몰 — §6① 일몰(2026.12.31.) 뒤에도 §6④는 2027.12.31.까지", () => {
  it("R-9 2027-06 농지 · 귀농인 → R-1과 같음 3,400,000", () => {
    const r = farm({ balancePaymentDate: "2027-06-01" });
    expect(base4(r)).toEqual([6_000_000, 400_000, 400_000, 6_800_000]);
    expect(r.totalTaxAfterReduction).toBe(3_400_000);
  });
  it("R-10 2027-12-31 감면 / 2028-01-01 0", () => {
    expect(farm({ balancePaymentDate: "2027-12-31", returnFarmDate: "2027-01-01" }).reductionAmount).toBe(3_000_000);
    const r = farm({ balancePaymentDate: "2028-01-01", returnFarmDate: "2027-01-01" });
    expect(r.reductionAmount).toBe(0);
    expect(reasons(r)).toContain("감면 기한 경과");
  });
});

describe("R-11 미입력·요건 토글", () => {
  it("귀농일 미입력 → 0 + (확인 필요) (⑧ 차단은 PR-B)", () => {
    const r = farm({ returnFarmDate: undefined });
    expect(r.reductionAmount).toBe(0);
    expect(reasons(r)).toContain("(확인 필요) 귀농일");
  });
  it("요건 토글 하나라도 OFF·미입력 → 0 (영 §3⑥ 1·2·3호)", () => {
    expect(reasons(farm({ returnFarmerPriorResidence: false }))).toContain("§3⑥1호");
    expect(reasons(farm({ returnFarmerNoFarming1yr: undefined }))).toContain("§3⑥2호");
    expect(reasons(farm({ returnFarmerRuralResidence: false }))).toContain("§3⑥3호");
    expect(farm({ returnFarmerRuralResidence: false }).reductionAmount).toBe(0);
  });
  it("귀농일이 달력에 없는 날 → 0", () => {
    expect(reasons(farm({ returnFarmDate: "2024-02-30" }))).toContain("달력에 없는 날짜");
  });
});

describe("대상·원인·취득자", () => {
  it("농지 조성 임야(토지 + 지목 임야) → 대상 / 임야를 농지 유형으로 계산하면 불성립", () => {
    expect(farm({ propertyType: "land", selfCultivationLandKind: "forest" }).reductionAmount).toBeGreaterThan(0);
    expect(reasons(farm({ selfCultivationLandKind: "forest" }))).toContain("임야는 물건 유형 「토지」");
  });
  it("대상이 아닌 물건(주택)·간주취득·법인 → 불성립", () => {
    expect(farm({ propertyType: "housing" }).reductionAmount).toBe(0);
    expect(farm({ acquisitionCause: "deemed_land_category" }).reductionAmount).toBe(0);
    expect(farm({ acquiredBy: "corporation" }).returnFarmerDetail?.isEligible).toBe(false);
  });
  it("상속·증여 취득은 직접 경작 목적 확인 필요 고지", () => {
    const r = farm({ acquisitionCause: "gift", reportedPrice: undefined, standardValue: 200_000_000 });
    expect(r.returnFarmerDetail?.isEligible).toBe(true);
    expect(notes(r)).toContain("직접 경작 또는 직접 사용할 목적");
  });
});
