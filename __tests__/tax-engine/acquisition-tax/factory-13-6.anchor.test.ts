/**
 * 과밀억제권역 공장 신설·증설 — 지방세법 §13① + §13②2호 → §13⑥ 표준세율 × 3 (법인·개인)
 *
 * 종전에는 §13①의 +4%p만 더했고(매매 8%, 원시취득 6.8%), 개인은 중과하지 않았으며, 「과밀억제권역 소재」를 끄고도 붙었다.
 * §13②2호 「대도시에서 공장을 신설하거나 증설함에 따라 부동산을 취득하는 경우」는 법인 한정이 없다(구 §112③ 취득세 3배 +
 * 구 §138①4호 등록세 3배). 조심 2013지0813 — §13①·②는 별개 요건이고 둘 다 충족하면 §13⑥.
 *
 * 토지 매매 10억 · 취득 2026-06-10.
 */
import { describe, it, expect } from "vitest";
import { calcAcquisitionTax } from "@/lib/tax-engine/acquisition-tax";
import type { AcquisitionTaxInput } from "@/lib/tax-engine/types/acquisition.types";

const base = {
  propertyType: "land", acquisitionCause: "purchase", acquiredBy: "corporation",
  reportedPrice: 1_000_000_000, balancePaymentDate: "2026-06-10",
  isMetropolitanCongestion: true, isNonUrbanFactory: true, factoryComponent: "land",
} as AcquisitionTaxInput;

const run = (p: Partial<AcquisitionTaxInput> = {}) => calcAcquisitionTax({ ...base, ...p } as AcquisitionTaxInput);

describe("공장 §13⑥ — 법인·개인 12%", () => {
  for (const acquiredBy of ["corporation", "individual"] as const) {
    it(`${acquiredBy} 토지 매매 → 12% · 본세 1.2억 · 교육세 1,200만 · 농특세 1,000만 · 합계 1.42억`, () => {
      const r = run({ acquiredBy });
      expect(r.appliedRate).toBeCloseTo(0.12, 10);
      expect(r.acquisitionTax).toBe(120_000_000);
      expect(r.localEducationTax).toBe(12_000_000);
      expect(r.ruralSpecialTax).toBe(10_000_000);
      expect(r.totalTax).toBe(142_000_000);
      expect(r.rateType).toBe("surcharge_corporate");
      expect(r.corpSurchargeDetail?.surchargeType).toBe("factory_metro_combined");
      expect(r.corpSurchargeDetail?.legalBasis).toEqual(["지방세법 §13①", "지방세법 §13②", "지방세법 §13⑥"]);
      expect(r.surchargeReason).toContain("§13⑥");
      expect(r.warnings.join("\n")).toContain("500㎡");
    });
  }
  it("법인 5년 이내가 겹쳐도 12% 그대로(§13②를 두 번 걸지 않는다)", () => {
    expect(run({ isWithin5YearsOfEstablishment: true }).totalTax).toBe(142_000_000);
  });
  it("건축물 신축(원시취득 2.8%) → 8.4%", () => {
    const r = run({ propertyType: "building", acquisitionCause: "new_construction", constructionCost: 1_000_000_000, reportedPrice: 0, factoryComponent: "building", usageApprovalDate: "2026-06-10" });
    expect(r.appliedRate).toBeCloseTo(0.084, 10);
    expect(r.acquisitionTax).toBe(84_000_000);
  });
  it("중과제외업종 → §13①만 8% · 9,000만 (개인·법인)", () => {
    for (const acquiredBy of ["corporation", "individual"] as const) {
      const r = run({ acquiredBy, excludedBusinessType: "high_tech" });
      expect(r.appliedRate).toBeCloseTo(0.08, 10);
      expect(r.localEducationTax).toBe(4_000_000);
      expect(r.totalTax).toBe(90_000_000);
      expect(r.corpSurchargeDetail?.surchargeType).toBe("factory_land");
      expect(r.warnings.join("\n")).toContain("§13②2호 중과 배제");
    }
  });
  it("과밀억제권역이 아니면 중과 없음 4% · 4,600만", () => {
    const r = run({ isMetropolitanCongestion: false });
    expect(r.appliedRate).toBeCloseTo(0.04, 10);
    expect(r.totalTax).toBe(46_000_000);
    expect(r.isSurcharged).toBe(false);
  });
  it("개인 공장용 차량·기계장비는 §13①만 +4%p", () => {
    const r = run({ acquiredBy: "individual", propertyType: "machinery", nonRealtyKind: "machinery_registered" });
    expect(r.corpSurchargeDetail?.surchargeType).toBe("factory_movable");
    expect(r.appliedRate).toBeCloseTo(0.07, 10);
  });
  it("공유물분할 — §13②는 빠지고 §13①만: 2.3% 물건의 특례 배제 6.3%", () => {
    for (const acquiredBy of ["corporation", "individual"] as const) {
      const r = run({ acquiredBy, specialRateType: "co_ownership_split" });
      expect(r.appliedRate).toBeCloseTo(0.063, 10);
      expect(r.warnings.join("\n")).toContain("§13⑥");
    }
  });
  it("부담부증여(개인) — 유상분·무상분 모두 표준세율 × 3", () => {
    const r = run({
      acquiredBy: "individual", acquisitionCause: "burdened_gift", reportedPrice: undefined,
      standardValue: 1_000_000_000, encumbrance: 400_000_000,
    });
    expect(r.burdenedGiftBreakdown?.onerousRate).toBeCloseTo(0.12, 10);
    expect(r.burdenedGiftBreakdown?.gratuitousRate).toBeCloseTo(0.105, 10);
  });
});
