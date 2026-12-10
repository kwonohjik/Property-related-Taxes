/**
 * 재산세 — 전세사기피해주택 경감 (지방세특례제한법 §36의4②) anchor
 *
 * 손계산(주택 · 공시 3억 · 2026 · 세부담상한 없음):
 *   과세표준 = 3억 × 60% = 180,000,000
 *   본세     = 195,000 + (180,000,000 − 150,000,000) × 0.25% = 270,000
 *   교육세   = 270,000 × 20% = 54,000   (지방세법 §151①6호 — 감면 후 본세 기준)
 *   도시지역분 = 180,000,000 × 0.14% = 252,000
 * 계획서: docs/00-pm/property-jeonse-fraud-36-4-2.plan.md §6
 */
import { describe, it, expect } from "vitest";
import { calculatePropertyTax } from "@/lib/tax-engine/property-tax";
import type { PropertyTaxInput } from "@/lib/tax-engine/types/property.types";

const BASE: PropertyTaxInput = {
  objectType: "housing",
  publishedPrice: 300_000_000,
  isUrbanArea: true,
  targetDate: "2026-06-01",
};

function calc(extra: Partial<PropertyTaxInput> = {}) {
  return calculatePropertyTax({ ...BASE, ...extra });
}

const VICTIM = {
  isJeonseFraudVictimHouse: true,
  jeonseFraudExclusiveArea: 59.99,
  jeonseFraudFirstLiabilityYear: 2026,
} as const;

describe("A1 기준선 — 감면 없음", () => {
  it("본세 270,000 · 교육세 54,000 · 도시지역분 252,000", () => {
    const r = calc();
    expect(r.determinedTax).toBe(270_000);
    expect(r.surtax.localEducationTax).toBe(54_000);
    expect(r.surtax.urbanAreaTax).toBe(252_000);
    expect(r.jeonseFraudReduction).toBeUndefined();
  });
});

describe("§36의4② 경감률 — 전용면적 60㎡ 경계", () => {
  it("A2 59.99㎡ → 50%: 본세 135,000 · 교육세 27,000 · 도시 126,000", () => {
    const r = calc({ ...VICTIM });
    expect(r.determinedTax).toBe(135_000);
    expect(r.surtax.localEducationTax).toBe(27_000);
    expect(r.surtax.urbanAreaTax).toBe(126_000);
    expect(r.jeonseFraudReduction?.applied).toBe(true);
    expect(r.jeonseFraudReduction?.reductionRate).toBe(0.5);
    expect(r.jeonseFraudReduction?.determinedTaxBeforeReduction).toBe(270_000);
  });

  it("A3 60.00㎡(이하) → 50%", () => {
    const r = calc({ ...VICTIM, jeonseFraudExclusiveArea: 60 });
    expect(r.determinedTax).toBe(135_000);
    expect(r.jeonseFraudReduction?.reductionRate).toBe(0.5);
  });

  it("A4 60.01㎡(초과) → 25%: 본세 202,500 · 교육세 40,500 · 도시 189,000", () => {
    const r = calc({ ...VICTIM, jeonseFraudExclusiveArea: 60.01 });
    expect(r.determinedTax).toBe(202_500);
    expect(r.surtax.localEducationTax).toBe(40_500);
    expect(r.surtax.urbanAreaTax).toBe(189_000);
    expect(r.jeonseFraudReduction?.reductionRate).toBe(0.25);
  });

  it("A4′ 면적은 round2 후 판정 — 60.004㎡ → 60.00 → 50%", () => {
    const r = calc({ ...VICTIM, jeonseFraudExclusiveArea: 60.004 });
    expect(r.jeonseFraudReduction?.reductionRate).toBe(0.5);
  });
});

describe("경감기간 — 최초 성립 연도부터 3개 과세기준일", () => {
  it("A5 최초 2024 · 과세 2026(N+2) → 적용", () => {
    const r = calc({ ...VICTIM, jeonseFraudFirstLiabilityYear: 2024 });
    expect(r.jeonseFraudReduction?.applied).toBe(true);
    expect(r.determinedTax).toBe(135_000);
  });

  it("A6 최초 2023 · 과세 2026(N+3) → 불성립 + 기간 종료 고지", () => {
    const r = calc({ ...VICTIM, jeonseFraudFirstLiabilityYear: 2023 });
    expect(r.jeonseFraudReduction?.applied).toBe(false);
    expect(r.determinedTax).toBe(270_000);
    expect(r.warnings.join("\n")).toMatch(/경감기간|3년/);
  });

  it("A7 최초 2027 · 과세 2026 → 불성립(납세의무 성립 전)", () => {
    const r = calc({ ...VICTIM, jeonseFraudFirstLiabilityYear: 2027 });
    expect(r.jeonseFraudReduction?.applied).toBe(false);
    expect(r.determinedTax).toBe(270_000);
  });

  it("A8 과세 2022(시행 2023.6.1. 전) → 불성립", () => {
    const r = calc({ ...VICTIM, jeonseFraudFirstLiabilityYear: 2022, targetDate: "2022-06-01" });
    expect(r.jeonseFraudReduction?.applied).toBe(false);
  });
});

describe("방어선·변형", () => {
  it("A9 토글 ON · 면적 미입력(직접 API) → 불성립 + 확인 필요", () => {
    const r = calc({ isJeonseFraudVictimHouse: true, jeonseFraudFirstLiabilityYear: 2026 });
    expect(r.jeonseFraudReduction?.applied).toBe(false);
    expect(r.determinedTax).toBe(270_000);
    expect(r.warnings.join("\n")).toContain("확인 필요");
  });

  it("A9′ 토글 ON · 연도 미입력 → 불성립 + 확인 필요", () => {
    const r = calc({ isJeonseFraudVictimHouse: true, jeonseFraudExclusiveArea: 50 });
    expect(r.jeonseFraudReduction?.applied).toBe(false);
    expect(r.warnings.join("\n")).toContain("확인 필요");
  });

  it("A10 비도시지역 → 도시지역분 0 · 본세만 경감", () => {
    const r = calc({ ...VICTIM, isUrbanArea: false });
    expect(r.determinedTax).toBe(135_000);
    expect(r.surtax.urbanAreaTax).toBe(0);
  });

  it("A14 도시지역분 경감은 «확인 필요»로 고지", () => {
    const r = calc({ ...VICTIM });
    expect(r.warnings.join("\n")).toMatch(/도시지역분.*확인 필요|확인 필요.*도시지역분/);
  });

  it("A15 경감 후 합계 — totalPayable = 본세 + 교육세 + 도시지역분 + 지역자원시설세", () => {
    const r = calc({ ...VICTIM });
    expect(r.totalPayable).toBe(135_000 + 27_000 + 126_000 + r.surtax.regionalResourceTax);
  });

  it("A16 법령 근거에 지방세특례제한법 §36의4② 포함", () => {
    const r = calc({ ...VICTIM });
    expect(r.legalBasis.join("\n")).toContain("지방세특례제한법 §36의4②");
  });

  it("A17 비주택은 입력이 있어도 감면하지 않는다(⑫가 막는 값의 방어선)", () => {
    const r = calculatePropertyTax({
      objectType: "building",
      publishedPrice: 300_000_000,
      buildingType: "general",
      targetDate: "2026-06-01",
      ...VICTIM,
    });
    expect(r.jeonseFraudReduction).toBeUndefined();
  });
});

describe("A12 홀수 세액 — floor(세액 × (1 − 경감률))", () => {
  it("공시가 1억 · 비도시 · 25%", () => {
    // 1억 × 60% = 60,000,000 → 본세 60,000,000 × 0.1% = 60,000
    const base = calc({ publishedPrice: 100_000_000, isUrbanArea: false });
    expect(base.determinedTax).toBe(60_000);
    const r = calc({ publishedPrice: 100_000_000, isUrbanArea: false, ...VICTIM, jeonseFraudExclusiveArea: 70 });
    expect(r.determinedTax).toBe(45_000); // 60,000 × 0.75
  });
});

describe("F-5 상호작용 — 경과조치 세부담상한 · 공유지분", () => {
  it("TC-1 경과조치 상한(105%) 뒤에 경감 — 상한 210,000 → 본세 105,000 · 도시지역분(상한 210,000) 105,000 · 교육세 21,000", () => {
    // 공시 3억 이하 → 105%: 직전 본세 200,000 × 1.05 = 210,000 (산출 270,000보다 작아 상한 적용)
    const base = calc({ previousYearHousingBaseTax: 200_000, previousYearHousingUrbanTax: 200_000 });
    expect(base.determinedTax).toBe(210_000);
    expect(base.surtax.urbanAreaTax).toBe(210_000);

    const r = calc({ ...VICTIM, previousYearHousingBaseTax: 200_000, previousYearHousingUrbanTax: 200_000 });
    expect(r.determinedTax).toBe(105_000); // 상한 뒤 50%
    expect(r.surtax.urbanAreaTax).toBe(105_000);
    expect(r.surtax.localEducationTax).toBe(21_000);
    expect(r.jeonseFraudReduction?.determinedTaxBeforeReduction).toBe(210_000);
    expect(r.jeonseFraudReduction?.urbanAreaTaxBeforeReduction).toBe(210_000);
  });

  it("TC-2 공유지분 5:5 — 안분은 경감 후 본세(135,000) 기준 · 잔액 0", () => {
    const r = calc({
      ...VICTIM,
      taxpayerInfo: {
        registeredOwner: "A",
        coOwnershipShares: [
          { ownerId: "A", shareRatio: 0.5 },
          { ownerId: "B", shareRatio: 0.5 },
        ],
      },
    });
    expect(r.determinedTax).toBe(135_000);
    const d = r.coOwnershipDistribution;
    expect(d?.distributions.map((x) => x.taxAmount)).toEqual([67_500, 67_500]);
    expect(d?.roundingDiff).toBe(0);
  });
});
