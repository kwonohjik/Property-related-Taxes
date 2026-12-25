/**
 * 부동산 외 취득의 세율 — 「지방세법」 §12① 1~4호·6호·7호와 부가세 범위.
 * 종전: 매매 4% · 상속 4% · 증여 3.5% · 원시취득 2.8%(부동산 세율 §11①을 적용)이고 지방교육세·농특세도 부동산과 같이 계산했다.
 *
 * 지방교육세 §150 1호: 부동산·기계장비(§124 자동차 제외)·항공기·선박만 — (§12 세율 − 2%) × 20%.
 * 농어촌특별세: 과세표준 × 2% × 10%. 「지방세법」 §124 자동차(등록·신고 차량, 덤프트럭·콘크리트믹서트럭)는 비과세(농특세법 §4 10호의2).
 */
import { describe, expect, it } from "vitest";
import { calcAcquisitionTax } from "@/lib/tax-engine/acquisition-tax";
import { getBasicRate } from "@/lib/tax-engine/acquisition-tax-rate";
import { NON_REALTY_KINDS, NON_REALTY_KIND_SPECS, nonRealtyKindIssue, ratePercentText } from "@/lib/tax-engine/acquisition-non-realty-rate";
import { ACQUISITION, ACQUISITION_NON_REALTY as L } from "@/lib/tax-engine/legal-codes";
import type { AcquisitionTaxInput } from "@/lib/tax-engine/types/acquisition.types";

const run = (p: Partial<AcquisitionTaxInput>) =>
  calcAcquisitionTax({
    acquisitionCause: "purchase", acquiredBy: "individual",
    reportedPrice: 100_000_000, standardValue: 100_000_000, marketValue: 100_000_000, constructionCost: 100_000_000,
    balancePaymentDate: "2026-06-10", ...p,
  } as AcquisitionTaxInput);
/** [본세, 지방교육세, 농특세] */
const taxes = (r: ReturnType<typeof run>) => [r.acquisitionTax, r.localEducationTax, r.ruralSpecialTax];

describe("과세표준 1억원 매매 — 종류별 본세·지방교육세·농특세", () => {
  it.each([
    ["car_passenger", 7_000_000, 0, 0, L.RATE_VEHICLE],
    ["car_passenger_light", 4_000_000, 0, 0, L.RATE_VEHICLE],
    ["car_motorcycle_small", 2_000_000, 0, 0, L.RATE_VEHICLE],
    ["car_other_private", 5_000_000, 0, 0, L.RATE_VEHICLE],
    ["car_other_private_light", 4_000_000, 0, 0, L.RATE_VEHICLE],
    ["car_commercial", 4_000_000, 0, 0, L.RATE_VEHICLE],
    ["vehicle_non_car", 2_000_000, 0, 200_000, L.RATE_VEHICLE],
    ["machinery_registered", 3_000_000, 200_000, 200_000, L.RATE_MACHINERY],
    ["machinery_dump_mixer", 3_000_000, 0, 0, L.RATE_MACHINERY],
    ["machinery_unregistered", 2_000_000, 0, 200_000, L.RATE_MACHINERY],
    ["vessel_registered", 3_000_000, 200_000, 200_000, L.RATE_VESSEL],
    ["vessel_registered_built", 2_020_000, 4_000, 200_000, L.RATE_VESSEL],
    ["vessel_small", 2_020_000, 4_000, 200_000, L.RATE_VESSEL],
    ["vessel_other", 2_000_000, 0, 200_000, L.RATE_VESSEL],
    ["aircraft_exempt", 2_000_000, 0, 200_000, L.RATE_AIRCRAFT],
    ["aircraft_general", 2_020_000, 4_000, 200_000, L.RATE_AIRCRAFT],
    ["aircraft_heavy", 2_010_000, 2_000, 200_000, L.RATE_AIRCRAFT],
  ] as const)("%s", (nonRealtyKind, tax, edu, rural, basis) => {
    const r = run({ propertyType: NON_REALTY_KIND_SPECS[nonRealtyKind].property, nonRealtyKind });
    expect(taxes(r)).toEqual([tax, edu, rural]);
    expect(r.legalBasis).toContain(basis);
    expect(r.steps.find((s) => s.label === "취득세 본세")?.legalBasis).toBe(basis);
  });
  it("위 표는 모든 종류를 담는다", () => expect(NON_REALTY_KINDS).toHaveLength(17));
  it.each([
    ["mining_right", L.RATE_MINING_FISHING_RIGHT], ["fishing_right", L.RATE_MINING_FISHING_RIGHT], ["membership", L.RATE_MEMBERSHIP],
  ] as const)("%s — 종류를 묻지 않고 2%", (propertyType, basis) => {
    const r = run({ propertyType });
    expect(taxes(r)).toEqual([2_000_000, 0, 200_000]);
    expect(r.legalBasis).toContain(basis);
  });
});

describe("취득원인", () => {
  it.each([
    ["vessel_registered", "inheritance", 0.025], ["vessel_registered", "gift", 0.03], ["vessel_registered", "donation", 0.03],
    ["vessel_registered", "new_construction", 0.0202], ["vessel_registered", "exchange", 0.03],
    ["vessel_registered_built", "inheritance", 0.025], ["vessel_registered_built", "gift", 0.03], ["vessel_registered_built", "purchase", 0.0202],
  ] as const)("등기·등록 대상 선박 %s × %s = %d", (nonRealtyKind, cause, rate) => {
    expect(getBasicRate("vessel", cause, 1, { nonRealtyKind }).rate).toBe(rate);
  });
  it.each(["inheritance", "gift", "donation", "auction"] as const)("승용차는 원인과 무관하게 7%% — %s", (acquisitionCause) => {
    expect(taxes(run({ propertyType: "vehicle", nonRealtyKind: "car_passenger", acquisitionCause }))).toEqual([7_000_000, 0, 0]);
  });
  it("승용차 부담부증여 — 채무 부분·나머지 모두 7%, 부가세 0", () => {
    const r = run({ propertyType: "vehicle", nonRealtyKind: "car_passenger", acquisitionCause: "burdened_gift", encumbrance: 40_000_000, giftorRelation: "other" });
    expect(r.burdenedGiftBreakdown).toMatchObject({ onerousTax: 2_800_000, gratuitousTax: 4_200_000 });
    expect(taxes(r)).toEqual([7_000_000, 0, 0]);
  });
  it("차량을 원시취득으로 입력하면 승계취득만 과세된다고 알린다(§7② 단서)", () => {
    expect(run({ propertyType: "vehicle", nonRealtyKind: "car_passenger", acquisitionCause: "new_construction" }).legalBasis).toContain(L.SUCCESSION_ONLY);
  });
  it("비영리사업자 2.8%는 부동산 세율이라 쓰지 않는다", () => {
    expect(run({ propertyType: "membership", acquisitionCause: "donation", acquiredBy: "nonprofit", isNonprofitBusinessOperator: true }).acquisitionTax).toBe(2_000_000);
  });
});

describe("종류 미선택·불일치는 계산하지 않는다", () => {
  it.each(["vehicle", "machinery", "vessel", "aircraft"] as const)("%s", (propertyType) => {
    expect(() => run({ propertyType })).toThrow(/선택하세요/);
    expect(() => run({ propertyType, nonRealtyKind: propertyType === "vehicle" ? "vessel_small" : "car_passenger" })).toThrow(/선택하세요/);
  });
  it("부동산·정액 2% 물건·간주취득은 묻지 않는다", () => {
    for (const propertyType of ["housing", "land", "membership", "mining_right", "standing_tree"]) {
      expect(nonRealtyKindIssue({ propertyType, acquisitionCause: "purchase" })).toBeNull();
    }
    expect(nonRealtyKindIssue({ propertyType: "vehicle", acquisitionCause: "deemed_major_shareholder" })).toBeNull();
  });
});

describe("중과·세율특례와 겹칠 때", () => {
  const corp = { acquiredBy: "corporation", isMetropolitanCongestion: true } as const;
  it("대도시 법인 5년 이내·본점 중과는 부동산만 — 법인 승용차는 7% 그대로 + 고지", () => {
    for (const p of [{ isWithin5YearsOfEstablishment: true }, { isHeadquarterNewBuild: true }, { isWithin5YearsOfEstablishment: true, isHeadquarterNewBuild: true }]) {
      const r = run({ propertyType: "vehicle", nonRealtyKind: "car_passenger", ...corp, ...p });
      expect(taxes(r)).toEqual([7_000_000, 0, 0]);
      expect(r.warnings.join()).toContain("이 물건에는 적용하지 않았습니다");
    }
  });
  it("공장 신설·증설 — 공장용 기계장비 3% + 4%p = 7%(시행규칙 §7②), 선박에는 적용하지 않는다", () => {
    const r = run({ propertyType: "machinery", nonRealtyKind: "machinery_registered", ...corp, isNonUrbanFactory: true, factoryComponent: "combined" });
    // 지방교육세 (3% − 2%) × 20% · 농특세 (2% + 4%p) × 10%
    expect(taxes(r)).toEqual([7_000_000, 200_000, 600_000]);
    expect(r.corpSurchargeDetail).toMatchObject({ surchargeType: "factory_movable" });
    expect(r.corpSurchargeDetail?.legalBasis).toContain(L.FACTORY_OBJECT_SCOPE);
    expect(run({ propertyType: "vessel", nonRealtyKind: "vessel_registered", ...corp, isNonUrbanFactory: true }).acquisitionTax).toBe(3_000_000);
  });
  it("고급선박 — 2.02% + 8%p = 10.02%(§13⑤5호) · 대도시 법인 선택이 남아도 §13⑦은 부동산만", () => {
    const base = { propertyType: "vessel", nonRealtyKind: "vessel_small", isLuxuryProperty: true, luxuryType: "luxury_vessel" } as const;
    expect(taxes(run(base))).toEqual([10_020_000, 4_000, 1_000_000]);
    expect(taxes(run({ ...base, acquiredBy: "corporation", isCorpMetroSurcharge: true }))).toEqual([10_020_000, 4_000, 1_000_000]);
  });
  it.each(["divorce_division", "co_ownership_split"] as const)("세율특례 %s — 승용차 7%% − 2%% = 5%%(부동산의 2.3%%·3.5%%를 쓰지 않는다)", (specialRateType) => {
    const r = run({ propertyType: "vehicle", nonRealtyKind: "car_passenger", specialRateType });
    expect(taxes(r)).toEqual([5_000_000, 0, 0]);
    expect(r.legalBasis).not.toContain(ACQUISITION.RATE_CO_OWNERSHIP_SPLIT);
  });
});

describe("표시", () => {
  it("2.02%를 2.0%로 줄여 적지 않는다", () => {
    expect([0.0202, 0.0201, 0.1002, 0.07, 0.04, 0.035].map(ratePercentText)).toEqual(["2.02%", "2.01%", "10.02%", "7.0%", "4.0%", "3.5%"]);
    expect(run({ propertyType: "aircraft", nonRealtyKind: "aircraft_general" }).steps.find((s) => s.label === "취득세 본세")?.formula).toContain("× 2.02% = 2,020,000");
  });
});
