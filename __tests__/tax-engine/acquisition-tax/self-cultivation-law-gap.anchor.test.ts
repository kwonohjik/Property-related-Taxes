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
