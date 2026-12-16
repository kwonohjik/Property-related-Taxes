/**
 * 감면받은 취득세의 부가세 anchor (계획: docs/00-pm/acquisition-reduction-surtax.plan.md · 결정 (가))
 * - 지방세법 §151①1호 다목1): 취득세 감면율로 지방교육세 감면 · 정액 공제는 감면 없음
 * - 농어촌특별세법 §5①1호: 감면세액 × 20% · 비과세 §4 9호(국민주택 규모 이하)·10호(자경농지)
 */
import { describe, it, expect } from "vitest";
import { calcAcquisitionTax } from "../../../lib/tax-engine/acquisition-tax";
import type { AcquisitionTaxInput } from "../../../lib/tax-engine/types/acquisition.types";

const buy = (price: number, d: string, area: number | undefined, x: Partial<AcquisitionTaxInput> = {}) =>
  calcAcquisitionTax({
    propertyType: "housing",
    acquisitionCause: "purchase",
    acquiredBy: "individual",
    reportedPrice: price,
    balancePaymentDate: d,
    houseCountAfter: 1,
    isRegulatedArea: false,
    areaSqm: area,
    isFirstHome: true,
    isMetropolitanRegion: true,
    ...x,
  } as AcquisitionTaxInput);
const income = { firstHomeIncomeWithin70M: true };

describe("생애최초 — 종전 ①(2022.6.20. 이전 취득) 면제·50%", () => {
  it("A 3.5억 59㎡ 50% → 교육세 175,000 감면 · 감면분 농특세 비과세 · 1,925,000", () => {
    const r = buy(350_000_000, "2021-03-01", 59, income);
    expect(r.reductionAmount).toBe(1_750_000);
    expect(r.localEducationTaxReduction).toBe(175_000);
    expect(r.ruralSpecialTaxOnReduction).toBeUndefined();
    expect(r.totalTaxAfterReduction).toBe(1_925_000);
    expect(r.legalBasis).toContain("지방세법 §151①1호 다목");
    expect(r.legalBasis).toContain("농어촌특별세법 §4 9호");
  });

  // 합계에는 §5①6호 농특세 감면(−350,000)도 들어간다 — rural-6ho-after-reduction.anchor.test.ts · 결정 Q-6 (가)
  it("B 3.5억 100㎡ 50% → 교육세 −175,000 · 감면분 농특세 +350,000 · 6호 −350,000 · 2,625,000", () => {
    const r = buy(350_000_000, "2021-03-01", 100, income);
    expect(r.ruralSpecialTax).toBe(700_000);
    expect(r.localEducationTaxReduction).toBe(175_000);
    expect(r.ruralSpecialTaxOnReduction).toBe(350_000);
    expect(r.ruralSpecialTaxReduction).toBe(350_000);
    expect(r.totalTaxAfterReduction).toBe(2_625_000);
    expect(r.steps.some((s) => s.label === "감면분 농어촌특별세" && s.amount === 350_000)).toBe(true);
  });

  it("C 1.5억 59㎡ 면제 → 교육세 전액 감면 · 0", () => {
    const r = buy(150_000_000, "2021-03-01", 59, income);
    expect(r.localEducationTaxReduction).toBe(150_000);
    expect(r.totalTaxAfterReduction).toBe(0);
  });
});

describe("생애최초 — 현행 ① 면제(결정 (가))·정액 공제", () => {
  it("D 2024 1.5억 59㎡ 산출세액 ≤ 200만 면제 → 교육세 면제 · 0", () => {
    const r = buy(150_000_000, "2024-06-01", 59);
    expect(r.reductionAmount).toBe(1_500_000);
    expect(r.localEducationTaxReduction).toBe(150_000);
    expect(r.totalTaxAfterReduction).toBe(0);
  });

  it("E 2024 5억 59㎡ 200만 공제 → 교육세 감면 없음 · 3,500,000 (불변)", () => {
    const r = buy(500_000_000, "2024-06-01", 59);
    expect(r.reductionAmount).toBe(2_000_000);
    expect(r.localEducationTaxReduction).toBeUndefined();
    expect(r.totalTaxAfterReduction).toBe(3_500_000);
  });

  // 합계에는 §5①6호 농특세 감면(−200,000)도 들어간다 — 결정 Q-6 (가)
  it("F 2024 5억 100㎡ 200만 공제 → 감면분 농특세 400,000 · 6호 −200,000 · 4,700,000", () => {
    const r = buy(500_000_000, "2024-06-01", 100);
    expect(r.ruralSpecialTaxOnReduction).toBe(400_000);
    expect(r.ruralSpecialTaxReduction).toBe(200_000);
    expect(r.totalTaxAfterReduction).toBe(4_700_000);
    expect(r.legalBasis).toContain("농어촌특별세법 §5①1호");
  });

  it("읍·면 지역 100㎡ → 국민주택 규모 이하 · 감면분 농특세 비과세", () => {
    const r = buy(500_000_000, "2024-06-01", 100, { isRuralRegion: true });
    expect(r.ruralSpecialTaxOnReduction).toBeUndefined();
    expect(r.totalTaxAfterReduction).toBe(3_500_000);
  });

  it("V-3 면적 미입력 → 감면분 농특세 부과 + 확인 필요", () => {
    const r = buy(500_000_000, "2024-06-01", undefined);
    expect(r.ruralSpecialTaxOnReduction).toBe(400_000);
    expect(r.warnings.join(" ")).toContain("전용면적 미입력");
  });

  it("감면 없음(생애최초 미선택) → 부가세 감면·가산 없음", () => {
    const r = buy(500_000_000, "2024-06-01", 100, { isFirstHome: false });
    expect(r.localEducationTaxReduction).toBeUndefined();
    expect(r.ruralSpecialTaxOnReduction).toBeUndefined();
    expect(r.totalTaxAfterReduction).toBe(r.totalTax);
  });
});

describe("자경농지 §6① 50%", () => {
  it("G 5억 → 교육세 1,000,000 × 50% 감면 · 농특세 §4 10호 비과세 · 8,000,000", () => {
    const r = calcAcquisitionTax({
      propertyType: "land_farmland",
      acquisitionCause: "purchase",
      acquiredBy: "individual",
      reportedPrice: 500_000_000,
      balancePaymentDate: "2024-06-01",
      isRegulatedArea: false,
      isSelfCultivatedFarmer: true,
      farmlandOutsideUrbanArea: true,
      nonFarmIncomeBelowLimit: true,
      existingFarmlandArea: 0,
      farmingYears: 5,
      farmlandArea: 3000,
      farmlandLocationDistance: 10,
    } as AcquisitionTaxInput);
    expect(r.reductionAmount).toBe(7_500_000);
    expect(r.localEducationTax).toBe(1_000_000);
    expect(r.localEducationTaxReduction).toBe(500_000);
    expect(r.ruralSpecialTaxOnReduction).toBeUndefined();
    expect(r.totalTaxAfterReduction).toBe(8_000_000);
  });
});
