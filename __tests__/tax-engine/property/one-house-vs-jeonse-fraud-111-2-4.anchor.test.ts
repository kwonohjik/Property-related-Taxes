/**
 * 지방세법 §111의2④ — 1세대 1주택 특례세율과 전세사기피해주택 경감(지특법)은 중복하지 않고
 * 경감 효과가 큰 것 하나만. 비교 금액 = 본세 + 도시지역분(사용자 확정 2027-01-01), 비교 시점 = 상한·경감 뒤.
 * 직전 세액(영 §118 3호): 특례 후보는 입력한 직전 본세, 경감 후보는 표준세율로 다시 계산한 직전 세액.
 * 계획: docs/00-pm/2027-amendment-gap-fix.plan.md A-3 (PT2-A1~A7).
 */
import { describe, it, expect } from "vitest";
import { calculatePropertyTax } from "@/lib/tax-engine/property-tax";
import type { PropertyTaxInput } from "@/lib/tax-engine/types/property.types";

const EOK = 100_000_000;
const calc = (area: number, date: string, extra: Partial<PropertyTaxInput> = {}) =>
  calculatePropertyTax({
    objectType: "housing",
    publishedPrice: 5 * EOK,
    isOneHousehold: true,
    isUrbanArea: false,
    targetDate: date,
    isJeonseFraudVictimHouse: true,
    jeonseFraudExclusiveArea: area,
    jeonseFraudFirstLiabilityYear: Number(date.slice(0, 4)),
    ...extra,
  });

describe("PT2 중복 배제", () => {
  it.each([
    // [ID, 면적, 기준일, 본세, 특례 선택 여부]
    ["A1", 50, "2027-06-01", 285_000, false], // 570,000×50% < 420,000
    ["A2", 70, "2027-06-01", 420_000, true], // 420,000 < 427,500
    ["A3", 50, "2026-06-01", 185_000, false], // 370,000×50% < 260,000
    ["A4", 70, "2026-06-01", 260_000, true], // 260,000 < 277,500
  ])("PT2-%s %i㎡ %s → 본세 %i", (_id, area, date, tax, special) => {
    const r = calc(area, date);
    expect(r.determinedTax).toBe(tax);
    expect(r.oneHouseSpecialApplied).toBe(special);
    expect(r.jeonseFraudReduction?.applied).toBe(!special);
    expect(r.surtax.localEducationTax).toBe(tax / 5);
    expect(r.legalBasis).toContain("지방세법 §111의2④");
  });

  it("PT2-A5 도시지역 70㎡ 2027 — 본세+도시지역분 비교라 경감(742,500)을 고른다 · 합계 828,000", () => {
    const r = calc(70, "2027-06-01", { isUrbanArea: true });
    expect(r.determinedTax).toBe(427_500);
    expect(r.surtax.urbanAreaTax).toBe(315_000);
    expect(r.totalPayable).toBe(828_000);
    expect(r.jeonseFraudReduction?.applied).toBe(true);
    expect(r.jeonseFraudReduction?.duplicate).toEqual({
      oneHouseSpecialTax: 840_000,
      jeonseReductionTax: 742_500,
    });
  });

  it("PT2-A6 직전 본세 260,000 — 특례 286,000 < 표준 직전(370,000)×110%×75% = 305,250", () => {
    const r = calc(70, "2027-06-01", {
      priorYearPublishedPrice: 5 * EOK,
      previousYearHousingBaseTax: 260_000,
    });
    expect(r.determinedTax).toBe(286_000);
    expect(r.calculatedTax).toBe(420_000);
    expect(r.oneHouseSpecialApplied).toBe(true);
  });

  it("PT2-A7 6억 — 상한 뒤 비교: 특례 382,800 < 경감 396,000 (상한 전에 비교하면 반대)", () => {
    const r = calc(70, "2027-06-01", {
      publishedPrice: 6 * EOK,
      priorYearPublishedPrice: 6 * EOK,
      previousYearHousingBaseTax: 348_000,
    });
    expect(r.determinedTax).toBe(382_800);
    expect(r.oneHouseSpecialApplied).toBe(true);
  });

  it("직전 공시가격이 없으면 경감 후보에는 상한을 걸지 않고 고지한다", () => {
    // 특례 min(420,000, 260,000×110%=286,000) vs 표준 570,000×50%=285,000(상한 없음) → 경감
    const r = calc(50, "2027-06-01", { previousYearHousingBaseTax: 260_000 });
    expect(r.determinedTax).toBe(285_000);
    expect(r.housingTransitionalCap).toBeUndefined();
    expect(r.warnings.some((w) => /직전 공시가격이 없어/.test(w))).toBe(true);
    expect(r.warnings.some((w) => /직전연도 본세 미입력/.test(w))).toBe(false);
  });

  it("경감 후보가 이기면 상한 echo의 직전 본세는 표준세율 재계산값 — 6억·50㎡", () => {
    // 표준 직전 480,000×110% = 528,000 → ×50% = 264,000 < 특례 382,800
    const r = calc(50, "2027-06-01", {
      publishedPrice: 6 * EOK,
      priorYearPublishedPrice: 6 * EOK,
      previousYearHousingBaseTax: 348_000,
    });
    expect(r.determinedTax).toBe(264_000);
    expect(r.housingTransitionalCap?.previousYearBaseTax).toBe(480_000);
    expect(r.jeonseFraudReduction?.duplicate?.priorStandardBaseTax).toBe(480_000);
  });

  it("경감이 성립하지 않으면(기간 경과) 특례만 적용 — 비교 없음", () => {
    const r = calc(50, "2027-06-01", { jeonseFraudFirstLiabilityYear: 2023 });
    expect(r.determinedTax).toBe(420_000);
    expect(r.jeonseFraudReduction?.duplicate).toBeUndefined();
  });

  it("2년차 도시지역 — 직전 고지액이 경감 후여도 본세·도시지역분을 다시 계산해 이중 경감하지 않는다", () => {
    // 2026년 고지(50% 경감 후) — 본세 185,000 · 도시지역분 154,000
    const r = calc(50, "2027-06-01", {
      isUrbanArea: true,
      jeonseFraudFirstLiabilityYear: 2026,
      priorYearPublishedPrice: 5 * EOK,
      previousYearHousingBaseTax: 185_000,
      previousYearHousingUrbanTax: 154_000,
    });
    expect(r.determinedTax).toBe(203_500);
    // 직전 도시 220,000×0.14% = 308,000 ×110% = 338,800 → ×50% = 169,400
    expect(r.surtax.urbanAreaTax).toBe(169_400);
    expect(r.jeonseFraudReduction?.applied).toBe(true);
  });

  it("2년차 — 특례 후보의 직전 본세도 다시 계산해, 경감 고지액 입력에도 경감이 선택된다", () => {
    const r = calc(50, "2027-06-01", {
      jeonseFraudFirstLiabilityYear: 2026,
      priorYearPublishedPrice: 5 * EOK,
      previousYearHousingBaseTax: 185_000,
    });
    expect(r.determinedTax).toBe(203_500);
    expect(r.oneHouseSpecialApplied).toBe(false);
    expect(r.jeonseFraudReduction?.duplicate).toEqual({
      oneHouseSpecialTax: 286_000,
      jeonseReductionTax: 203_500,
      priorStandardBaseTax: 370_000,
      priorSpecialBaseTax: 260_000,
    });
  });

  it("직전 연도에도 특례 쪽이 적었으면(70㎡) 입력한 고지액을 그대로 쓴다", () => {
    const r = calc(70, "2027-06-01", {
      jeonseFraudFirstLiabilityYear: 2026,
      priorYearPublishedPrice: 5 * EOK,
      previousYearHousingBaseTax: 250_000,
    });
    expect(r.determinedTax).toBe(275_000);
    expect(r.jeonseFraudReduction?.duplicate?.priorSpecialBaseTax).toBeUndefined();
  });

  it("주택 세부담상한이 없는 2023년분에는 상한 미비교 고지를 내지 않는다", () => {
    const r = calc(50, "2023-06-01", { previousYearHousingBaseTax: 185_000 });
    expect(r.warnings.some((w) => /직전 공시가격이 없어/.test(w))).toBe(false);
  });
});
