/**
 * 주택의 부속토지만 유상취득 — 세율 구간 전체 주택 환산(§11①8호 후단 산식 · 조심 2018지1975)과
 * 건물 소유자 예외(§11④). 기대값은 손 계산이다.
 */
import { describe, expect, it } from "vitest";
import { calcAcquisitionTax } from "@/lib/tax-engine/acquisition-tax";
import type { AcquisitionTaxInput } from "@/lib/tax-engine/types/acquisition.types";

const base: AcquisitionTaxInput = {
  propertyType: "housing",
  acquisitionCause: "purchase",
  acquiredBy: "individual",
  reportedPrice: 400_000_000,
  standardValue: 400_000_000,
  wholeHouseStandardValue: 1_000_000_000,
  isHouseLandOnly: true,
  areaSqm: 84,
  houseCountAfter: 1,
  balancePaymentDate: "2026-07-01",
};

describe("부속토지만 매매 — 전체 주택 환산", () => {
  it("4억 × 10억 ÷ 4억 = 10억 → 3%", () => {
    const r = calcAcquisitionTax(base);
    expect(r.housingShareRateBasis).toBe(1_000_000_000);
    expect(r.isHouseLandRateBasis).toBe(true);
    expect(r.appliedRate).toBe(0.03);
    expect(r.acquisitionTax).toBe(12_000_000);
    expect(r.totalTax).toBe(13_200_000);
  });

  it("환산 가액이 6억 이하면 1%", () => {
    const r = calcAcquisitionTax({ ...base, wholeHouseStandardValue: 600_000_000 });
    expect(r.appliedRate).toBe(0.01);
    expect(r.totalTax).toBe(4_400_000);
  });

  it("선형보간 구간 — 7.5억 → 2%", () => {
    const r = calcAcquisitionTax({ ...base, wholeHouseStandardValue: 750_000_000 });
    expect(r.appliedRate).toBe(0.02);
    expect(r.acquisitionTax).toBe(8_000_000);
  });

  it("2015.7.24. 전 취득은 환산하지 않는다", () => {
    const r = calcAcquisitionTax({ ...base, balancePaymentDate: "2015-07-23" });
    expect(r.housingShareRateBasis).toBeUndefined();
  });

  it("부속토지 선택이 없으면 그대로 — 1%", () => {
    const r = calcAcquisitionTax({ ...base, isHouseLandOnly: false });
    expect(r.housingShareRateBasis).toBeUndefined();
    expect(r.appliedRate).toBe(0.01);
  });

  it("조정대상지역 2주택 — 중과는 그대로 8%", () => {
    const r = calcAcquisitionTax({ ...base, isRegulatedArea: true, houseCountAfter: 2 });
    expect(r.appliedRate).toBe(0.08);
    expect(r.acquisitionTax).toBe(32_000_000);
  });
});

describe("건물 소유자의 부속토지 취득 — §11④", () => {
  const owner: AcquisitionTaxInput = { ...base, isHouseLandBuildingOwner: true };

  it("4% · 지방교육세는 (4% − 2%) × 20% · 84㎡ 농특세 비과세", () => {
    const r = calcAcquisitionTax(owner);
    expect(r.appliedRate).toBe(0.04);
    expect(r.acquisitionTax).toBe(16_000_000);
    expect(r.localEducationTax).toBe(1_600_000);
    expect(r.ruralSpecialTax).toBe(0);
    expect(r.totalTax).toBe(17_600_000);
    expect(r.housingShareRateBasis).toBeUndefined();
  });

  it("2016.1.1. 전 취득에는 적용하지 않고 환산 구간을 쓴다", () => {
    const r = calcAcquisitionTax({ ...owner, balancePaymentDate: "2015-12-31" });
    expect(r.appliedRate).not.toBe(0.04);
    expect(r.housingShareRateBasis).toBe(1_000_000_000);
  });

  it("2016.1.1.부터 적용", () => {
    expect(calcAcquisitionTax({ ...owner, balancePaymentDate: "2016-01-01" }).appliedRate).toBe(0.04);
  });

  it("부담부증여 — 채무분만 4%, 무상분은 3.5%", () => {
    const r = calcAcquisitionTax({
      ...owner,
      acquisitionCause: "burdened_gift",
      marketValue: 400_000_000,
      encumbrance: 100_000_000,
    });
    expect(r.burdenedGiftBreakdown?.onerousRate).toBe(0.04);
    expect(r.burdenedGiftBreakdown?.gratuitousRate).toBe(0.035);
  });
});
